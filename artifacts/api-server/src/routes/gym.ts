import { Router, type IRouter, type Request } from "express";
import { db, gymsTable, fightersTable, usersTable, type Gym } from "@workspace/db";
import { and, eq, sql } from "drizzle-orm";
import { getUserFighter } from "../middlewares/authMiddleware";
import { rateLimitCheck } from "./auth";
import { resolveUploadMime, sniffMime } from "../lib/uploadMime";
import { normalizeGymCode, parseWindow, slugify, formatGymCode } from "../lib/gymLogic";
import {
  canManageGym,
  findGymByCode,
  freshCode,
  isSiteAdmin,
  leaderboard,
  toBrand,
  toDTO,
  validateBranding,
} from "../lib/gymService";

/**
 * Gyms: join with a code, one gym per fighter, gym page + leaderboard, owner/site-admin branding.
 * Mounted before the AI-consent gate: none of this touches the AI provider.
 */
const router: IRouter = Router();

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const joinStore = new Map<string, { count: number; resetAt: number }>();

async function loadGym(id: number): Promise<Gym | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [g] = await db.select().from(gymsTable).where(eq(gymsTable.id, id)).limit(1);
  return g ?? null;
}

/** The viewer's own gym (as a fighter), or null. */
async function myGym(req: Request) {
  const fighter = await getUserFighter(req);
  if (!fighter?.gymId) return { fighter, gym: null as Gym | null };
  return { fighter, gym: await loadGym(fighter.gymId) };
}

// GET /gym — my gym (null if none)
router.get("/gym", async (req, res) => {
  const { gym } = await myGym(req);
  res.json({ gym: gym ? await toDTO(gym, req.userId!) : null });
});

// POST /gym/join { code } — join (or switch to) the gym with this code
router.post("/gym/join", async (req, res) => {
  if (!rateLimitCheck(`gymjoin:${req.userId}`, 10, 15 * 60 * 1000, joinStore)) {
    res.status(429).json({ error: "Too many attempts. Try again in a few minutes.", code: "RATE_LIMITED" });
    return;
  }
  const code = normalizeGymCode((req.body as { code?: unknown } | undefined)?.code);
  if (code.length < 6 || code.length > 20) {
    res.status(400).json({ error: "Enter the gym code.", code: "INVALID_CODE" });
    return;
  }
  const fighter = await getUserFighter(req);
  if (!fighter) {
    res.status(404).json({ error: "Finish setting up your profile first.", code: "NO_FIGHTER" });
    return;
  }
  const gym = await findGymByCode(code);
  if (!gym) {
    // Same answer whether the code never existed or the gym is inactive: don't help guessing.
    res.status(404).json({ error: "That code doesn't match a gym.", code: "CODE_NOT_FOUND" });
    return;
  }
  if (fighter.gymId !== gym.id) {
    await db
      .update(fightersTable)
      .set({ gymId: gym.id, gymJoinedAt: new Date(), gym: gym.name })
      .where(eq(fightersTable.id, fighter.id));
  }
  res.json({ gym: await toDTO(gym, req.userId!), switched: fighter.gymId != null && fighter.gymId !== gym.id });
});

// POST /gym/leave
router.post("/gym/leave", async (req, res) => {
  const { fighter, gym } = await myGym(req);
  if (!fighter) {
    res.status(404).json({ error: "no fighter" });
    return;
  }
  if (fighter.gymId != null) {
    // Legacy free-text mirrors the gym name while joined; clear it only if it still does.
    const clearText = gym && fighter.gym === gym.name;
    await db
      .update(fightersTable)
      .set({ gymId: null, gymJoinedAt: null, ...(clearText ? { gym: "" } : {}) })
      .where(eq(fightersTable.id, fighter.id));
  }
  res.json({ gym: null });
});

