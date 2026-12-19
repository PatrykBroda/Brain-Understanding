// Gym missions: API shapes (see jobs/frame-gym-missions/work/CONTRACT.md) and the pure helpers the screens use.
// Everything here is unit-tested in __tests__/gymMissions.test.ts. No React, no network.

export type GymMissionCategory = "fix" | "train" | "technique" | "regulate" | "goal_step" | "other";
export type GymMissionAudience = "all" | "selected";

export type GymMissionSettings = { includeAiPlan: boolean; countInLeaderboard: boolean };
export const DEFAULT_MISSION_SETTINGS: GymMissionSettings = { includeAiPlan: true, countInLeaderboard: true };

/** Owner view of one mission (GET /gyms/:gymId/missions). */
export type GymMission = {
  id: number;
  title: string;
  detail: string;
  category: GymMissionCategory;
  suggestedDays: string;
  startDate: string;
  endDate: string | null;
  recurringWeekly: boolean;
  audience: GymMissionAudience;
  targetFighterIds: number[];
  archived: boolean;
  thisWeek: { done: number; eligible: number };
};
export type OwnerMissionsResponse = { missions: GymMission[]; settings: GymMissionSettings };

/** Member view (GET /gym/missions). */
export type MemberMissionItem = {
  id: number;
  source: "gym";
  title: string;
  detail: string;
  category: GymMissionCategory;
  suggestedDays: string;
  recurringWeekly: boolean;
  done: boolean;
  completedAt: string | null;
};
export type MemberMissionsResponse = {
  gymId: number | null;
  settings: GymMissionSettings;
  weekStart: string;
  items: MemberMissionItem[];
};

export type MissionProgressRow = { fighterId: number; name: string; done: number; eligible: number };
export type MissionProgressResponse = { week: string; members: MissionProgressRow[] };

// ── Old servers / no access ─────────────────────────────────────────────────────────────────────────────────

/**
 * True when the server has no gym missions for this caller: an older API without the routes (404/405), a
 * parent/coach-only account with no athlete profile (404), or not a manager (403). The screens hide the
 * section instead of showing an error.
 */
export function missionsUnavailable(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: unknown }).status;
  return status === 404 || status === 405 || status === 403 || status === 501;
}

// ── Labels ───────────────────────────────────────────────────────────────────────────────────────────────────

export const MISSION_CATEGORIES: ReadonlyArray<{ key: GymMissionCategory; label: string }> = [
  { key: "train", label: "Training" },
  { key: "technique", label: "Technique" },
  { key: "fix", label: "Weak spot" },
  { key: "regulate", label: "Recovery" },
  { key: "goal_step", label: "Goal" },
  { key: "other", label: "Other" },
];

export function categoryLabel(c: string | null | undefined): string {
  return MISSION_CATEGORIES.find((x) => x.key === c)?.label ?? "Other";
}

/** "Whole gym" / "1 member" / "3 members". */
export function audienceLabel(m: Pick<GymMission, "audience" | "targetFighterIds">): string {
  if (m.audience !== "selected") return "Whole gym";
  const n = m.targetFighterIds?.length ?? 0;
  return `${n} ${n === 1 ? "member" : "members"}`;
}

/** "4 of 8 done" for an owner card; "No one to do it yet" when nobody is eligible. */
export function completionLabel(w: { done: number; eligible: number } | null | undefined): string {
  if (!w || w.eligible <= 0) return "No one to do it yet";
  return `${Math.min(w.done, w.eligible)} of ${w.eligible} done`;
}

/** "3 of 5" for a member progress row. */
export function progressLabel(r: { done: number; eligible: number }): string {
  return `${r.done} of ${r.eligible}`;
}

/** 0..1 for a progress bar. */
export function progressRatio(done: number, total: number): number {
  if (!total || total <= 0) return 0;
  return Math.max(0, Math.min(1, done / total));
}

/** Members who did the most first, then by name. Never mutates the input. */
export function sortProgress(rows: MissionProgressRow[]): MissionProgressRow[] {
  return [...rows].sort((a, b) => progressRatio(b.done, b.eligible) - progressRatio(a.done, a.eligible) || b.done - a.done || a.name.localeCompare(b.name));
}

/** The member's own week: "2 of 3 done". */
export function weekProgress(items: Pick<MemberMissionItem, "done">[]): { done: number; total: number; label: string } {
  const done = items.filter((i) => i.done).length;
  return { done, total: items.length, label: `${done} of ${items.length} done` };
}

/** Note on the Missions screen when the gym turned the AI plan off. */
export function aiPlanOffNote(gymName: string | null | undefined): string {
  const name = gymName?.trim() || "Your gym";
  return `${name} sets your missions, so your own AI plan is switched off for now.`;
}

