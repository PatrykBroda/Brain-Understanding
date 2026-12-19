import {
  db,
  fightersTable,
  gymMissionsTable,
  gymMissionTargetsTable,
  gymMissionCompletionsTable,
  gymMissionSettingsTable,
  type Fighter,
  type GymMission,
} from "@workspace/db";
import { and, asc, count, eq, gte, inArray, isNull, or } from "drizzle-orm";
import { coversWeek, currentWeekStart, isDoneFor, occurrenceFor, type MissionFields } from "./gymMissionsLogic";

export type MissionSettingsDTO = { includeAiPlan: boolean; countInLeaderboard: boolean };
export const DEFAULT_MISSION_SETTINGS: MissionSettingsDTO = { includeAiPlan: true, countInLeaderboard: true };

export async function getMissionSettings(gymId: number): Promise<MissionSettingsDTO> {
  const [s] = await db.select().from(gymMissionSettingsTable).where(eq(gymMissionSettingsTable.gymId, gymId)).limit(1);
  return s ? { includeAiPlan: s.includeAiPlan, countInLeaderboard: s.countInLeaderboard } : { ...DEFAULT_MISSION_SETTINGS };
}

export async function putMissionSettings(gymId: number, patch: Partial<MissionSettingsDTO>): Promise<MissionSettingsDTO> {
  const next = { ...(await getMissionSettings(gymId)), ...patch };
  await db
    .insert(gymMissionSettingsTable)
    .values({ gymId, ...next })
    .onConflictDoUpdate({ target: gymMissionSettingsTable.gymId, set: { ...next, updatedAt: new Date() } });
  return next;
}

/** Current member fighter ids of a gym. */
export async function gymMemberIds(gymId: number): Promise<number[]> {
  const rows = await db.select({ id: fightersTable.id }).from(fightersTable).where(eq(fightersTable.gymId, gymId));
  return rows.map((r) => r.id);
}

/** mission id → targeted fighter ids (only rows; callers intersect with current members). */
export async function targetsOf(missionIds: number[]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (missionIds.length === 0) return out;
  const rows = await db.select().from(gymMissionTargetsTable).where(inArray(gymMissionTargetsTable.missionId, missionIds));
  for (const r of rows) out.set(r.missionId, [...(out.get(r.missionId) ?? []), r.fighterId]);
  return out;
}

/** (missionId, fighterId) → occurrence dates. */
async function completionsOf(missionIds: number[], fighterIds?: number[]) {
  const out = new Map<string, { occ: string[]; last: Date | null }>();
  if (missionIds.length === 0 || (fighterIds && fighterIds.length === 0)) return out;
  const conds = [inArray(gymMissionCompletionsTable.missionId, missionIds)];
  if (fighterIds) conds.push(inArray(gymMissionCompletionsTable.fighterId, fighterIds));
  const rows = await db.select().from(gymMissionCompletionsTable).where(and(...conds));
  for (const r of rows) {
    const k = `${r.missionId}:${r.fighterId}`;
    const e = out.get(k) ?? { occ: [], last: null };
    e.occ.push(r.occurrenceDate);
    e.last = !e.last || r.completedAt > e.last ? r.completedAt : e.last;
    out.set(k, e);
  }
  return out;
}

export function fieldsOf(m: GymMission, targets: number[]): MissionFields {
  return {
    title: m.title,
    detail: m.detail,
    category: m.category as MissionFields["category"],
    suggestedDays: m.suggestedDays,
    startDate: m.startDate,
    endDate: m.endDate,
    recurringWeekly: m.recurringWeekly,
    audience: m.audience as MissionFields["audience"],
    targetFighterIds: targets,
  };
}

const isEligible = (m: GymMission, fighterId: number, targets: number[]) => m.audience === "all" || targets.includes(fighterId);

export type ManagerMissionDTO = MissionFields & {
  id: number;
  archived: boolean;
  thisWeek: { done: number; eligible: number };
};

/**
 * Manager list. `thisWeek.eligible` = current members the mission applies to this week (0 when it does not run this
 * week or is archived); `thisWeek.done` = how many of them have it done for this week.
 */
export async function listManagerMissions(gymId: number, includeArchived: boolean, now = new Date()): Promise<ManagerMissionDTO[]> {
  const conds = [eq(gymMissionsTable.gymId, gymId)];
  if (!includeArchived) conds.push(isNull(gymMissionsTable.archivedAt));
  const missions = await db.select().from(gymMissionsTable).where(and(...conds)).orderBy(asc(gymMissionsTable.id));
  return managerDTOs(gymId, missions, now);
}