// PATCH /gym/membership { leaderboardVisible }
router.patch("/gym/membership", async (req, res) => {
  const v = (req.body as { leaderboardVisible?: unknown } | undefined)?.leaderboardVisible;
  if (typeof v !== "boolean") {
    res.status(400).json({ error: "leaderboardVisible (boolean) required" });
    return;
  }
  const fighter = await getUserFighter(req);
  if (!fighter) {
    res.status(404).json({ error: "no fighter" });
    return;
  }
  await db.update(fightersTable).set({ gymLeaderboardVisible: v }).where(eq(fightersTable.id, fighter.id));
  res.json({ leaderboardVisible: v });
});

// GET /gym/leaderboard?window=7|30
router.get("/gym/leaderboard", async (req, res) => {
  const { fighter, gym } = await myGym(req);
  if (!gym) {
    res.status(404).json({ error: "Join a gym first.", code: "NO_GYM" });
    return;
  }
  const board = await leaderboard(gym.id, parseWindow(req.query.window), fighter?.id ?? null);
  res.json({ gym: toBrand(gym), ...board });
});

// GET /gyms/:id/logo — members of that gym, its owner, or a site admin
router.get("/gyms/:id/logo", async (req, res) => {
  const gym = await loadGym(Number(req.params.id));
  if (!gym || !gym.logoBase64 || !gym.logoMime) {
    res.status(404).end();
    return;
  }
  const fighter = await getUserFighter(req);
  const allowed = fighter?.gymId === gym.id || (await canManageGym(gym, req.userId!));
  if (!allowed) {
    res.status(404).end();
    return;
  }
  res.setHeader("Content-Type", gym.logoMime);
  res.setHeader("Cache-Control", "private, max-age=3600");
  res.send(Buffer.from(gym.logoBase64, "base64"));
});

// ── Management: gym owner or site admin ─────────────────────────────────────

async function managed(req: Request, res: import("express").Response): Promise<Gym | null> {
  const gym = await loadGym(Number(req.params.id));
  // 404 (not 403) for non-managers so gym ids can't be probed.
  if (!gym || !(await canManageGym(gym, req.userId!))) {
    res.status(404).json({ error: "gym not found" });
    return null;
  }
  return gym;
}

// POST /gyms { name, ...branding } — site admins only. Creator becomes the owner.
router.post("/gyms", async (req, res) => {
  if (!(await isSiteAdmin(req.userId!))) {
    res.status(403).json({ error: "Only site admins can create gyms." });
    return;
  }
  const body = (req.body ?? {}) as Record<string, unknown>;
  const v = validateBranding(body);
  if (!v.ok) {
    res.status(400).json({ error: v.error });
    return;
  }
  if (!v.patch.name) {
    res.status(400).json({ error: "name is required" });
    return;
  }
  const slug = slugify(v.patch.name);
  if (!slug) {
    res.status(400).json({ error: "name must contain letters or numbers" });
    return;
  }
  const [dupe] = await db.select({ id: gymsTable.id }).from(gymsTable).where(eq(gymsTable.slug, slug)).limit(1);
  if (dupe) {
    res.status(409).json({ error: "A gym with that name already exists." });
    return;
  }
  const code = await freshCode(slug.replace(/-/g, "").slice(0, 4));
  const [created] = await db
    .insert(gymsTable)
    .values({ ...v.patch, name: v.patch.name, slug, code, ownerUserId: req.userId! })
    .returning();
  res.status(201).json({ gym: await toDTO(created!, req.userId!) });
});

// GET /gyms/:id — managers (full DTO incl. code)
router.get("/gyms/:id", async (req, res) => {
  const gym = await managed(req, res);
  if (gym) res.json({ gym: await toDTO(gym, req.userId!), codeDisplay: formatGymCode(gym.code) });
});

