import crypto from "node:crypto";
import { Router, type IRouter, type Request } from "express";
import { db, gymClubsTable, fightersTable, usersTable, gymChatMessagesTable, type GymClub } from "@workspace/db";
import { and, asc, desc, eq, gt, lt, ne, or, sql } from "drizzle-orm";
import { getUserFighter } from "../middlewares/authMiddleware";
import { rateLimitCheck } from "./auth";
import { resolveUploadMime, sniffMime } from "../lib/uploadMime";
import { isValidGymCode, normalizeGymCode, parseWindow, slugify, formatGymCode, cleanGymName } from "../lib/gymLogic";
import {
  canManageGym,
  findGymByCode,
  freshCode,
  isSiteAdmin,
  leaderboard,
  memberDTO,
  membershipOf,
  ownedGymRef,
  noFighterBody,
  toBrand,
  toDTO,
  validateBranding,
} from "../lib/gymService";

/**
 * Gyms: any fighter can create one (one owned gym each), join with a code, one gym per fighter,
 * gym page + leaderboard, owner/site-admin branding.
 * Mounted before the AI-consent gate: none of this touches the AI provider.
 */
const router: IRouter = Router();

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const joinStore = new Map<string, { count: number; resetAt: number }>();
const chatSecStore = new Map<string, { count: number; resetAt: number }>();
const chatMinStore = new Map<string, { count: number; resetAt: number }>();

export const CHAT_MAX_CHARS = 1000;
const CHAT_PAGE_DEFAULT = 50;
const CHAT_PAGE_MAX = 100;

/** Plain text only: strips control characters (keeps newline and tab) and trims. HTML is stored as-is; clients must render it as text. */
export function cleanChatText(raw: unknown): string {
  if (typeof raw !== "string") return "";
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").replace(/\r\n?/g, "\n").trim();
}

async function loadGym(id: number): Promise<GymClub | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const [g] = await db.select().from(gymClubsTable).where(eq(gymClubsTable.id, id)).limit(1);
  return g ?? null;
}

/** The viewer's own gym (as a fighter), or null. */
async function myGym(req: Request) {
  const fighter = await getUserFighter(req);
  if (!fighter?.gymId) return { fighter, gym: null as GymClub | null };
  return { fighter, gym: await loadGym(fighter.gymId) };
}

// GET /gym — my gym (null if none)
// `membership` (additive): the viewer's role in the gym (owner/member), when they joined and leaderboard
// visibility. null when not in a gym. Clients use this, not local state, to decide "in a gym" vs "join".
router.get("/gym", async (req, res) => {
  const { fighter, gym } = await myGym(req);
  res.json({
    gym: gym ? await toDTO(gym, req.userId!) : null,
    membership: gym && fighter ? membershipOf(fighter, gym, req.userId!) : null,
  });
});

// POST /gym/join { code } — join (or switch to) the gym with this code
router.post("/gym/join", async (req, res) => {
  if (!rateLimitCheck(`gymjoin:${req.userId}`, 10, 15 * 60 * 1000, joinStore)) {
    res.status(429).json({ error: "Too many attempts. Try again in a few minutes.", code: "RATE_LIMITED" });
    return;
  }
  const code = normalizeGymCode((req.body as { code?: unknown } | undefined)?.code);
  if (!isValidGymCode(code)) {
    res.status(400).json({ error: "Enter the 6-digit gym code.", code: "INVALID_CODE" });
    return;
  }
  const fighter = await getUserFighter(req);
  if (!fighter) {
    res.status(404).json(await noFighterBody(req.userId!));
    return;
  }
  const gym = await findGymByCode(code);
  // Optional: the app sends the gym the user tapped, so a code for a different gym is refused (nothing changes).
  const wantId = (req.body as { gymId?: unknown } | undefined)?.gymId;
  if (gym && wantId != null && Number(wantId) !== gym.id) {
    res.status(404).json({ error: "That code doesn't match this gym.", code: "CODE_NOT_FOUND" });
    return;
  }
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


// ── GymClub chat: members only, plain text, polled ──────────────────────────────

type ChatRow = { id: number; text: string; createdAt: Date; fighterId: number; name: string };
const chatDTO = (r: ChatRow, myFighterId: number | null) => ({
  id: r.id,
  text: r.text,
  createdAt: r.createdAt.toISOString(),
  // Display name only: never email, weight, DOB.
  author: { name: r.name.trim() || "Fighter", isMe: r.fighterId === myFighterId },
});

function intParam(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,10}$/.test(v)) return null;
  // ids are int4 serials: clamp so a huge cursor can't make Postgres throw out-of-range.
  return Math.min(Number(v), 2147483647);
}