export async function managerDTOs(gymId: number, missions: GymMission[], now = new Date()): Promise<ManagerMissionDTO[]> {
  const week = currentWeekStart(now);
  const ids = missions.map((m) => m.id);
  const members = await gymMemberIds(gymId);
  const targets = await targetsOf(ids);
  const comps = await completionsOf(ids, members);
  return missions.map((m) => {
    const t = (targets.get(m.id) ?? []).filter((id) => members.includes(id));
    const live = m.archivedAt == null && coversWeek(m, week);
    const audience = m.audience === "all" ? members : t;
    const done = live ? audience.filter((fid) => isDoneFor(m, week, comps.get(`${m.id}:${fid}`)?.occ ?? [])).length : 0;
    return {
      id: m.id,
      ...fieldsOf(m, m.audience === "selected" ? t : []),
      archived: m.archivedAt != null,
      thisWeek: { done, eligible: live ? audience.length : 0 },
    };
  });
}

export async function activeMissionCount(gymId: number): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(gymMissionsTable)
    .where(and(eq(gymMissionsTable.gymId, gymId), isNull(gymMissionsTable.archivedAt)));
  return Number(r?.n ?? 0);
}

/** Ids from `ids` that are NOT current members of the gym. */
export async function nonMembers(gymId: number, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: fightersTable.id })
    .from(fightersTable)
    .where(and(inArray(fightersTable.id, ids), eq(fightersTable.gymId, gymId)));
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((id) => !ok.has(id));
}

export async function setTargets(missionId: number, ids: number[]): Promise<void> {
  await db.delete(gymMissionTargetsTable).where(eq(gymMissionTargetsTable.missionId, missionId));
  if (ids.length > 0) await db.insert(gymMissionTargetsTable).values(ids.map((fighterId) => ({ missionId, fighterId }))).onConflictDoNothing();
}

// ── Member side ─────────────────────────────────────────────────────────────

export type MemberMissionItem = {
  id: number;
  source: "gym";
  title: string;
  detail: string;
  category: string;
  suggestedDays: string;
  recurringWeekly: boolean;
  done: boolean;
  completedAt: string | null;
};

/**
 * Read-only fighter lookup by user id. Never creates a stub fighter (Parent/Coach-only accounts must not get one
 * just by opening a screen), same as clubOfUser.
 */
export async function fighterOfUser(userId: string): Promise<Fighter | null> {
  const [f] = await db.select().from(fightersTable).where(eq(fightersTable.userId, userId)).limit(1);
  return f ?? null;
}

/** Active missions of the fighter's gym that run this week and apply to them. */
export async function memberMissionItems(fighter: Pick<Fighter, "id" | "gymId">, now = new Date()): Promise<MemberMissionItem[]> {
  if (fighter.gymId == null) return [];
  const week = currentWeekStart(now);
  const missions = await db
    .select()
    .from(gymMissionsTable)
    .where(and(eq(gymMissionsTable.gymId, fighter.gymId), isNull(gymMissionsTable.archivedAt)))
    .orderBy(asc(gymMissionsTable.id));
  const live = missions.filter((m) => coversWeek(m, week));
  const targets = await targetsOf(live.filter((m) => m.audience === "selected").map((m) => m.id));
  const mine = live.filter((m) => isEligible(m, fighter.id, targets.get(m.id) ?? []));
  const comps = await completionsOf(mine.map((m) => m.id), [fighter.id]);
  return mine.map((m) => memberItem(m, week, comps.get(`${m.id}:${fighter.id}`)));
}

function memberItem(m: GymMission, week: string, c: { occ: string[]; last: Date | null } | undefined): MemberMissionItem {
  const done = isDoneFor(m, week, c?.occ ?? []);
  return {
    id: m.id,
    source: "gym",
    title: m.title,
    detail: m.detail,
    category: m.category,
    suggestedDays: m.suggestedDays,
    recurringWeekly: m.recurringWeekly,
    done,
    completedAt: done && c?.last ? c.last.toISOString() : null,
  };
}

export type CompleteResult = { ok: true; item: MemberMissionItem } | { ok: false; status: 403 | 404; code: "NOT_ELIGIBLE" | "MISSION_NOT_FOUND"; error: string };

