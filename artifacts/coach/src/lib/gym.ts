import { authHeaders } from "./api";

const base = import.meta.env.BASE_URL;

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

export type GymRole = "owner" | "member";
/** GET /gym `membership`: the viewer's own relationship to the gym (server truth, never local state). */
export type GymMembership = { role: GymRole; joinedAt: string | null; leaderboardVisible: boolean };
/** `membership` is missing on API builds older than phase 1. */
export type MyGymResponse = { gym: Gym | null; membership?: GymMembership | null };

/** One row of GET /gyms/:id/members (managers only). `role`/`leaderboardVisible` are newer, so optional. */
export type GymMember = {
  fighterId: number;
  name: string;
  joinedAt: string | null;
  isOwner: boolean;
  role?: GymRole;
  leaderboardVisible?: boolean;
};

/** 409 ALREADY_OWNER on POST /gyms carries the gym the requester already owns (newer API builds). */
export type OwnedGymRef = { id: number; name: string; code: string; codeDisplay: string };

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

export type ChatMessage = {
  id: number;
  text: string;
  createdAt: string;
  author: { name: string; isMe: boolean };
};
export type ChatPage = { messages: ChatMessage[]; hasMore: boolean; canModerate: boolean };

export class GymError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    /** The full error body, for additive fields like `reason` and `ownedGym`. */
    public body?: Record<string, unknown> | null,
  ) {
    super(message);
  }
  get reason(): string | undefined {
    return typeof this.body?.reason === "string" ? this.body.reason : undefined;
  }
  get ownedGym(): OwnedGymRef | null {
    const g = this.body?.ownedGym as OwnedGymRef | undefined;
    return g && typeof g.id === "number" && typeof g.code === "string" ? g : null;
  }
}

async function gymFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...authHeaders(), ...(init?.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new GymError(
      (body && typeof body.error === "string" && body.error) || "Something went wrong. Try again.",
      res.status,
      body?.code,
      body && typeof body === "object" ? body : null,
    );
  }
  return body as T;
}

export const gymApi = {
  get: () => gymFetch<MyGymResponse>("api/gym"),
  join: (code: string) =>
    gymFetch<{ gym: Gym; switched: boolean }>("api/gym/join", { method: "POST", body: JSON.stringify({ code }) }),
  create: (input: { name: string; tagline?: string; primaryColor?: string; accentColor?: string }) =>
    gymFetch<{ gym: Gym; codeDisplay: string }>("api/gyms", { method: "POST", body: JSON.stringify(input) }),
  leave: () => gymFetch<{ gym: null }>("api/gym/leave", { method: "POST" }),
  setVisible: (leaderboardVisible: boolean) =>
    gymFetch<{ leaderboardVisible: boolean }>("api/gym/membership", {
      method: "PATCH",
      body: JSON.stringify({ leaderboardVisible }),
    }),
  chat: (after?: number) => gymFetch<ChatPage>(`api/gym/chat${after ? `?after=${after}` : ""}`),
  chatOlder: (before: number) => gymFetch<ChatPage>(`api/gym/chat?before=${before}`),
  chatSend: (text: string) =>
    gymFetch<{ message: ChatMessage }>("api/gym/chat", { method: "POST", body: JSON.stringify({ text }) }),
  chatDelete: (id: number) => gymFetch<{ ok: true }>(`api/gym/chat/${id}`, { method: "DELETE" }),
  leaderboard: (windowDays: 7 | 30) => gymFetch<Leaderboard>(`api/gym/leaderboard?window=${windowDays}`),
  // Managers (owner / site admin) only: the server answers 404 to anyone else.
  members: (gymId: number) => gymFetch<{ members: GymMember[] }>(`api/gyms/${gymId}/members`),
  removeMember: (gymId: number, fighterId: number) =>
    gymFetch<{ ok: true }>(`api/gyms/${gymId}/members/${fighterId}`, { method: "DELETE" }),
  rotateCode: (gymId: number) =>
    gymFetch<{ gym: Gym; codeDisplay: string }>(`api/gyms/${gymId}/rotate-code`, { method: "POST" }),
  update: (gymId: number, patch: { tagline?: string; location?: string; primaryColor?: string; accentColor?: string }) =>
    gymFetch<{ gym: Gym }>(`api/gyms/${gymId}`, { method: "PATCH", body: JSON.stringify(patch) }),
};

// ── Pure view helpers ───────────────────────────────────────────────────────

export type MyGymState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "none" }
  | { status: "member"; gym: Gym; role: GymRole; membership: GymMembership | null };

/**
 * "Am I in a gym?" from server data only. Pending (incl. a disabled query) is loading, never "none", so the
 * join form can't flash for someone who is in a gym. A failed refetch keeps the last good data.
 */
export function myGymState(q: { isPending: boolean; isError: boolean; error?: unknown; data?: MyGymResponse }): MyGymState {
  if (q.data) {
    const { gym, membership } = q.data;
    if (!gym) return { status: "none" };
    // Old API builds have no `membership`: fall back to canManage (owner or site admin).
    const role: GymRole = membership?.role ?? (gym.canManage ? "owner" : "member");
    return { status: "member", gym, role, membership: membership ?? null };
  }
  if (q.isError) return { status: "error", message: q.error instanceof Error ? q.error.message : "Couldn't load your gym." };
  return { status: "loading" };
}

/** "1 mission", "2 missions". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "Today" / "Yesterday" / "Mon 14 Dec" (adds the year when it isn't this year). */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const diff = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(d.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {}),
  });
}

/** Local calendar-day key, for day separators in chat. */
export const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** "Joined 3 Dec 2026", or "" when unknown. */
export function joinedLabel(iso: string | null): string {
  if (!iso) return "";
  return `Joined ${new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
}

/** "#D93A2B" + 0.15 -> "rgba(217,58,43,0.15)"; falls back to the app gold for bad input. */
export function tint(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return `hsla(39,49%,36%,${alpha})`;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

/** Auth-gated logo URL (render with <AuthedImage>); `version` busts the cache on re-upload. */
export const gymLogoUrl = (g: Pick<GymBrand, "id" | "logoVersion">) =>
  `${base}api/gyms/${g.id}/logo?v=${g.logoVersion ?? 0}`;

/** "Carlson Gracie Thalang Phuket" -> "CARLSON GRACIE" / "THALANG PHUKET" for the text wordmark. */
export function wordmarkLines(name: string): [string, string] {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return [words[0] ?? "", ""];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(" ").toUpperCase(), words.slice(mid).join(" ").toUpperCase()];
}

/** Keep digits only and cap at 6: "482 917" -> "482917". */
export const cleanCodeInput = (v: string) => v.replace(/\D/g, "").slice(0, 6);
/** "482917" -> "482 917". */
export const formatCode = (c: string) => (c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c);

/** Colour presets for "Create a gym": [label, primary, accent]. */
export const GYM_COLOR_PRESETS: ReadonlyArray<{ label: string; primary: string; accent: string }> = [
  { label: "Red", primary: "#D93A2B", accent: "#FFFFFF" },
  { label: "Blue", primary: "#1F4FD8", accent: "#FFFFFF" },
  { label: "Green", primary: "#1E8E4E", accent: "#FFFFFF" },
  { label: "Gold", primary: "#E0A800", accent: "#111111" },
  { label: "Purple", primary: "#6B3FD1", accent: "#FFFFFF" },
  { label: "Black", primary: "#1A1A1A", accent: "#FFFFFF" },
];
