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
  ) {
    super(message);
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
    );
  }
  return body as T;
}

export const gymApi = {
  get: () => gymFetch<{ gym: Gym | null }>("api/gym"),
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
};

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
