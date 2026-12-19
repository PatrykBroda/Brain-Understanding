import {
  db,
  gymClubsTable,
  fightersTable,
  usersTable,
  weeklyPlansTable,
  weeklyPlanItemCompletionsTable,
  dailyCheckinsTable,
  userRolesTable,
  type Fighter,
  type GymClub,
} from "@workspace/db";
import { and, asc, count, countDistinct, eq, gte, ilike, inArray, or, sql } from "drizzle-orm";
import {
  formatGymCode,
  generateGymCode,
  isHexColor,
  readableOn,
  rankMembers,
  type LeaderboardWindow,
  type MemberActivity,
  scoreOf,
} from "./gymLogic";
import { gymMissionsDoneByFighter } from "./gymMissionsService";

export type GymDTO = {
  id: number;
  name: string;
  slug: string;
  tagline: string;
  location: string;
  primaryColor: string;
  accentColor: string;
  /** Black/white that reads on primaryColor. */
  onPrimary: string;
  hasLogo: boolean;
  /** Cache-buster for the logo URL (`/api/gyms/:id/logo?v=`). */
  logoVersion: number | null;
  memberCount: number;
  /** Viewer can edit branding / rotate the code (gym owner or site admin). */
  canManage: boolean;
  /** Join code (6 digits). Not a secret: printed on the gym wall, any member may see and share it. */
  code?: string;
};

/** Slim, public-to-members branding attached to the fighter card. */
export type GymBrand = Pick<
  GymDTO,
  "id" | "name" | "tagline" | "primaryColor" | "accentColor" | "onPrimary" | "hasLogo" | "logoVersion"
>;

export function toBrand(g: GymClub): GymBrand {
  return {
    id: g.id,
    name: g.name,
    tagline: g.tagline,
    primaryColor: g.primaryColor,
    accentColor: g.accentColor,
    onPrimary: readableOn(g.primaryColor),
    hasLogo: !!g.logoBase64,
    logoVersion: g.logoUpdatedAt ? g.logoUpdatedAt.getTime() : null,
  };
}

export async function memberCount(gymId: number): Promise<number> {
  const [row] = await db.select({ n: count() }).from(fightersTable).where(eq(fightersTable.gymId, gymId));
  return Number(row?.n ?? 0);
}

export async function isSiteAdmin(userId: string): Promise<boolean> {
  const [u] = await db.select({ a: usersTable.isAdmin }).from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  return !!u?.a;
}

export async function canManageGym(gym: GymClub, userId: string): Promise<boolean> {
  return gym.ownerUserId === userId || (await isSiteAdmin(userId));
}

export async function toDTO(g: GymClub, viewerUserId: string): Promise<GymDTO> {
  const canManage = await canManageGym(g, viewerUserId);
  return {
    ...toBrand(g),
    slug: g.slug,
    location: g.location,
    memberCount: await memberCount(g.id),
    canManage,
    code: g.code,
  };
}

export async function findGymByCode(code: string): Promise<GymClub | null> {
  if (!code) return null;
  const [g] = await db.select().from(gymClubsTable).where(and(eq(gymClubsTable.code, code), eq(gymClubsTable.active, true))).limit(1);
  return g ?? null;
}

/** Generate a 6-digit code that is not in use (the DB unique index is the final guard). */
export async function freshCode(prefix = ""): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const c = generateGymCode(prefix);
    const [hit] = await db.select({ id: gymClubsTable.id }).from(gymClubsTable).where(eq(gymClubsTable.code, c)).limit(1);
    if (!hit) return c;
  }
  throw new Error("could not generate a unique gym code");
}

export function validateBranding(body: Record<string, unknown>):
  | { ok: true; patch: Partial<Pick<GymClub, "name" | "tagline" | "location" | "primaryColor" | "accentColor">> }
  | { ok: false; error: string } {
  const patch: Partial<Pick<GymClub, "name" | "tagline" | "location" | "primaryColor" | "accentColor">> = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 80) return { ok: false, error: "name must be 1-80 chars" };
    patch.name = body.name.trim();
  }
  for (const [k, max] of [["tagline", 120], ["location", 120]] as const) {
    if (body[k] !== undefined) {
      if (typeof body[k] !== "string" || (body[k] as string).trim().length > max) return { ok: false, error: `${k} must be at most ${max} chars` };
      patch[k] = (body[k] as string).trim();
    }
  }
  for (const k of ["primaryColor", "accentColor"] as const) {
    if (body[k] !== undefined) {
      if (!isHexColor(body[k])) return { ok: false, error: `${k} must be #RRGGBB` };
      patch[k] = (body[k] as string).toUpperCase();
    }
  }
  return { ok: true, patch };
}

