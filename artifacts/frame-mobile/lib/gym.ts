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
  score: number;
  isMe: boolean;
};

export type Leaderboard = {
  gym: GymBrand;
  windowDays: 7 | 30;
  metric: string;
  rows: LeaderboardRow[];
  me: { hidden: boolean; rank: number | null; missionsDone: number; checkinDays: number; score: number } | null;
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
  if (club) return { status: "member", id: club.id, name: club.name, role: club.role, gym: null };
  if (q.data && q.data.gym === null) return { status: "none" };
  if (q.isError) return { status: "error" };
  return { status: "loading" };
}

/** Where a "Gym" entry point should go: the gym page when in one, the join screen only on a real "none". */
export function gymRouteFor(s: MyGymState): "/gym" | "/join-gym" | null {
  if (s.status === "member") return "/gym";
  if (s.status === "none") return "/join-gym";
  return null;
}