/** Tick / untick a mission for the current UTC week. Idempotent both ways. */
export async function completeMission(fighter: Pick<Fighter, "id" | "gymId">, missionId: number, done: boolean, now = new Date()): Promise<CompleteResult> {
  const [m] = await db.select().from(gymMissionsTable).where(eq(gymMissionsTable.id, missionId)).limit(1);
  if (!m || fighter.gymId == null || m.gymId !== fighter.gymId) {
    return { ok: false, status: 404, code: "MISSION_NOT_FOUND", error: "Mission not found." };
  }
  const week = currentWeekStart(now);
  const targets = m.audience === "selected" ? (await targetsOf([m.id])).get(m.id) ?? [] : [];
  if (m.archivedAt != null || !coversWeek(m, week) || !isEligible(m, fighter.id, targets)) {
    return { ok: false, status: 403, code: "NOT_ELIGIBLE", error: "This mission isn't set for you this week." };
  }
  const own = and(eq(gymMissionCompletionsTable.missionId, m.id), eq(gymMissionCompletionsTable.fighterId, fighter.id));
  if (done) {
    const existing = await completionsOf([m.id], [fighter.id]);
    if (!isDoneFor(m, week, existing.get(`${m.id}:${fighter.id}`)?.occ ?? [])) {
      // The unique index makes a racing double tap a no-op.
      await db
        .insert(gymMissionCompletionsTable)
        .values({ missionId: m.id, fighterId: fighter.id, occurrenceDate: occurrenceFor(m, week), completedAt: now })
        .onConflictDoNothing();
    }
  } else {
    // One-off: any completion is "the" completion. Recurring: only this week's.
    await db
      .delete(gymMissionCompletionsTable)
      .where(m.recurringWeekly ? and(own, eq(gymMissionCompletionsTable.occurrenceDate, week)) : own);
  }
  const after = await completionsOf([m.id], [fighter.id]);
  return { ok: true, item: memberItem(m, week, after.get(`${m.id}:${fighter.id}`)) };
}

// ── Owner progress ──────────────────────────────────────────────────────────

export type ProgressRow = { fighterId: number; name: string; done: number; eligible: number };

/**
 * Per-member counts for one week (names + counts only). Missions archived before the week started are left out;
 * one archived during or after it still counts for that week.
 */
export async function missionProgress(gymId: number, week: string): Promise<ProgressRow[]> {
  const members = await db
    .select({ id: fightersTable.id, name: fightersTable.name })
    .from(fightersTable)
    .where(eq(fightersTable.gymId, gymId))
    .orderBy(asc(fightersTable.id));
  const weekStartTs = new Date(`${week}T00:00:00Z`);
  const missions = (
    await db
      .select()
      .from(gymMissionsTable)
      .where(and(eq(gymMissionsTable.gymId, gymId), or(isNull(gymMissionsTable.archivedAt), gte(gymMissionsTable.archivedAt, weekStartTs))))
  ).filter((m) => coversWeek(m, week));
  const ids = missions.map((m) => m.id);
  const targets = await targetsOf(ids);
  const comps = await completionsOf(ids, members.map((f) => f.id));
  return members.map((f) => {
    const mine = missions.filter((m) => isEligible(m, f.id, targets.get(m.id) ?? []));
    return {
      fighterId: f.id,
      name: f.name.trim() || "Fighter",
      done: mine.filter((m) => isDoneFor(m, week, comps.get(`${m.id}:${f.id}`)?.occ ?? [])).length,
      eligible: mine.length,
    };
  });
}

// ── Leaderboard ─────────────────────────────────────────────────────────────

/**
 * fighterId → gym-mission completions inside the window, counting only missions of THIS gym (no cross-gym leak
 * after a switch) and nothing when the gym turned countInLeaderboard off. Archived missions' past completions
 * still count. Each (mission, fighter, occurrence) is one row by the unique index, so nothing is double counted.
 */
export async function gymMissionsDoneByFighter(gymId: number, fighterIds: number[], since: Date): Promise<Map<number, number>> {
  if (fighterIds.length === 0) return new Map();
  const settings = await getMissionSettings(gymId);
  if (!settings.countInLeaderboard) return new Map();
  const rows = await db
    .select({ fighterId: gymMissionCompletionsTable.fighterId, n: count() })
    .from(gymMissionCompletionsTable)
    .innerJoin(gymMissionsTable, eq(gymMissionsTable.id, gymMissionCompletionsTable.missionId))
    .where(
      and(
        eq(gymMissionsTable.gymId, gymId),
        inArray(gymMissionCompletionsTable.fighterId, fighterIds),
        gte(gymMissionCompletionsTable.completedAt, since),
      ),
    )
    .groupBy(gymMissionCompletionsTable.fighterId);
  return new Map(rows.map((r) => [r.fighterId, Number(r.n)]));
}