const chatSelect = {
  id: gymChatMessagesTable.id,
  text: gymChatMessagesTable.text,
  createdAt: gymChatMessagesTable.createdAt,
  fighterId: gymChatMessagesTable.fighterId,
  name: fightersTable.name,
};

// GET /gym/chat?after=<id>  → messages newer than id, oldest first (poll)
//               ?before=<id>&limit=n → older page, oldest first
//               (neither) → the latest page, oldest first. `hasMore` = older messages exist.
router.get("/gym/chat", async (req, res) => {
  const { fighter, gym } = await myGym(req);
  if (!fighter || !gym) {
    res.status(404).json({ error: "Join a gym first.", code: "NO_GYM" });
    return;
  }
  const after = intParam(req.query.after);
  const before = intParam(req.query.before);
  const limit = Math.min(intParam(req.query.limit) || CHAT_PAGE_DEFAULT, CHAT_PAGE_MAX);
  const base = db
    .select(chatSelect)
    .from(gymChatMessagesTable)
    .innerJoin(fightersTable, eq(fightersTable.id, gymChatMessagesTable.fighterId));
  let rows: ChatRow[];
  let hasMore = false;
  if (after != null) {
    rows = await base
      .where(and(eq(gymChatMessagesTable.gymId, gym.id), gt(gymChatMessagesTable.id, after)))
      .orderBy(asc(gymChatMessagesTable.id))
      .limit(limit);
  } else {
    const cond = before != null
      ? and(eq(gymChatMessagesTable.gymId, gym.id), lt(gymChatMessagesTable.id, before))
      : eq(gymChatMessagesTable.gymId, gym.id);
    const page = await base.where(cond).orderBy(desc(gymChatMessagesTable.id)).limit(limit + 1);
    hasMore = page.length > limit;
    rows = page.slice(0, limit).reverse();
  }
  res.json({ messages: rows.map((r) => chatDTO(r, fighter.id)), hasMore, canModerate: await canManageGym(gym, req.userId!) });
});

// POST /gym/chat { text }
router.post("/gym/chat", async (req, res) => {
  const { fighter, gym } = await myGym(req);
  if (!fighter || !gym) {
    res.status(404).json({ error: "Join a gym first.", code: "NO_GYM" });
    return;
  }
  const text = cleanChatText((req.body as { text?: unknown } | undefined)?.text);
  if (!text) {
    res.status(400).json({ error: "Message is empty.", code: "EMPTY" });
    return;
  }
  if (text.length > CHAT_MAX_CHARS) {
    res.status(400).json({ error: `Message is too long (max ${CHAT_MAX_CHARS} characters).`, code: "TOO_LONG" });
    return;
  }
  if (
    !rateLimitCheck(`gymchat-s:${req.userId}`, 1, 1000, chatSecStore) ||
    !rateLimitCheck(`gymchat-m:${req.userId}`, 30, 60_000, chatMinStore)
  ) {
    res.setHeader("Retry-After", "2");
    res.status(429).json({ error: "You're sending messages too fast.", code: "RATE_LIMITED" });
    return;
  }
  const [row] = await db.insert(gymChatMessagesTable).values({ gymId: gym.id, fighterId: fighter.id, text }).returning();
  res.status(201).json({ message: chatDTO({ ...row!, name: fighter.name }, fighter.id) });
});

