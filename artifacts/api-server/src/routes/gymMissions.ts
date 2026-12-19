import { Router, type IRouter, type Request, type Response } from "express";
import { db, gymClubsTable, gymMissionsTable, type GymClub } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { rateLimitCheck } from "./auth";
import { canManageGym } from "../lib/gymService";
import {
  ACTIVE_MISSIONS_CAP,
  currentWeekStart,
  parseMissionBody,
  parseWeekParam,
  resolveMission,
  utcDay,
} from "../lib/gymMissionsLogic";
import {
  activeMissionCount,
  completeMission,
  DEFAULT_MISSION_SETTINGS,
  fieldsOf,
  fighterOfUser,
  getMissionSettings,
  listManagerMissions,
  managerDTOs,
  memberMissionItems,
  missionProgress,
  nonMembers,
  putMissionSettings,
  setTargets,
  targetsOf,
} from "../lib/gymMissionsService";

/**
 * Gym missions: weekly missions a gym owner (or site admin) sets for members. Mounted before the AI-consent gate
 * (no AI provider involved). Junior logins never reach this (restrictJuniorAccounts 403s every path but their own),
 * exactly like /gym/join. Member reads use a read-only fighter lookup, so a Parent/Coach-only account never gets a
 * stub fighter here. Responses carry display names and counts only: never email, DOB or weight.
 */
const router: IRouter = Router();
const createStore = new Map<string, { count: number; resetAt: number }>();
export const MISSION_CREATE_PER_HOUR = 60;

const NOT_MANAGER = { error: "Only the gym owner can manage gym missions.", code: "NOT_GYM_MANAGER" } as const;

function intParam(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{1,10}$/.test(v)) return null;
  const n = Number(v);
  return n > 0 && n <= 2147483647 ? n : null;
}

/** The gym from :gymId if the caller manages it. Unknown gym and someone else's gym get the same 403. */
async function managedGym(req: Request, res: Response): Promise<GymClub | null> {
  const id = intParam(req.params.gymId);
  const [gym] = id == null ? [] : await db.select().from(gymClubsTable).where(eq(gymClubsTable.id, id)).limit(1);
  if (!gym || !(await canManageGym(gym, req.userId!))) {
    res.status(403).json(NOT_MANAGER);
    return null;
  }
  return gym;
}

async function missionOfGym(gymId: number, raw: unknown) {
  const id = intParam(raw);
  if (id == null) return null;
  const [m] = await db.select().from(gymMissionsTable).where(and(eq(gymMissionsTable.id, id), eq(gymMissionsTable.gymId, gymId))).limit(1);
  return m ?? null;
}

const missionNotFound = (res: Response) => res.status(404).json({ error: "Mission not found.", code: "MISSION_NOT_FOUND" });

// ── Manager: owner / site admin ─────────────────────────────────────────────

// GET /gyms/:gymId/missions?includeArchived=1
router.get("/gyms/:gymId/missions", async (req, res) => {
  const gym = await managedGym(req, res);
  if (!gym) return;
  const includeArchived = req.query.includeArchived === "1" || req.query.includeArchived === "true";
  res.set("Cache-Control", "no-store");
  res.json({ missions: await listManagerMissions(gym.id, includeArchived), settings: await getMissionSettings(gym.id) });
});

// GET /gyms/:gymId/missions/progress?week=YYYY-MM-DD → names + counts only
router.get("/gyms/:gymId/missions/progress", async (req, res) => {
  const gym = await managedGym(req, res);
  if (!gym) return;
  const week = parseWeekParam(req.query.week);
  res.set("Cache-Control", "no-store");
  res.json({ week, members: await missionProgress(gym.id, week) });
});

// PUT /gyms/:gymId/missions/settings { includeAiPlan?, countInLeaderboard? }
router.put("/gyms/:gymId/missions/settings", async (req, res) => {
  const gym = await managedGym(req, res);
  if (!gym) return;
  const b = (req.body ?? {}) as Record<string, unknown>;
  const patch: { includeAiPlan?: boolean; countInLeaderboard?: boolean } = {};
  for (const k of ["includeAiPlan", "countInLeaderboard"] as const) {
    if (b[k] === undefined) continue;
    if (typeof b[k] !== "boolean") {
      res.status(400).json({ error: `${k} must be true or false.`, code: "INVALID_SETTINGS" });
      return;
    }
    patch[k] = b[k] as boolean;
  }
  res.json({ settings: await putMissionSettings(gym.id, patch) });
});