// PATCH /gyms/:id { name?, tagline?, location?, primaryColor?, accentColor? }
router.patch("/gyms/:id", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const v = validateBranding((req.body ?? {}) as Record<string, unknown>);
  if (!v.ok) {
    res.status(400).json({ error: v.error });
    return;
  }
  const patch = { ...v.patch };
  if (Object.keys(patch).length === 0) {
    res.json({ gym: await toDTO(gym, req.userId!) });
    return;
  }
  const [updated] = await db.update(gymsTable).set(patch).where(eq(gymsTable.id, gym.id)).returning();
  // Members' legacy free-text mirrors the gym name: keep it in step on a rename.
  if (patch.name && patch.name !== gym.name) {
    await db
      .update(fightersTable)
      .set({ gym: patch.name })
      .where(and(eq(fightersTable.gymId, gym.id), eq(fightersTable.gym, gym.name)));
  }
  res.json({ gym: await toDTO(updated!, req.userId!) });
});

// POST /gyms/:id/rotate-code — invalidates the old code; existing members stay in
router.post("/gyms/:id/rotate-code", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const code = await freshCode(gym.slug.replace(/-/g, "").slice(0, 4));
  const [updated] = await db.update(gymsTable).set({ code }).where(eq(gymsTable.id, gym.id)).returning();
  res.json({ gym: await toDTO(updated!, req.userId!), codeDisplay: formatGymCode(code) });
});

// POST /gyms/:id/logo { mimeType, filename, dataBase64 }
router.post("/gyms/:id/logo", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const body = req.body as { mimeType?: unknown; filename?: unknown; dataBase64?: unknown };
  if (typeof body.dataBase64 !== "string" || typeof body.mimeType !== "string" || typeof body.filename !== "string") {
    res.status(400).json({ error: "mimeType, filename, dataBase64 required" });
    return;
  }
  const bytes = Buffer.from(body.dataBase64, "base64");
  if (bytes.length === 0) {
    res.status(400).json({ error: "empty file" });
    return;
  }
  if (bytes.length > LOGO_MAX_BYTES) {
    res.status(413).json({ error: `logo too large (max ${LOGO_MAX_BYTES} bytes)` });
    return;
  }
  // Stricter than hero images: the logo is served to every member, so the bytes must really be an image.
  const resolved = resolveUploadMime("image", body.mimeType, body.filename, bytes);
  if (!resolved.ok || sniffMime(bytes) !== resolved.mime) {
    res.status(415).json({ error: resolved.ok ? "File is not a valid PNG, JPEG, WebP or GIF image" : resolved.detail });
    return;
  }
  const [updated] = await db
    .update(gymsTable)
    .set({ logoMime: resolved.mime, logoBase64: body.dataBase64, logoUpdatedAt: new Date() })
    .where(eq(gymsTable.id, gym.id))
    .returning();
  res.json({ gym: await toDTO(updated!, req.userId!) });
});

// DELETE /gyms/:id/logo
router.delete("/gyms/:id/logo", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const [updated] = await db
    .update(gymsTable)
    .set({ logoMime: null, logoBase64: null, logoUpdatedAt: null })
    .where(eq(gymsTable.id, gym.id))
    .returning();
  res.json({ gym: await toDTO(updated!, req.userId!) });
});

// POST /gyms/:id/owner { email } — site admins only: hand a gym to its real owner
router.post("/gyms/:id/owner", async (req, res) => {
  if (!(await isSiteAdmin(req.userId!))) {
    res.status(403).json({ error: "Only site admins can assign an owner." });
    return;
  }
  const gym = await loadGym(Number(req.params.id));
  const email = String((req.body as { email?: unknown })?.email ?? "").trim().toLowerCase();
  if (!gym || !email) {
    res.status(400).json({ error: "gym and email required" });
    return;
  }
  const [u] = await db.select({ id: usersTable.id }).from(usersTable).where(sql`lower(${usersTable.email}) = ${email}`).limit(1);
  if (!u) {
    res.status(404).json({ error: "no user with that email" });
    return;
  }
  const [updated] = await db.update(gymsTable).set({ ownerUserId: u.id }).where(eq(gymsTable.id, gym.id)).returning();
  res.json({ gym: await toDTO(updated!, req.userId!) });
});

export default router;