// DELETE /gym/chat/:id — the gym owner or a site admin (moderation), or the author
router.delete("/gym/chat/:id", async (req, res) => {
  const id = intParam(req.params.id);
  const [msg] = id == null ? [] : await db.select().from(gymChatMessagesTable).where(eq(gymChatMessagesTable.id, id)).limit(1);
  const gym = msg ? await loadGym(msg.gymId) : null;
  if (!msg || !gym) {
    res.status(404).json({ error: "message not found" });
    return;
  }
  const fighter = await getUserFighter(req);
  const isAuthor = !!fighter && fighter.id === msg.fighterId && fighter.gymId === gym.id;
  if (!isAuthor && !(await canManageGym(gym, req.userId!))) {
    res.status(404).json({ error: "message not found" });
    return;
  }
  await db.delete(gymChatMessagesTable).where(eq(gymChatMessagesTable.id, msg.id));
  res.json({ ok: true });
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

async function managed(req: Request, res: import("express").Response): Promise<GymClub | null> {
  const gym = await loadGym(Number(req.params.id));
  // 404 (not 403) for non-managers so gym ids can't be probed.
  if (!gym || !(await canManageGym(gym, req.userId!))) {
    res.status(404).json({ error: "gym not found" });
    return null;
  }
  return gym;
}

// POST /gyms { name, tagline?, location?, primaryColor?, accentColor? } — any signed-in fighter (junior accounts never
// reach this: restrictJuniorAccounts 403s them). The creator owns the gym and is auto-joined to it.
const createHourStore = new Map<string, { count: number; resetAt: number }>();
const createDayStore = new Map<string, { count: number; resetAt: number }>();
export const GYM_CREATE_PER_HOUR = 3;
export const GYM_CREATE_PER_DAY = 10;

/** Postgres unique violation (23505), whether raw or wrapped by drizzle (`cause`). Returns the constraint/index name. */
function uniqueViolation(err: unknown): string | null {
  for (let e: any = err, i = 0; e && i < 4; e = e.cause, i++) {
    if (e.code === "23505") return String(e.constraint ?? e.constraint_name ?? e.detail ?? e.message ?? "unique");
  }
  return null;
}

router.post("/gyms", async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const nm = cleanGymName(body.name);
  if (!nm.ok) {
    res.status(400).json({ error: nm.error, code: "INVALID_NAME" });
    return;
  }
  const v = validateBranding({ ...body, name: nm.name });
  if (!v.ok) {
    res.status(400).json({ error: v.error, code: "INVALID_BRANDING" });
    return;
  }
  const fighter = await getUserFighter(req);
  if (!fighter) {
    res.status(404).json(await noFighterBody(req.userId!));
    return;
  }
  if (
    !rateLimitCheck(`gymcreate-h:${req.userId}`, GYM_CREATE_PER_HOUR, 60 * 60 * 1000, createHourStore) ||
    !rateLimitCheck(`gymcreate-d:${req.userId}`, GYM_CREATE_PER_DAY, 24 * 60 * 60 * 1000, createDayStore)
  ) {
    res.setHeader("Retry-After", "3600");
    res.status(429).json({ error: "You're creating gyms too fast. Try again later.", code: "RATE_LIMITED" });
    return;
  }
  const name = nm.name;
  // Non-Latin names slugify to "": fall back to a random slug (uniqueness of the name itself is the lower(name) index).
  const slug = slugify(name) || `gym-${crypto.randomBytes(5).toString("hex")}`;
  try {
    // Pick the code before the transaction (the txn holds one connection; freshCode uses the pool). The unique
    // index is the final guard: a collision (1 in ~900k) surfaces as a 23505 on gym_clubs_code_unique.
    const code = await freshCode();
    const created = await db.transaction(async (tx) => {
      const [owned] = await tx.select({ id: gymClubsTable.id }).from(gymClubsTable).where(eq(gymClubsTable.ownerUserId, req.userId!)).limit(1);
      if (owned) return { err: "ALREADY_OWNER" as const, ownedId: owned.id };
      const [dupe] = await tx
        .select({ id: gymClubsTable.id })
        .from(gymClubsTable)
        .where(or(sql`lower(btrim(${gymClubsTable.name})) = lower(${name})`, eq(gymClubsTable.slug, slug)))
        .limit(1);
      if (dupe) return { err: "NAME_TAKEN" as const };
      const [g] = await tx
        .insert(gymClubsTable)
        .values({ ...v.patch, name, slug, code, ownerUserId: req.userId! })
        .returning();
      // Creator is auto-joined (switching away from any gym they were in), same fields as /gym/join.
      await tx
        .update(fightersTable)
        .set({ gymId: g!.id, gymJoinedAt: new Date(), gym: name })
        .where(eq(fightersTable.id, fighter.id));
      return { gym: g! };
    });
    if ("err" in created) {
      if (created.err === "ALREADY_OWNER") {
        // `ownedGym` (additive): which gym, and its code — the requester owns it, so they may see the code.
        res.status(409).json({
          error: "You already own a gym. Rejoin it with its code instead of creating another.",
          code: "ALREADY_OWNER",
          ownedGym: await ownedGymRef(req.userId!),
        });
      } else {
        res.status(409).json({ error: "A gym with that name already exists.", code: "NAME_TAKEN" });
      }
      return;
    }
    res.status(201).json({ gym: await toDTO(created.gym, req.userId!), codeDisplay: formatGymCode(created.gym.code) });
  } catch (err) {
    const u = uniqueViolation(err);
    if (u) {
      // A concurrent request won the race on the owner / name / slug / code index.
      if (/code/.test(u)) {
        res.status(503).json({ error: "Couldn't generate a gym code. Try again.", code: "TRY_AGAIN" });
        return;
      }
      const owner = /owner/.test(u);
      res.status(409).json({
        error: owner ? "You already own a gym." : "A gym with that name already exists.",
        code: owner ? "ALREADY_OWNER" : "NAME_TAKEN",
        ...(owner ? { ownedGym: await ownedGymRef(req.userId!) } : {}),
      });
      return;
    }
    throw err;
  }
});

// DELETE /gyms/:id — site admins only. Members' gym_id is set null (FK ON DELETE SET NULL), chat messages cascade.
router.delete("/gyms/:id", async (req, res) => {
  if (!(await isSiteAdmin(req.userId!))) {
    res.status(403).json({ error: "Only site admins can delete gyms." });
    return;
  }
  const gym = await loadGym(Number(req.params.id));
  if (!gym) {
    res.status(404).json({ error: "gym not found" });
    return;
  }
  await db.transaction(async (tx) => {
    // Legacy free text mirrors the gym name while joined: clear it like /gym/leave does.
    await tx.update(fightersTable).set({ gym: "", gymJoinedAt: null }).where(and(eq(fightersTable.gymId, gym.id), eq(fightersTable.gym, gym.name)));
    await tx.update(fightersTable).set({ gymId: null, gymJoinedAt: null }).where(eq(fightersTable.gymId, gym.id));
    await tx.delete(gymChatMessagesTable).where(eq(gymChatMessagesTable.gymId, gym.id));
    await tx.delete(gymClubsTable).where(eq(gymClubsTable.id, gym.id));
  });
  res.json({ ok: true });
});

// GET /gyms/:id/members — managers: display name, joined date, role and leaderboard visibility only
// (never email, DOB, weight). `role` and `leaderboardVisible` are additive; `isOwner` is true for the gym owner.
router.get("/gyms/:id/members", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const rows = await db
    .select({
      fighterId: fightersTable.id,
      userId: fightersTable.userId,
      name: fightersTable.name,
      joinedAt: fightersTable.gymJoinedAt,
      leaderboardVisible: fightersTable.gymLeaderboardVisible,
    })
    .from(fightersTable)
    .where(eq(fightersTable.gymId, gym.id))
    .orderBy(asc(fightersTable.id));
  res.json({ members: rows.map((r) => memberDTO(r, gym)) });
});