// POST /gyms/:gymId/missions
router.post("/gyms/:gymId/missions", async (req, res) => {
  const gym = await managedGym(req, res);
  if (!gym) return;
  const parsed = parseMissionBody(req.body, "create");
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, code: parsed.code });
    return;
  }
  const r = resolveMission(null, parsed.patch, utcDay(new Date()));
  if (!r.ok) {
    res.status(400).json({ error: r.error, code: r.code });
    return;
  }
  const bad = await nonMembers(gym.id, r.fields.targetFighterIds);
  if (bad.length > 0) {
    res.status(400).json({ error: "Every selected member must be in this gym.", code: "TARGET_NOT_MEMBER" });
    return;
  }
  if ((await activeMissionCount(gym.id)) >= ACTIVE_MISSIONS_CAP) {
    res.status(409).json({ error: `A gym can have at most ${ACTIVE_MISSIONS_CAP} active missions. Archive one first.`, code: "MISSION_CAP" });
    return;
  }
  if (!rateLimitCheck(`gymmission-c:${req.userId}`, MISSION_CREATE_PER_HOUR, 60 * 60 * 1000, createStore)) {
    res.status(429).json({ error: "You're creating missions too fast. Try again later.", code: "RATE_LIMITED" });
    return;
  }
  const { targetFighterIds, ...cols } = r.fields;
  const [m] = await db
    .insert(gymMissionsTable)
    .values({ ...cols, gymId: gym.id, createdByUserId: req.userId! })
    .returning();
  await setTargets(m!.id, targetFighterIds);
  const [dto] = await managerDTOs(gym.id, [m!]);
  res.status(201).json({ mission: dto });
});

// PATCH /gyms/:gymId/missions/:id  (partial; also { archived: true|false })
router.patch("/gyms/:gymId/missions/:id", async (req, res) => {
  const gym = await managedGym(req, res);
  if (!gym) return;
  const m = await missionOfGym(gym.id, req.params.id);
  if (!m) {
    missionNotFound(res);
    return;
  }
  const parsed = parseMissionBody(req.body, "patch");
  if (!parsed.ok) {
    res.status(400).json({ error: parsed.error, code: parsed.code });
    return;
  }
  const existingTargets = (await targetsOf([m.id])).get(m.id) ?? [];
  const r = resolveMission(fieldsOf(m, existingTargets), parsed.patch, utcDay(new Date()));
  if (!r.ok) {
    res.status(400).json({ error: r.error, code: r.code });
    return;
  }
  // Only newly sent targets must be current members (a stored target who since left is dropped silently).
  if (parsed.patch.targetFighterIds !== undefined) {
    const bad = await nonMembers(gym.id, r.fields.targetFighterIds);
    if (bad.length > 0) {
      res.status(400).json({ error: "Every selected member must be in this gym.", code: "TARGET_NOT_MEMBER" });
      return;
    }
  }
  const unarchive = parsed.patch.archived === false && m.archivedAt != null;
  if (unarchive && (await activeMissionCount(gym.id)) >= ACTIVE_MISSIONS_CAP) {
    res.status(409).json({ error: `A gym can have at most ${ACTIVE_MISSIONS_CAP} active missions. Archive one first.`, code: "MISSION_CAP" });
    return;
  }
  const { targetFighterIds, ...cols } = r.fields;
  const archivedAt = parsed.patch.archived === undefined ? m.archivedAt : parsed.patch.archived ? (m.archivedAt ?? new Date()) : null;
  const [updated] = await db
    .update(gymMissionsTable)
    .set({ ...cols, archivedAt, updatedAt: new Date() })
    .where(eq(gymMissionsTable.id, m.id))
    .returning();
  await setTargets(m.id, targetFighterIds);
  const [dto] = await managerDTOs(gym.id, [updated!]);
  res.json({ mission: dto });
});

// DELETE /gyms/:gymId/missions/:id → archive (soft, idempotent). Past completions keep counting.
router.delete("/gyms/:gymId/missions/:id", async (req, res) => {
  const gym = await managedGym(req, res);
  if (!gym) return;
  const m = await missionOfGym(gym.id, req.params.id);
  if (!m) {
    missionNotFound(res);
    return;
  }
  let row = m;
  if (m.archivedAt == null) {
    [row] = await db.update(gymMissionsTable).set({ archivedAt: new Date(), updatedAt: new Date() }).where(eq(gymMissionsTable.id, m.id)).returning();
  }
  const [dto] = await managerDTOs(gym.id, [row!]);
  res.json({ ok: true, mission: dto });
});

// ── Member ──────────────────────────────────────────────────────────────────

// GET /gym/missions → this week's gym missions for me. Empty (gymId null) when not in a gym.
router.get("/gym/missions", async (req, res) => {
  const fighter = await fighterOfUser(req.userId!);
  const weekStart = currentWeekStart();
  res.set("Cache-Control", "no-store");
  if (!fighter?.gymId) {
    res.json({ gymId: null, settings: { ...DEFAULT_MISSION_SETTINGS }, weekStart, items: [] });
    return;
  }
  res.json({
    gymId: fighter.gymId,
    settings: await getMissionSettings(fighter.gymId),
    weekStart,
    items: await memberMissionItems(fighter),
  });
});

// POST /gym/missions/:id/complete { done: boolean } — idempotent, current UTC week
router.post("/gym/missions/:id/complete", async (req, res) => {
  const done = (req.body as { done?: unknown } | undefined)?.done;
  if (typeof done !== "boolean") {
    res.status(400).json({ error: "done (boolean) required", code: "INVALID_BODY" });
    return;
  }
  const id = intParam(req.params.id);
  const fighter = await fighterOfUser(req.userId!);
  if (id == null || !fighter) {
    missionNotFound(res);
    return;
  }
  const r = await completeMission(fighter, id, done);
  if (!r.ok) {
    res.status(r.status).json({ error: r.error, code: r.code });
    return;
  }
  res.json({ item: r.item });
});

export default router;
