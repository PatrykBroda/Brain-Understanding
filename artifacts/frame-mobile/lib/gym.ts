import { heroImageSource } from "./heroImage";

export type GymBrand = {
  id: number;
  name: string;
  tagline: string;
  primaryColor: string;
  accentColor: string;
  onPrimary: string;
  hasLogo: boolean;
  logoVersion: number | null;
};

export type Gym = GymBrand & {
  slug: string;
  location: string;
  memberCount: number;
  canManage: boolean;
  /** 6-digit join code. Not secret: any member can see and share it. */
  code?: string;
};

export type LeaderboardRow = {
  rank: number;
  name: string;
  missionsDone: number;
  checkinDays: number;
  /** Newer servers: gym missions ticked off in the window (0 when the gym doesn't count them). */
  gymMissionsDone?: number;
  score: number;
  isMe: boolean;
};

export type Leaderboard = {
  gym: GymBrand;
  windowDays: 7 | 30;
  metric: string;
  rows: LeaderboardRow[];
  me: { hidden: boolean; rank: number | null; missionsDone: number; checkinDays: number; gymMissionsDone?: number; score: number } | null;
  hiddenCount: number;
};

/** "Carlson Gracie Thalang Phuket" -> ["CARLSON GRACIE", "THALANG PHUKET"]: text wordmark until a logo is uploaded. */
export function wordmarkLines(name: string): [string, string] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [words[0]?.toUpperCase() ?? "", ""];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" ").toUpperCase(), words.slice(mid).join(" ").toUpperCase()];
}

/** Auth-gated logo image source (same header-after-token rule as the hero photo). */
export function gymLogoSource(
  apiBase: string,
  g: Pick<GymBrand, "id" | "logoVersion" | "hasLogo">,
  token: string | null,
) {
  if (!g.hasLogo) return null;
  return heroImageSource(`${apiBase}/gyms/${g.id}/logo?v=${g.logoVersion ?? 0}`, token);
}

/** Valid "#RRGGBB" or the fallback: never feed a server string straight into a style prop. */
export function safeColor(c: string | undefined | null, fallback: string): string {
  return typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c) ? c : fallback;
}

export type ChatMessage = {
  id: number;
  text: string;
  createdAt: string;
  author: { name: string; isMe: boolean };
};
export type ChatPage = { messages: ChatMessage[]; hasMore: boolean; canModerate: boolean };

/** Keep digits only and cap at 6: "482 917" -> "482917". */
export const cleanCodeInput = (v: string) => v.replace(/\D/g, "").slice(0, 6);
/** "482917" -> "482 917". */
export const formatCode = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c);

/** Colour presets for "Create a gym". */
export const GYM_COLOR_PRESETS: ReadonlyArray<{ label: string; primary: string; accent: string }> = [
  { label: "Red", primary: "#D93A2B", accent: "#FFFFFF" },
  { label: "Blue", primary: "#1F4FD8", accent: "#FFFFFF" },
  { label: "Green", primary: "#1E8E4E", accent: "#FFFFFF" },
  { label: "Gold", primary: "#E0A800", accent: "#111111" },
  { label: "Purple", primary: "#6B3FD1", accent: "#FFFFFF" },
  { label: "Black", primary: "#1A1A1A", accent: "#FFFFFF" },
];

/** A code-based gym in search results. Name and city only: the join code is never listed. */
export type GymClubHit = { id: number; name: string; city: string };

// ── "Am I in a gym?" ─────────────────────────────────────────────────────────
// The ONLY sources are server answers: GET /gym (`gym` + additive `membership`) and GET /junior/me (additive
// `club`). Loading, a disabled query (auth still settling) or a failed request must never read as "no gym":
// that is what kept sending people back to the code entry.

export type GymRole = "owner" | "member";
export type GymMembership = { role: GymRole; joinedAt: string | null; leaderboardVisible: boolean };
export type MyGymResponse = { gym: Gym | null; membership?: GymMembership | null };
/** GET /junior/me `club`: the code-based gym this account is in (no code, no branding). */
export type ClubRef = { id: number; name: string; role: GymRole; joinedAt?: string | null };