// DELETE /gyms/:id/members/:fighterId — managers remove a member (they can rejoin with the code unless it is rotated)
router.delete("/gyms/:id/members/:fighterId", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const fid = intParam(req.params.fighterId);
  if (fid == null) {
    res.status(404).json({ error: "member not found" });
    return;
  }
  const [m] = await db.select().from(fightersTable).where(and(eq(fightersTable.id, fid), eq(fightersTable.gymId, gym.id))).limit(1);
  if (!m) {
    res.status(404).json({ error: "member not found" });
    return;
  }
  await db
    .update(fightersTable)
    .set({ gymId: null, gymJoinedAt: null, ...(m.gym === gym.name ? { gym: "" } : {}) })
    .where(eq(fightersTable.id, m.id));
  res.json({ ok: true });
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
  const pbody = { ...((req.body ?? {}) as Record<string, unknown>) };
  if (pbody.name !== undefined) {
    const nm = cleanGymName(pbody.name);
    if (!nm.ok) {
      res.status(400).json({ error: nm.error, code: "INVALID_NAME" });
      return;
    }
    pbody.name = nm.name;
  }
  const v = validateBranding(pbody);
  if (!v.ok) {
    res.status(400).json({ error: v.error });
    return;
  }
  const patch = { ...v.patch };
  if (patch.name && patch.name.trim().toLowerCase() !== gym.name.trim().toLowerCase()) {
    const [dupe] = await db
      .select({ id: gymClubsTable.id })
      .from(gymClubsTable)
      .where(and(sql`lower(btrim(${gymClubsTable.name})) = lower(${patch.name})`, ne(gymClubsTable.id, gym.id)))
      .limit(1);
    if (dupe) {
      res.status(409).json({ error: "A gym with that name already exists.", code: "NAME_TAKEN" });
      return;
    }
  }
  if (Object.keys(patch).length === 0) {
    res.json({ gym: await toDTO(gym, req.userId!) });
    return;
  }
  const [updated] = await db.update(gymClubsTable).set(patch).where(eq(gymClubsTable.id, gym.id)).returning();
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
  const code = await freshCode();
  const [updated] = await db.update(gymClubsTable).set({ code }).where(eq(gymClubsTable.id, gym.id)).returning();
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
    .update(gymClubsTable)
    .set({ logoMime: resolved.mime, logoBase64: body.dataBase64, logoUpdatedAt: new Date() })
    .where(eq(gymClubsTable.id, gym.id))
    .returning();
  res.json({ gym: await toDTO(updated!, req.userId!) });
});

// DELETE /gyms/:id/logo
router.delete("/gyms/:id/logo", async (req, res) => {
  const gym = await managed(req, res);
  if (!gym) return;
  const [updated] = await db
    .update(gymClubsTable)
    .set({ logoMime: null, logoBase64: null, logoUpdatedAt: null })
    .where(eq(gymClubsTable.id, gym.id))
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
  const [updated] = await db.update(gymClubsTable).set({ ownerUserId: u.id }).where(eq(gymClubsTable.id, gym.id)).returning();
  res.json({ gym: await toDTO(updated!, req.userId!) });
});

export default router;
