/**
 * Junior Portal (pilot) client logic. Pure functions only so they are unit-testable without React Native.
 * The server is the authority for every permission: nothing here decides access, it only chooses which
 * screens to show and how to word server answers.
 */

export type JuniorRole = "athlete" | "parent" | "coach";

export interface JuniorMe {
  roles: JuniorRole[];
  activeRole: JuniorRole | null;
  staff: { gymId: string; role: "coach" | "admin"; gymName: string }[];
  children: {
    id: string;
    displayName: string;
    birthYearMonth: string;
    membership: { status: "pending" | "approved" | "rejected"; gymId: string; gymName: string } | null;
  }[];
  parentEntitlement: boolean;
  /** Additive (newer servers): the code-based gym this account joined with a 6-digit code. Absent = unknown/none. */
  club?: { id: number; name: string; role: "owner" | "member"; joinedAt?: string | null } | null;
}

export type JuniorEntry = "loading" | "athlete" | "parent" | "coach";

/**
 * Which app should this signed-in user land in?
 *  - flag off / config unreachable  -> athlete (the unchanged app)
 *  - no role rows (every existing athlete) -> athlete
 *  - last active role decides otherwise
 */
export function decideEntry(config: { enabled: boolean } | null | undefined, me: JuniorMe | null | undefined, configFailed = false): JuniorEntry {
  if (configFailed) return "athlete";
  if (!config) return "loading";
  if (!config.enabled) return "athlete";
  if (!me) return "loading";
  if (me.roles.length === 0) return "athlete";
  if (me.activeRole === "parent") return "parent";
  if (me.activeRole === "coach") return "coach";
  return "athlete";
}

/**
 * The gym entry point for the Parent/Coach views. Junior staff rows win (they grant coach access); otherwise a
 * code-gym membership (`club`) opens that gym instead of sending the user back to a code entry. null while
 * /junior/me has not loaded (never guess "no gym").
 */
export type RoleGymAction =
  | { kind: "staff"; label: string; href: "/(coach)/board" }
  | { kind: "club"; label: string; href: "/gym" }
  | { kind: "none"; label: string; href: "/join-gym" };
export function roleGymAction(me: JuniorMe | null | undefined): RoleGymAction | null {
  if (!me) return null;
  const staff = me.staff?.[0];
  if (staff) return { kind: "staff", label: `Open ${staff.gymName}`, href: "/(coach)/board" };
  if (me.club) return { kind: "club", label: `Open ${me.club.name}`, href: "/gym" };
  return { kind: "none", label: "Join a gym", href: "/join-gym" };
}

export function juniorErrorCopy(code: string | undefined, fallback: string): string {
  switch (code) {
    case "PARENT_PLAN_REQUIRED":
      return "Adding new records needs a FRAME Family plan. Your history is safe and you can still read it.";
    case "MEMBERSHIP_NOT_APPROVED":
      return "The gym has not approved this child yet. You will see classes once they do.";
    case "CLASS_NOT_STARTED":
      return "You can log a class once it has started.";
    case "OUTSIDE_WINDOW":
      return "This class is too long ago to add. Ask your gym if it should be added.";
    case "CLASS_CANCELLED":
      return "This class was cancelled.";
    case "NO_GROUP":
      return "The gym has not placed this child in a class group yet.";
    case "HAS_LOGS":
      return fallback;
    case "LAST_ADMIN":
      return "A gym needs at least one admin.";
    case "INVALID_INVITE":
      return "That invite is invalid, expired, or meant for a different email.";
    case "CONSENT_REQUIRED":
      return "Please tick the parent consent box to continue.";
    case "AGE_ABOVE_MAXIMUM":
      return "Over-18s need their own FRAME account.";
    case "USERNAME_TAKEN":
      return "That username is taken. Try another.";
    case "NOT_GYM_STAFF":
      return "Only this gym's coaches and admins can see this.";
    case "ALREADY_STAFF":
      return "You already work at this gym.";
    case "NOT_PENDING":
      return "This request has already been answered.";
    case "RATE_LIMITED":
      return "Too many tries. Wait a moment and try again.";
    case "AI_NOT_AVAILABLE":
      return "AI coach and chat are not available for junior accounts yet.";
    default:
      return fallback;
  }
}

/** "3 sessions" / "1 session". */
export function sessionsLabel(n: number): string {
  return `${n} ${n === 1 ? "session" : "sessions"}`;
}