/** Members of a gym with their activity counts inside the window. */
export async function memberActivity(gymId: number, windowDays: LeaderboardWindow, now = new Date()): Promise<MemberActivity[]> {
  const members = await db
    .select({ id: fightersTable.id, name: fightersTable.name, visible: fightersTable.gymLeaderboardVisible })
    .from(fightersTable)
    .where(eq(fightersTable.gymId, gymId));
  if (members.length === 0) return [];
  const ids = members.map((m) => m.id);
  const since = new Date(now.getTime() - windowDays * 86_400_000);
  // checkin_date is a UTC calendar day: "last 7 days" = today and the 6 days before it.
  const sinceDay = new Date(now.getTime() - (windowDays - 1) * 86_400_000).toISOString().slice(0, 10);

  const missions = await db
    .select({ fighterId: weeklyPlansTable.fighterId, n: count() })
    .from(weeklyPlanItemCompletionsTable)
    .innerJoin(weeklyPlansTable, eq(weeklyPlansTable.id, weeklyPlanItemCompletionsTable.planId))
    .where(and(inArray(weeklyPlansTable.fighterId, ids), gte(weeklyPlanItemCompletionsTable.completedAt, since)))
    .groupBy(weeklyPlansTable.fighterId);
  const checkins = await db
    .select({ fighterId: dailyCheckinsTable.fighterId, n: countDistinct(dailyCheckinsTable.checkinDate) })
    .from(dailyCheckinsTable)
    .where(and(inArray(dailyCheckinsTable.fighterId, ids), gte(dailyCheckinsTable.checkinDate, sinceDay)))
    .groupBy(dailyCheckinsTable.fighterId);

  const gm = await gymMissionsDoneByFighter(gymId, ids, since);

  const m = new Map(missions.map((r) => [r.fighterId, Number(r.n)]));
  const c = new Map(checkins.map((r) => [r.fighterId, Number(r.n)]));
  return members.map((f) => ({
    fighterId: f.id,
    name: f.name.trim() || "Fighter",
    visible: f.visible,
    missionsDone: m.get(f.id) ?? 0,
    checkinDays: c.get(f.id) ?? 0,
    gymMissionsDone: gm.get(f.id) ?? 0,
  }));
}

export async function leaderboard(gymId: number, windowDays: LeaderboardWindow, viewerFighterId: number | null, now = new Date()) {
  const activity = await memberActivity(gymId, windowDays, now);
  const rows = rankMembers(activity);
  const me = viewerFighterId != null ? activity.find((a) => a.fighterId === viewerFighterId) : undefined;
  const myRow = rows.find((r) => r.fighterId === viewerFighterId);
  return {
    windowDays,
    since: new Date(now.getTime() - windowDays * 86_400_000).toISOString(),
    metric: "missions completed + gym missions completed + days checked in",
    // Everything below is a fighter's display name + counts: no weight, DOB, email or readiness values.
    // `missionsDone` stays the AI-plan count (installed builds); `gymMissionsDone` is additive and `score` is authoritative.
    rows: rows.map((r) => ({
      rank: r.rank,
      name: r.name,
      missionsDone: r.missionsDone,
      checkinDays: r.checkinDays,
      gymMissionsDone: r.gymMissionsDone,
      score: r.score,
      isMe: r.fighterId === viewerFighterId,
    })),
    me: me
      ? {
          hidden: !me.visible,
          rank: myRow?.rank ?? null,
          missionsDone: me.missionsDone,
          checkinDays: me.checkinDays,
          gymMissionsDone: me.gymMissionsDone ?? 0,
          score: scoreOf(me),
        }
      : null,
    hiddenCount: activity.filter((a) => !a.visible).length,
  };
}

/** Escape LIKE wildcards so a search for "%" is a literal search. */
const likeEscape = (v: string) => v.replace(/[\\%_]/g, (c) => "\\" + c);

export type GymClubHit = { id: number; name: string; city: string };

/**
 * Public search over code-based gyms (gym_clubs): name or location, active only.
 * Returns id, name and city ONLY. The join code is never part of a search result.
 */
export async function searchGymClubs(q: string | undefined, limit = 20): Promise<GymClubHit[]> {
  const conds = [eq(gymClubsTable.active, true)];
  const term = (q ?? "").trim();
  if (term) {
    const pat = `%${likeEscape(term)}%`;
    conds.push(or(ilike(gymClubsTable.name, pat), ilike(gymClubsTable.location, pat))!);
  }
  return db
    .select({ id: gymClubsTable.id, name: gymClubsTable.name, city: gymClubsTable.location })
    .from(gymClubsTable)
    .where(and(...conds))
    .orderBy(asc(sql`lower(${gymClubsTable.name})`), asc(gymClubsTable.id))
    .limit(limit);
}

