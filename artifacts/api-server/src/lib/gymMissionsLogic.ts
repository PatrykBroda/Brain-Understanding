/**
 * Pure gym-missions helpers (no DB) so they are unit-testable: UTC week math, recurrence / range coverage,
 * "done" semantics and input validation.
 *
 * Weeks are Monday-start UTC calendar days, written "YYYY-MM-DD".
 * - A mission's start_date is always the Monday of its first week.
 * - One-off (recurringWeekly=false): end_date is always set (start + 6 days if the client omits it). It is one
 *   occurrence in total: ticking it once (in any week of its range) completes it; the completion row uses
 *   occurrence_date = start_date, so the unique index allows at most one.
 * - Recurring: one occurrence per week from the start week until end_date (null = open-ended); the
 *   completion row uses occurrence_date = the Monday of the week being ticked.
 */
import { GYM_MISSION_AUDIENCES, GYM_MISSION_CATEGORIES, type GymMissionAudience, type GymMissionCategory } from "@workspace/db/schema";

export const MISSION_TITLE_MAX = 80;
export const MISSION_DETAIL_MAX = 500;
export const MISSION_DAYS_MAX = 60;
export const MISSION_TARGETS_MAX = 200;
export const ACTIVE_MISSIONS_CAP = 50;
/** Longest allowed start→end span (and how far from today a start date may be set). */
export const MISSION_MAX_SPAN_DAYS = 366;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/** True for a real calendar date "YYYY-MM-DD" (rejects 2026-02-30, 2026-13-01, ...). */
export function isIsoDate(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const m = ISO_RE.exec(v);
  if (!m) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const fromMs = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** UTC calendar day of an instant. */
export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, n: number): string {
  return fromMs(toMs(iso) + n * DAY_MS);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toMs(b) - toMs(a)) / DAY_MS);
}

/** Monday (UTC) of the week containing this day or instant. */
export function weekStartOf(day: string | Date): string {
  const iso = typeof day === "string" ? day : utcDay(day);
  const dow = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
  return addDays(iso, dow === 0 ? -6 : 1 - dow);
}

export function currentWeekStart(now: Date = new Date()): string {
  return weekStartOf(now);
}

export type MissionSchedule = { startDate: string; endDate: string | null; recurringWeekly: boolean };

/** Does the mission have an occurrence in the week starting `weekStart` (a Monday)? */
export function coversWeek(m: MissionSchedule, weekStart: string): boolean {
  const ws = weekStartOf(weekStart);
  if (weekStartOf(m.startDate) > ws) return false;
  // end is inclusive: any overlap with [ws, ws+6] counts.
  return m.endDate == null || m.endDate >= ws;
}

/** The occurrence key a tick in `weekStart` is stored under (see module doc). */
export function occurrenceFor(m: MissionSchedule, weekStart: string): string {
  return m.recurringWeekly ? weekStartOf(weekStart) : weekStartOf(m.startDate);
}

/** Is the mission done for that week, given the fighter's completion occurrence dates for it? */
export function isDoneFor(m: MissionSchedule, weekStart: string, occurrences: readonly string[]): boolean {
  if (m.recurringWeekly) return occurrences.includes(weekStartOf(weekStart));
  // One-off: any completion completes it (robust to a later start-date edit).
  return occurrences.length > 0;
}