export type MyGymState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "none" }
  | { status: "member"; id: number; name: string; role: GymRole; gym: Gym | null };

export function myGymState(
  q: { data?: MyGymResponse | undefined; isError: boolean; isPending: boolean },
  club?: ClubRef | null,
): MyGymState {
  const g = q.data?.gym;
  if (g) {
    // Older servers send no `membership`: canManage (owner or site admin) is the best available hint.
    const role: GymRole = q.data?.membership?.role ?? (g.canManage ? "owner" : "member");
    return { status: "member", id: g.id, name: g.name, role, gym: g };
  }
  // An explicit answer from GET /gym wins over a possibly stale /junior/me club (e.g. right after Leave).
  if (q.data && q.data.gym === null) return { status: "none" };
  if (club) return { status: "member", id: club.id, name: club.name, role: club.role, gym: null };
  if (q.isError) return { status: "error" };
  return { status: "loading" };
}

/** Where a "Gym" entry point should go: the gym page when in one, the join screen only on a real "none". */
export function gymRouteFor(s: MyGymState): "/gym" | "/join-gym" | null {
  if (s.status === "member") return "/gym";
  if (s.status === "none") return "/join-gym";
  return null;
}

// ── Gym hub presentation helpers (pure, unit-tested in __tests__/gymHub.test.ts) ──────────────────────────────

/** "1 mission", "2 missions". `many` defaults to one + "s". */
export function plural(n: number, one: string, many: string = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * "3 missions · 1 check-in" for a leaderboard row. Newer servers also send gymMissionsDone: then
 * "2 gym missions · 3 own missions · 1 check-in" (gym part left out when 0). The score itself is the server's.
 */
export function scoreBreakdown(r: { missionsDone: number; checkinDays: number; gymMissionsDone?: number | null }): string {
  if (typeof r.gymMissionsDone !== "number") return `${plural(r.missionsDone, "mission")} · ${plural(r.checkinDays, "check-in")}`;
  const parts: string[] = [];
  if (r.gymMissionsDone > 0) parts.push(plural(r.gymMissionsDone, "gym mission"));
  parts.push(plural(r.missionsDone, r.gymMissionsDone > 0 ? "own mission" : "mission"));
  parts.push(plural(r.checkinDays, "check-in"));
  return parts.join(" · ");
}

/** The line under the 7/30 day switch. Mentions gym missions once the server reports them. */
export function leaderboardExplainer(windowDays: number, withGymMissions: boolean): string {
  return withGymMissions
    ? `1 point per mission you tick off (your own and your gym's) and per day you check in, over the last ${windowDays} days.`
    : `1 point per mission you tick off and per day you check in, over the last ${windowDays} days.`;
}

/** True when this leaderboard comes from a server that counts gym missions (any row carries gymMissionsDone). */
export function boardHasGymMissions(b: Pick<Leaderboard, "rows" | "me"> | null | undefined): boolean {
  if (!b) return false;
  return typeof b.me?.gymMissionsDone === "number" || b.rows.some((r) => typeof r.gymMissionsDone === "number");
}

/** Code field while typing: "4829" -> "482 9", "482917" -> "482 917". Input must already be digits only. */
export function formatCodeTyping(digits: string): string {
  const d = cleanCodeInput(digits);
  return d.length > 3 ? `${d.slice(0, 3)} ${d.slice(3)}` : d;
}

/** The text sent through the share sheet. */
export function gymShareText(gymName: string, code: string): string {
  return `Join ${gymName.trim()} on FRAME with code ${formatCode(cleanCodeInput(code))}`;
}

/** Pill on the gym header. Owner from the server's membership; canManage without ownership = staff/admin ("Coach"). */
export type GymRoleLabel = "Owner" | "Coach" | "Member";
export function gymRoleLabel(role: GymRole | null | undefined, canManage: boolean | undefined): GymRoleLabel {
  if (role === "owner") return "Owner";
  if (canManage) return "Coach";
  return "Member";
}

export type GymTab = "overview" | "chat" | "board" | "missions" | "members";
/**
 * Hub tabs. "Missions" and "Members" only for people who can manage the gym (the server refuses everyone else).
 * `missions` = false hides the Missions tab (an older server without gym missions).
 */
export function gymTabs(canManage: boolean, missions: boolean = canManage): { key: GymTab; label: string }[] {
  const t: { key: GymTab; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "chat", label: "Chat" },
    { key: "board", label: "Leaderboard" },
  ];
  if (canManage && missions) t.push({ key: "missions", label: "Missions" });
  if (canManage) t.push({ key: "members", label: "Members" });
  // Five tabs only fit a phone row with the short name.
  if (t.length > 4) t[2] = { key: "board", label: "Board" };
  return t;
}

