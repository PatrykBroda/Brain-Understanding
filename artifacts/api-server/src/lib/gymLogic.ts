/**
 * Pure gym helpers (no DB) so they are unit-testable: join-code handling, colour validation,
 * slugs and the leaderboard ranking.
 */
import crypto from "node:crypto";

export const CODE_LENGTH = 6;
const CODE_RE = /^\d{6}$/;

/** Keep digits only, so "482 917" / "482-917" match "482917". Returns "" for non-strings. */
export function normalizeGymCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\s\-_]/g, "");
}

/** True for exactly six digits (after normalising). */
export function isValidGymCode(code: string): boolean {
  return CODE_RE.test(code);
}

/** Random 6-digit join code (100000-999999: no leading zero, so it never loses digits when typed as a number). */
export function generateGymCode(_prefix = "", rand: (min: number, max: number) => number = (lo, hi) => crypto.randomInt(lo, hi)): string {
  return String(rand(100000, 1000000));
}

/** Human display: "482 917". */
export function formatGymCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
}

export function slugify(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export const GYM_NAME_MIN = 3;
export const GYM_NAME_MAX = 50;

/**
 * Name rules for a user-created gym: trimmed, inner whitespace collapsed, 3-50 chars, no control chars,
 * and at least two letters/digits (any script) so "!!!" / "---" / "  " are rejected.
 */
export function cleanGymName(raw: unknown): { ok: true; name: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "Gym name is required." };
  // eslint-disable-next-line no-control-regex
  const name = raw.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!name) return { ok: false, error: "Gym name is required." };
  if (name.length < GYM_NAME_MIN) return { ok: false, error: `Gym name must be at least ${GYM_NAME_MIN} characters.` };
  if (name.length > GYM_NAME_MAX) return { ok: false, error: `Gym name must be at most ${GYM_NAME_MAX} characters.` };
  if ((name.match(/[\p{L}\p{N}]/gu) ?? []).length < 2) return { ok: false, error: "Gym name must contain letters or numbers." };
  return { ok: true, name };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && HEX.test(v);
}

/** Readable text colour (black/white) for a background, WCAG relative-luminance based. */
export function readableOn(bg: string): "#000000" | "#FFFFFF" {
  if (!isHexColor(bg)) return "#FFFFFF";
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(bg.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const L = 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
  return L > 0.4 ? "#000000" : "#FFFFFF";
}

// ── Leaderboard ──────────────────────────────────────────────────────────────

export const LEADERBOARD_WINDOWS = [7, 30] as const;
export type LeaderboardWindow = (typeof LEADERBOARD_WINDOWS)[number];

export function parseWindow(raw: unknown): LeaderboardWindow {
  const n = Number(raw);
  return (LEADERBOARD_WINDOWS as readonly number[]).includes(n) ? (n as LeaderboardWindow) : 7;
}

export type MemberActivity = {
  fighterId: number;
  name: string;
  /** Weekly-mission items ticked off inside the window. */
  missionsDone: number;
  /** Distinct days with a daily check-in inside the window (the count only, never the values). */
  checkinDays: number;
  /** Gym (owner-set) missions ticked off inside the window. Optional so older callers default to 0. */
  gymMissionsDone?: number;
  visible: boolean;
};

export type LeaderboardRow = {
  rank: number;
  fighterId: number;
  name: string;
  missionsDone: number;
  checkinDays: number;
  gymMissionsDone: number;
  score: number;
};

/**
 * Score = AI-plan missions completed + gym missions completed + check-in days. Simple, explainable, and uses only
 * self-reported effort. `gymMissionsDone` defaults to 0.
 */
export function scoreOf(m: Pick<MemberActivity, "missionsDone" | "checkinDays" | "gymMissionsDone">): number {
  return m.missionsDone + (m.gymMissionsDone ?? 0) + m.checkinDays;
}

/**
 * Rank visible members by score desc, then name asc. Ties share a rank (1,2,2,4). Members with a zero
 * score are listed (after everyone with activity) so a new member can find themselves, but they all
 * share the last rank rather than being ordered against each other.
 */
export function rankMembers(members: MemberActivity[]): LeaderboardRow[] {
  const rows = members
    .filter((m) => m.visible)
    .map((m) => ({ ...m, score: scoreOf(m) }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.fighterId - b.fighterId);
  const out: LeaderboardRow[] = [];
  rows.forEach((r, i) => {
    const prev = out[i - 1];
    const rank = prev && prev.score === r.score ? prev.rank : i + 1;
    out.push({
      rank,
      fighterId: r.fighterId,
      name: r.name,
      missionsDone: r.missionsDone,
      checkinDays: r.checkinDays,
      gymMissionsDone: r.gymMissionsDone ?? 0,
      score: r.score,
    });
  });
  return out;
}