/** Whole years and months from "YYYY-MM" (we never store a full birth date for children). */
export function ageLabel(birthYearMonth: string, now: Date = new Date()): string {
  const m = /^(\d{4})-(\d{2})$/.exec(birthYearMonth);
  if (!m) return "";
  let months = (now.getUTCFullYear() - Number(m[1])) * 12 + (now.getUTCMonth() + 1 - Number(m[2]));
  if (months < 0) months = 0;
  const years = Math.floor(months / 12);
  return years >= 1 ? `${years} yr` : `${months} mo`;
}

/** A client-generated id for one logging intent. Re-sent unchanged on retry so the server de-duplicates. */
export function newClientLogId(rand: () => number = Math.random, now: () => number = Date.now): string {
  const r = () => Math.floor(rand() * 0xffffffff).toString(16).padStart(8, "0");
  return `log-${now().toString(36)}-${r()}${r()}`;
}

export function formatClassWhen(iso: string, timeZone = "Asia/Bangkok"): string {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  return `${day}, ${time}`;
}

// ── Phase 2: parent timeline, invites, privacy ───────────────────────────────

export type TimelineType = "session" | "observation" | "milestone" | "star" | "gym_change" | "membership";
export interface TimelineItem { type: TimelineType; at: string; title: string; detail?: string | null; refId?: string }

export function timelineLabel(t: TimelineType): string {
  switch (t) {
    case "session": return "Session";
    case "observation": return "Coach note";
    case "milestone": return "Milestone";
    case "star": return "Star of the Week";
    case "gym_change": return "Gym update";
    case "membership": return "Gym";
  }
}

/** Day heading for a timeline row; "Today"/"Yesterday" relative to `now`, in the gym's time zone. */
export function timelineDayLabel(iso: string, now: Date = new Date(), timeZone = "Asia/Bangkok"): string {
  const key = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(d);
  const day = key(new Date(iso));
  if (day === key(now)) return "Today";
  if (day === key(new Date(now.getTime() - 86_400_000))) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso));
}

export interface EmptyState { code: string; message: string }
/** Server wording wins; this only covers an older server that sends no message. */
export function emptyStateCopy(e: EmptyState | null | undefined): string | null {
  if (!e) return null;
  if (e.message) return e.message;
  switch (e.code) {
    case "NO_GYM": return "Choose a gym for your child to start their journey.";
    case "AWAITING_APPROVAL": return "Waiting for the gym to approve. You will see classes once they do.";
    case "NO_GROUP": return "The gym has not placed this child in a class group yet.";
    case "NO_SESSIONS": return "No sessions yet. They appear here when you add them.";
    case "NO_INVITES": return "No invitations right now.";
    default: return "Nothing to show yet.";
  }
}

export interface InviteRow { kind: "guardian" | "staff"; id: string; title: string; from: string | null; expiresAt: string }
export const inviteActionPath = (i: Pick<InviteRow, "kind" | "id">, decision: "accept" | "decline") => `/junior/my/invites/${i.kind}/${i.id}/${decision}`;

export interface PrivacySettings { coachSeesWellbeing: boolean; teamSeesRecognition: boolean }
export function privacySummary(p: PrivacySettings): string {
  return p.coachSeesWellbeing ? "Coaches can see your wellbeing averages." : "Coaches cannot see wellbeing entries.";
}

/** "Not logged" is never "absent": a class the family did not log says nothing about attendance. */
export function recapLine(r: { sessionsLogged: number; classesHeld: number }): string {
  const nl = Math.max(0, r.classesHeld - r.sessionsLogged);
  return `${r.sessionsLogged} logged of ${r.classesHeld} classes${nl > 0 ? ` (${nl} not logged)` : ""}`;
}

// ── Gym entry points (role views + /join-gym) ────────────────────────────────
// Two gym systems exist: code gyms ("clubs": your own account, chat, leaderboard) and junior-portal gyms (kids'
// places, coach staff rights). These helpers only decide what to show; the server still decides access.