export type GymRole = "owner" | "member";
/** The viewer's own relationship to their code-based gym (GET /gym `membership`). */
export type GymMembershipDTO = { role: GymRole; joinedAt: string | null; leaderboardVisible: boolean };
/** Slim code-gym membership for GET /junior/me `club` (Parent/Coach views). Never the join code. */
export type ClubRef = { id: number; name: string; role: GymRole; joinedAt: string | null };

export function membershipOf(
  fighter: Pick<Fighter, "gymJoinedAt" | "gymLeaderboardVisible">,
  gym: Pick<GymClub, "ownerUserId">,
  viewerUserId: string,
): GymMembershipDTO {
  return {
    role: gym.ownerUserId === viewerUserId ? "owner" : "member",
    joinedAt: fighter.gymJoinedAt ? fighter.gymJoinedAt.toISOString() : null,
    leaderboardVisible: fighter.gymLeaderboardVisible,
  };
}

/**
 * The code-gym this user is in, read-only by user id. Deliberately does NOT go through getUserFighter /
 * ensureFighter: a Parent/Coach-only account must never get a stub fighter just by opening the app.
 */
export async function clubOfUser(userId: string): Promise<ClubRef | null> {
  const [row] = await db
    .select({ id: gymClubsTable.id, name: gymClubsTable.name, ownerUserId: gymClubsTable.ownerUserId, joinedAt: fightersTable.gymJoinedAt })
    .from(fightersTable)
    .innerJoin(gymClubsTable, eq(gymClubsTable.id, fightersTable.gymId))
    .where(eq(fightersTable.userId, userId))
    .limit(1);
  if (!row) return null;
  return { id: row.id, name: row.name, role: row.ownerUserId === userId ? "owner" : "member", joinedAt: row.joinedAt ? row.joinedAt.toISOString() : null };
}

/**
 * The 404 body for /gym/join and POST /gyms when the user has no fighter row. `code` stays NO_FIGHTER for
 * installed builds; `reason` (additive) tells a Parent/Coach-only account it needs the Athlete view, instead
 * of the misleading "finish setting up your profile".
 */
export async function noFighterBody(userId: string): Promise<{ error: string; code: "NO_FIGHTER"; reason?: "ATHLETE_VIEW_REQUIRED" }> {
  const roles = await db.select({ role: userRolesTable.role }).from(userRolesTable).where(eq(userRolesTable.userId, userId));
  if (roles.length > 0 && !roles.some((r) => r.role === "athlete")) {
    return {
      error: "Gym codes join your own training profile. Switch to the Athlete view first, then enter the code.",
      code: "NO_FIGHTER",
      reason: "ATHLETE_VIEW_REQUIRED",
    };
  }
  return { error: "Finish setting up your profile first.", code: "NO_FIGHTER" };
}

/** One row of GET /gyms/:id/members (managers only). Display-safe fields only: never email, DOB or weight. */
export type GymMemberDTO = {
  fighterId: number;
  name: string;
  joinedAt: string | null;
  /** True for the gym owner (was hard-coded false before; kept for installed builds). */
  isOwner: boolean;
  role: GymRole;
  leaderboardVisible: boolean;
};

export function memberDTO(
  r: { fighterId: number; userId: string | null; name: string; joinedAt: Date | null; leaderboardVisible: boolean },
  gym: Pick<GymClub, "ownerUserId">,
): GymMemberDTO {
  const isOwner = gym.ownerUserId != null && r.userId === gym.ownerUserId;
  return {
    fighterId: r.fighterId,
    name: r.name.trim() || "Fighter",
    joinedAt: r.joinedAt?.toISOString() ?? null,
    isOwner,
    role: isOwner ? "owner" : "member",
    leaderboardVisible: r.leaderboardVisible,
  };
}

/**
 * The gym this user owns, for the 409 ALREADY_OWNER answer: "You already own X, rejoin with its code".
 * Only ever returned to the owner themself, so the code is included.
 */
export type OwnedGymRef = { id: number; name: string; code: string; codeDisplay: string };
export async function ownedGymRef(userId: string): Promise<OwnedGymRef | null> {
  const [g] = await db
    .select({ id: gymClubsTable.id, name: gymClubsTable.name, code: gymClubsTable.code })
    .from(gymClubsTable)
    .where(eq(gymClubsTable.ownerUserId, userId))
    .limit(1);
  return g ? { id: g.id, name: g.name, code: g.code, codeDisplay: formatGymCode(g.code) } : null;
}