/** Strip control chars; `multiline` keeps newlines. Collapses runs of spaces on single-line fields. */
export function cleanMissionText(raw: string, multiline: boolean): string {
  // eslint-disable-next-line no-control-regex
  const noCtl = raw.replace(/\r\n?/g, "\n").replace(multiline ? /[\u0000-\u0008\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, multiline ? "" : " ");
  return multiline ? noCtl.trim() : noCtl.replace(/\s+/g, " ").trim();
}

export type MissionFields = {
  title: string;
  detail: string;
  category: GymMissionCategory;
  suggestedDays: string;
  startDate: string;
  endDate: string | null;
  recurringWeekly: boolean;
  audience: GymMissionAudience;
  targetFighterIds: number[];
};

export type MissionPatch = Partial<MissionFields> & { archived?: boolean };
export type ParseResult = { ok: true; patch: MissionPatch } | { ok: false; error: string; code: "INVALID_MISSION" };

const bad = (error: string): ParseResult => ({ ok: false, error, code: "INVALID_MISSION" });

/** Shape-validate a create/patch body. Only keys present are returned. Unknown keys are ignored. */
export function parseMissionBody(raw: unknown, mode: "create" | "patch"): ParseResult {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return bad("Body must be an object.");
  const b = raw as Record<string, unknown>;
  const patch: MissionPatch = {};
  if (b.title !== undefined || mode === "create") {
    if (typeof b.title !== "string") return bad("title is required.");
    const t = cleanMissionText(b.title, false);
    if (!t) return bad("title is required.");
    if (t.length > MISSION_TITLE_MAX) return bad(`title must be at most ${MISSION_TITLE_MAX} characters.`);
    patch.title = t;
  }
  if (b.detail !== undefined && b.detail !== null) {
    if (typeof b.detail !== "string") return bad("detail must be text.");
    const d = cleanMissionText(b.detail, true);
    if (d.length > MISSION_DETAIL_MAX) return bad(`detail must be at most ${MISSION_DETAIL_MAX} characters.`);
    patch.detail = d;
  }
  if (b.category !== undefined) {
    if (!(GYM_MISSION_CATEGORIES as readonly unknown[]).includes(b.category)) return bad(`category must be one of ${GYM_MISSION_CATEGORIES.join(", ")}.`);
    patch.category = b.category as GymMissionCategory;
  }
  if (b.suggestedDays !== undefined && b.suggestedDays !== null) {
    if (typeof b.suggestedDays !== "string") return bad("suggestedDays must be text.");
    const s = cleanMissionText(b.suggestedDays, false);
    if (s.length > MISSION_DAYS_MAX) return bad(`suggestedDays must be at most ${MISSION_DAYS_MAX} characters.`);
    patch.suggestedDays = s;
  }
  if (b.startDate !== undefined && b.startDate !== null) {
    if (!isIsoDate(b.startDate)) return bad("startDate must be YYYY-MM-DD.");
    patch.startDate = weekStartOf(b.startDate);
  }
  if (b.endDate !== undefined) {
    if (b.endDate !== null && !isIsoDate(b.endDate)) return bad("endDate must be YYYY-MM-DD or null.");
    patch.endDate = b.endDate as string | null;
  }
  if (b.recurringWeekly !== undefined) {
    if (typeof b.recurringWeekly !== "boolean") return bad("recurringWeekly must be true or false.");
    patch.recurringWeekly = b.recurringWeekly;
  }
  if (b.audience !== undefined) {
    if (!(GYM_MISSION_AUDIENCES as readonly unknown[]).includes(b.audience)) return bad("audience must be 'all' or 'selected'.");
    patch.audience = b.audience as GymMissionAudience;
  }
  if (b.targetFighterIds !== undefined && b.targetFighterIds !== null) {
    if (!Array.isArray(b.targetFighterIds)) return bad("targetFighterIds must be a list of member ids.");
    if (b.targetFighterIds.length > MISSION_TARGETS_MAX) return bad(`At most ${MISSION_TARGETS_MAX} members can be selected.`);
    const ids: number[] = [];
    for (const v of b.targetFighterIds) {
      if (typeof v !== "number" || !Number.isInteger(v) || v <= 0 || v > 2147483647) return bad("targetFighterIds must be member ids.");
      if (!ids.includes(v)) ids.push(v);
    }
    patch.targetFighterIds = ids;
  }
  if (b.archived !== undefined) {
    if (mode === "create") return bad("archived cannot be set on create.");
    if (typeof b.archived !== "boolean") return bad("archived must be true or false.");
    patch.archived = b.archived;
  }
  return { ok: true, patch };
}

export type ResolveResult = { ok: true; fields: MissionFields } | { ok: false; error: string; code: "INVALID_MISSION" | "INVALID_RANGE" | "NO_TARGETS" };

/**
 * Merge a parsed patch onto the existing mission (null on create) and check the cross-field rules:
 * - start defaults to this week; on create/when changed it must be within a year of today.
 * - one-off: end defaults to start + 6 (also re-derived when the start moves past an end the client didn't send).
 * - end >= start, span <= MISSION_MAX_SPAN_DAYS. Recurring may be open-ended (end null).
 * - audience 'selected' needs at least one target; 'all' clears targets.
 */
export function resolveMission(existing: MissionFields | null, patch: MissionPatch, today: string): ResolveResult {
  const base: MissionFields = existing ?? {
    title: "",
    detail: "",
    category: "train",
    suggestedDays: "",
    startDate: weekStartOf(today),
    endDate: null,
    recurringWeekly: false,
    audience: "all",
    targetFighterIds: [],
  };
  const f: MissionFields = { ...base, ...stripUndefined(patch) };
  delete (f as MissionPatch).archived;
  const startChanged = patch.startDate !== undefined && patch.startDate !== base.startDate;
  if ((existing == null || startChanged) && Math.abs(daysBetween(today, f.startDate)) > MISSION_MAX_SPAN_DAYS) {
    return { ok: false, error: "startDate must be within a year of today.", code: "INVALID_RANGE" };
  }
  const endGiven = patch.endDate !== undefined;
  if (!f.recurringWeekly) {
    if (f.endDate == null || (!endGiven && f.endDate < f.startDate)) f.endDate = addDays(f.startDate, 6);
  }
  if (f.endDate != null) {
    if (f.endDate < f.startDate) return { ok: false, error: "endDate must be on or after startDate.", code: "INVALID_RANGE" };
    if (daysBetween(f.startDate, f.endDate) > MISSION_MAX_SPAN_DAYS) return { ok: false, error: "A mission can run for at most a year.", code: "INVALID_RANGE" };
  }
  if (f.audience === "all") f.targetFighterIds = [];
  else if (f.targetFighterIds.length === 0) return { ok: false, error: "Pick at least one member for a selected-members mission.", code: "NO_TARGETS" };
  return { ok: true, fields: f };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** Normalise a ?week= query: any valid day → its Monday; anything else → the current week. */
export function parseWeekParam(raw: unknown, now: Date = new Date()): string {
  return isIsoDate(raw) ? weekStartOf(raw) : currentWeekStart(now);
}