/** Top-3 badge tone. */
export function podiumTone(rank: number): "gold" | "silver" | "bronze" | null {
  return rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : null;
}

/** Brand colour as a thin accent on the dark UI. Near-black brand colours (the "Black" preset) would vanish: use silver. */
export function brandAccent(primary: string | null | undefined, fallback = "#C9CDD2"): string {
  const c = safeColor(primary, "");
  if (!c) return fallback;
  const n = parseInt(c.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.18 ? fallback : c;
}

/** "Carlson Gracie Thalang" -> "CG" (monogram when no logo is uploaded). */
export function gymInitials(name: string): string {
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? "")).toUpperCase() || "G";
}

/**
 * Parent/coach-only accounts get 404 NO_FIGHTER with reason ATHLETE_VIEW_REQUIRED. ApiError keeps `code` and the
 * message but not `reason`, so the message is the fallback signal.
 */
export function needsAthleteView(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; reason?: unknown; message?: unknown };
  if (e.reason === "ATHLETE_VIEW_REQUIRED") return true;
  return e.code === "NO_FIGHTER" && typeof e.message === "string" && /athlete view/i.test(e.message);
}

/** The author or a moderator (owner / site admin) may delete a message. */
export function canDeleteMessage(m: Pick<ChatMessage, "author">, canModerate: boolean): boolean {
  return canModerate || m.author.isMe;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Chat day separator in the device's local time: "Today", "Yesterday", "Mon 14 Dec" (year added when not this year). */
export function chatDayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (dayKey(d) === dayKey(now)) return "Today";
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return "Yesterday";
  const base = `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** "09:51" in the device's local time (24h, zero-padded: no locale surprises). */
export function chatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export type ChatRow = { kind: "day"; key: string; label: string } | { kind: "msg"; key: string; message: ChatMessage };
/** Messages (oldest first) with a day separator before the first message of each local day. */
export function withDaySeparators(messages: ChatMessage[], now: Date = new Date()): ChatRow[] {
  const out: ChatRow[] = [];
  let last = "";
  for (const m of messages) {
    const d = new Date(m.createdAt);
    const k = Number.isNaN(d.getTime()) ? "?" : dayKey(d);
    if (k !== last) {
      out.push({ kind: "day", key: `day-${k}`, label: chatDayLabel(m.createdAt, now) });
      last = k;
    }
    out.push({ kind: "msg", key: `m-${m.id}`, message: m });
  }
  return out;
}

/** "This week" card copy from the leaderboard's `me`. */
export function weekSummary(me: Leaderboard["me"] | null | undefined): { headline: string; detail: string } {
  if (!me) return { headline: "Not on the board yet", detail: "Tick off a mission or check in to get on this week's leaderboard." };
  const breakdown = scoreBreakdown(me);
  if (me.hidden) return { headline: "You're hidden", detail: `${breakdown} this week. Turn on "Show me" in Leaderboard to appear.` };
  if (me.rank == null || me.score === 0) return { headline: "No points yet", detail: "Tick off a mission or check in to get on this week's leaderboard." };
  return { headline: `${ordinal(me.rank)} in your gym`, detail: `${plural(me.score, "point")} · ${breakdown}` };
}

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th", 23 -> "23rd". */
export function ordinal(n: number): string {
  const t = n % 100;
  if (t >= 11 && t <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

/** GET /gyms/:id/members row (managers only). */
export type GymMember = { fighterId: number; name: string; joinedAt: string | null; isOwner: boolean };

/** "Joined 3 Dec" / "Joined 3 Dec 2025" / "" for a member row. */
export function joinedLabel(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `Joined ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`}`;
}
