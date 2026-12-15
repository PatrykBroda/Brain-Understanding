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
  /** Present for the gym owner / site admin only. */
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
  leave: () => gymFetch<{ gym: null }>("api/gym/leave", { method: "POST" }),
  setVisible: (leaderboardVisible: boolean) =>
    gymFetch<{ leaderboardVisible: boolean }>("api/gym/membership", {
      method: "PATCH",
      body: JSON.stringify({ leaderboardVisible }),
    }),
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