/** Lower case, no accents, punctuation folded to single spaces: "Carlson-Gracie  Thalang" == "carlson gracie thalang". */
export function normGymName(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** One gym in /join-gym search: the code gym, the junior-portal gym, or both when they are the same place. */
export interface MergedGymHit<C extends { id: number; name: string; city: string | null }, J extends { id: string; name: string; city: string | null }> {
  key: string;
  name: string;
  city: string | null;
  club: C | null;
  junior: J | null;
}

/**
 * Merge the /junior/gym-search `clubs` and `gyms` lists so the same gym never shows twice with two unexplained
 * buttons. Same normalised name merges, unless both have a city and the cities differ (two branches). Each
 * entry merges at most once. Order: server order of clubs, then junior gyms that had no club partner.
 */
export function mergeGymHits<C extends { id: number; name: string; city: string | null }, J extends { id: string; name: string; city: string | null }>(
  clubs: readonly C[] | null | undefined,
  gyms: readonly J[] | null | undefined,
): MergedGymHit<C, J>[] {
  const left = [...(gyms ?? [])];
  const out: MergedGymHit<C, J>[] = [];
  for (const c of clubs ?? []) {
    const n = normGymName(c.name);
    const cc = normGymName(c.city);
    const i = left.findIndex((g) => {
      if (normGymName(g.name) !== n || !n) return false;
      const gc = normGymName(g.city);
      return !cc || !gc || cc === gc;
    });
    const j = i >= 0 ? left.splice(i, 1)[0]! : null;
    out.push({ key: `club-${c.id}${j ? `+gym-${j.id}` : ""}`, name: c.name, city: c.city || j?.city || null, club: c, junior: j });
  }
  for (const g of left) out.push({ key: `gym-${g.id}`, name: g.name, city: g.city, club: null, junior: g });
  return out;
}

/** "Owner" / "Member" for the gym card. Junior staff show as "Coach" (or "Admin"). */
export function gymRoleLabel(role: "owner" | "member" | "coach" | "admin" | null | undefined): string {
  switch (role) {
    case "owner": return "Owner";
    case "coach": return "Coach";
    case "admin": return "Admin";
    default: return "Member";
  }
}

/** "7 members · Owner" (count omitted when unknown, e.g. a /junior/me club without the full gym). */
export function gymMetaLine(memberCount: number | null | undefined, roleLabel: string): string {
  if (typeof memberCount !== "number" || memberCount < 0) return roleLabel;
  return `${memberCount} ${memberCount === 1 ? "member" : "members"} · ${roleLabel}`;
}

/** "CG" for "Carlson Gracie Thalang Phuket": the tile shown until a logo is uploaded. */
export function gymInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w));
  return words.slice(0, 2).map((w) => w.replace(/[^A-Za-z0-9]/g, "").charAt(0).toUpperCase()).join("") || "G";
}

export type ChildGymLine =
  | { childId: string; name: string; kind: "approved"; gymId: string; gymName: string }
  | { childId: string; name: string; kind: "pending"; gymId: string; gymName: string }
  | { childId: string; name: string; kind: "none" };

/** Where each child trains (from /junior/me children). A rejected request counts as "no gym yet". */
export function childGymLines(me: Pick<JuniorMe, "children"> | null | undefined): ChildGymLine[] {
  return (me?.children ?? []).map((c) => {
    const m = c.membership;
    if (m && (m.status === "approved" || m.status === "pending")) {
      return { childId: c.id, name: c.displayName, kind: m.status, gymId: m.gymId, gymName: m.gymName };
    }
    return { childId: c.id, name: c.displayName, kind: "none" as const };
  });
}

/**
 * The "Join a gym" first step is done once any gym is known for this person: their own code gym, junior staff,
 * or (parent) a child with an approved or pending place. Never asks for a code again once one of these exists.
 */
export function gymStepDone(input: { myGym?: "loading" | "error" | "none" | "member"; me?: Pick<JuniorMe, "staff" | "children" | "club"> | null; role: "parent" | "coach" | "athlete" }): boolean {
  const { me, role } = input;
  if (role === "parent") return childGymLines(me).some((c) => c.kind !== "none");
  if (input.myGym === "member" || me?.club) return true;
  return (me?.staff?.length ?? 0) > 0;
}

/**
 * The server answers a code join from a parent- or coach-only account (no athlete profile) with NO_FIGHTER and
 * reason ATHLETE_VIEW_REQUIRED. Older clients only see `code`, so either one means "switch to the Athlete view".
 */
export function needsAthleteView(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; reason?: unknown };
  return e.reason === "ATHLETE_VIEW_REQUIRED" || e.code === "ATHLETE_VIEW_REQUIRED" || e.code === "NO_FIGHTER";
}
