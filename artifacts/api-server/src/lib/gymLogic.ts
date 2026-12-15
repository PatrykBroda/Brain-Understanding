/**
 * Pure gym helpers (no DB) so they are unit-testable: join-code handling, colour validation,
 * slugs and the leaderboard ranking.
 */
import crypto from "node:crypto";

// No 0/O/1/I/L: codes are read aloud and typed on phones.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;

/** Upper-case and drop spaces/dashes/underscores, so "cgtp-7k2m 9q" matches "CGTP7K2M9Q". */
export function normalizeGymCode(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.toUpperCase().replace(/[\s\-_]/g, "");
}

/** Random join code with a short readable prefix (e.g. "CGTP" + 8 chars). */
export function generateGymCode(prefix = "", rand: (n: number) => number = (n) => crypto.randomInt(n)): string {
  const cleanPrefix = normalizeGymCode(prefix).replace(/[^A-Z0-9]/g, "").slice(0, 4);
  let body = "";
  for (let i = 0; i < CODE_LENGTH; i++) body += CODE_ALPHABET[rand(CODE_ALPHABET.length)];
  return cleanPrefix + body;
}

/** Human display: "CGTP-7K2M-9Q3X". */
export function formatGymCode(code: string): string {
  return code.replace(/(.{4})(?=.)/g, "$1-");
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
  visible: boolean;
};

export type LeaderboardRow = {
  rank: number;
  fighterId: number;
  name: string;
  missionsDone: number;
  checkinDays: number;
  score: number;
};

/** Score = missions completed + check-in days. Simple, explainable, and uses only self-reported effort. */
export function scoreOf(m: Pick<MemberActivity, "missionsDone" | "checkinDays">): number {
  return m.missionsDone + m.checkinDays;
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
      score: r.score,
    });
  });
  return out;
}