// ── Weeks (UTC, Monday start: the server stores the Monday of each week) ─────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseYmd(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? "");
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}
function toYmd(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** YYYY-MM-DD plus n days. */
export function addDays(ymd: string, n: number): string {
  const t = parseYmd(ymd);
  return t == null ? ymd : toYmd(t + n * 86_400_000);
}

/** The Monday (UTC) of the week containing `d`, as YYYY-MM-DD. */
export function weekStartOf(d: Date = new Date()): string {
  const day = d.getUTCDay(); // 0 Sun..6 Sat
  const back = (day + 6) % 7;
  return toYmd(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back));
}

/** Snap any date string to its week's Monday. */
export function mondayOf(ymd: string): string {
  const t = parseYmd(ymd);
  return t == null ? ymd : weekStartOf(new Date(t));
}

/** "22 Dec", or "22 Dec 2027" when not this year. */
export function shortDate(ymd: string, now: Date = new Date()): string {
  const t = parseYmd(ymd);
  if (t == null) return "";
  const d = new Date(t);
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === now.getUTCFullYear() ? base : `${base} ${d.getUTCFullYear()}`;
}

/** Chip label for a week: "This week", "Next week", "Last week", else "Week of 5 Jan". */
export function weekChipLabel(monday: string, now: Date = new Date()): string {
  const cur = weekStartOf(now);
  if (monday === cur) return "This week";
  if (monday === addDays(cur, 7)) return "Next week";
  if (monday === addDays(cur, -7)) return "Last week";
  return `Week of ${shortDate(monday, now)}`;
}

/** Week choices for the form: this week and the next `count - 1`, plus any `include` week (e.g. an old start). */
export function weekChoices(now: Date = new Date(), count = 8, include: (string | null | undefined)[] = []): string[] {
  const cur = weekStartOf(now);
  const set = new Set<string>();
  for (const w of include) if (w) set.add(mondayOf(w));
  for (let i = 0; i < count; i++) set.add(addDays(cur, i * 7));
  return [...set].sort();
}

/** When the mission runs, in plain words. */
export function scheduleLabel(m: Pick<GymMission, "startDate" | "endDate" | "recurringWeekly">, now: Date = new Date()): string {
  const cur = weekStartOf(now);
  const start = mondayOf(m.startDate);
  const end = m.endDate ?? null;
  if (m.recurringWeekly) {
    if (end && end < cur) return `Ended ${shortDate(end, now)}`;
    if (start > cur) return `Every week from ${shortDate(start, now)}`;
    if (end) return `Every week until ${shortDate(end, now)}`;
    return "Every week";
  }
  const endDay = end ?? addDays(start, 6);
  if (endDay < cur) return `Ended ${shortDate(endDay, now)}`;
  if (mondayOf(endDay) === start) return start === cur ? "This week only" : `Week of ${shortDate(start, now)}`;
  return `${shortDate(start, now)} – ${shortDate(endDay, now)}`;
}

// ── Templates ────────────────────────────────────────────────────────────────────────────────────────────────

export type MissionTemplate = { key: string; title: string; detail: string; category: GymMissionCategory; suggestedDays: string };
export const MISSION_TEMPLATES: ReadonlyArray<MissionTemplate> = [
  { key: "spar", title: "3 sparring rounds", detail: "Do 3 sparring rounds this week. Afterwards, note one thing that worked.", category: "train", suggestedDays: "Any day" },
  { key: "film", title: "Film study 20 min", detail: "Watch 20 minutes of fight footage. Pick one move to try in class.", category: "technique", suggestedDays: "Any day" },
  { key: "drill", title: "Drill 100 reps", detail: "Drill one technique 100 times. Slow and clean first, then speed up.", category: "technique", suggestedDays: "Mon, Wed, Fri" },
  { key: "stretch", title: "Stretch 10 min", detail: "Stretch for 10 minutes after training or before bed.", category: "regulate", suggestedDays: "After training" },
  { key: "classes", title: "Attend 3 classes", detail: "Come to at least 3 classes this week.", category: "train", suggestedDays: "Any 3 days" },
];

// ── Form ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type ScheduleKind = "once" | "weekly" | "dates";
export const SCHEDULE_OPTIONS: ReadonlyArray<{ key: ScheduleKind; label: string }> = [
  { key: "once", label: "This week only" },
  { key: "weekly", label: "Every week" },
  { key: "dates", label: "Pick dates" },
];

export type MissionForm = {
  title: string;
  detail: string;
  category: GymMissionCategory;
  suggestedDays: string;
  schedule: ScheduleKind;
  /** Monday of the first week (used by "weekly" and "dates"; "once" is always the current week). */
  fromWeek: string;
  /** Monday of the last week (used by "dates"). */
  untilWeek: string;
  audience: GymMissionAudience;
  targetFighterIds: number[];
};

export const LIMITS = { title: 80, detail: 500, suggestedDays: 60 } as const;

export function emptyMissionForm(now: Date = new Date()): MissionForm {
  const cur = weekStartOf(now);
  return { title: "", detail: "", category: "train", suggestedDays: "", schedule: "once", fromWeek: cur, untilWeek: cur, audience: "all", targetFighterIds: [] };
}

export function formFromTemplate(t: MissionTemplate, now: Date = new Date()): MissionForm {
  return { ...emptyMissionForm(now), title: t.title, detail: t.detail, category: t.category, suggestedDays: t.suggestedDays };
}

export function formFromMission(m: GymMission, now: Date = new Date()): MissionForm {
  const cur = weekStartOf(now);
  const start = mondayOf(m.startDate);
  const end = m.endDate ? mondayOf(m.endDate) : start;
  const schedule: ScheduleKind = m.recurringWeekly ? "weekly" : start === cur && end === cur ? "once" : "dates";
  return {
    title: m.title,
    detail: m.detail ?? "",
    category: MISSION_CATEGORIES.some((c) => c.key === m.category) ? m.category : "other",
    suggestedDays: m.suggestedDays ?? "",
    schedule,
    fromWeek: start,
    untilWeek: end < start ? start : end,
    audience: m.audience === "selected" ? "selected" : "all",
    targetFighterIds: m.audience === "selected" ? [...(m.targetFighterIds ?? [])] : [],
  };
}

export type MissionBody = {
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
export type MissionFormErrors = Partial<Record<"title" | "detail" | "suggestedDays" | "dates" | "audience", string>>;

/** Check the form and build the POST/PATCH body. Messages are written for the gym owner. */
export function validateMissionForm(
  f: MissionForm,
  now: Date = new Date(),
): { ok: true; body: MissionBody } | { ok: false; errors: MissionFormErrors } {
  const errors: MissionFormErrors = {};
  const title = f.title.trim();
  const detail = f.detail.trim();
  const days = f.suggestedDays.trim();
  if (!title) errors.title = "Give the mission a title.";
  else if (title.length > LIMITS.title) errors.title = `Keep the title to ${LIMITS.title} characters.`;
  if (detail.length > LIMITS.detail) errors.detail = `Keep the details to ${LIMITS.detail} characters.`;
  if (days.length > LIMITS.suggestedDays) errors.suggestedDays = `Keep this to ${LIMITS.suggestedDays} characters.`;
  if (f.audience === "selected" && f.targetFighterIds.length === 0) errors.audience = "Pick at least one member, or choose Whole gym.";

  const cur = weekStartOf(now);
  let startDate = cur;
  let endDate: string | null = addDays(cur, 6);
  let recurringWeekly = false;
  if (f.schedule === "weekly") {
    startDate = mondayOf(f.fromWeek || cur);
    endDate = null;
    recurringWeekly = true;
  } else if (f.schedule === "dates") {
    startDate = mondayOf(f.fromWeek || cur);
    const until = mondayOf(f.untilWeek || startDate);
    if (until < startDate) errors.dates = "The last week can't be before the first week.";
    endDate = addDays(until, 6);
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    body: {
      title,
      detail,
      category: f.category,
      suggestedDays: days,
      startDate,
      endDate,
      recurringWeekly,
      audience: f.audience,
      targetFighterIds: f.audience === "selected" ? [...new Set(f.targetFighterIds)] : [],
    },
  };
}

/** Add or remove one member from the picker selection. */
export function toggleTarget(ids: number[], id: number): number[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

// ── Optimistic tick ──────────────────────────────────────────────────────────────────────────────────────────

/** The member response with one item ticked / unticked (what the screen shows before the server answers). */
export function applyTick(
  resp: MemberMissionsResponse | null | undefined,
  id: number,
  done: boolean,
  nowIso: string = new Date().toISOString(),
): MemberMissionsResponse | null | undefined {
  if (!resp) return resp;
  return {
    ...resp,
    items: resp.items.map((i) => (i.id === id ? { ...i, done, completedAt: done ? i.completedAt ?? nowIso : null } : i)),
  };
}

/** Split owner missions into the Active / Archived lists. */
export function splitMissions(ms: GymMission[]): { active: GymMission[]; archived: GymMission[] } {
  return { active: ms.filter((m) => !m.archived), archived: ms.filter((m) => m.archived) };
}
