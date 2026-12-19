import { describe, expect, it } from "vitest";
import {
  MISSION_TEMPLATES,
  addDays,
  aiPlanOffNote,
  applyTick,
  audienceLabel,
  categoryLabel,
  completionLabel,
  emptyMissionForm,
  formFromMission,
  formFromTemplate,
  missionsUnavailable,
  mondayOf,
  progressLabel,
  progressRatio,
  scheduleLabel,
  sortProgress,
  splitMissions,
  toggleTarget,
  validateMissionForm,
  weekChipLabel,
  weekChoices,
  weekProgress,
  weekStartOf,
  type GymMission,
  type MemberMissionsResponse,
} from "../lib/gymMissions";
import { boardHasGymMissions, leaderboardExplainer, scoreBreakdown } from "../lib/gym";

// Saturday 19 Dec 2026, midday UTC -> week starts Monday 14 Dec.
const now = new Date(Date.UTC(2026, 11, 19, 12));
const mission = (p: Partial<GymMission> = {}): GymMission => ({
  id: 1,
  title: "Drill 100 reps",
  detail: "",
  category: "technique",
  suggestedDays: "",
  startDate: "2026-12-14",
  endDate: "2026-12-20",
  recurringWeekly: false,
  audience: "all",
  targetFighterIds: [],
  archived: false,
  thisWeek: { done: 4, eligible: 8 },
  ...p,
});

describe("weeks (UTC, Monday start)", () => {
  it("finds the Monday of the week", () => {
    expect(weekStartOf(now)).toBe("2026-12-14");
    expect(weekStartOf(new Date(Date.UTC(2026, 11, 14, 0)))).toBe("2026-12-14");
    expect(weekStartOf(new Date(Date.UTC(2026, 11, 20, 23, 59)))).toBe("2026-12-14");
    expect(weekStartOf(new Date(Date.UTC(2026, 11, 21, 0)))).toBe("2026-12-21");
    expect(mondayOf("2027-01-03")).toBe("2026-12-28");
  });
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-28", 7)).toBe("2027-01-04");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("labels week chips in plain words", () => {
    expect(weekChipLabel("2026-12-14", now)).toBe("This week");
    expect(weekChipLabel("2026-12-21", now)).toBe("Next week");
    expect(weekChipLabel("2026-12-07", now)).toBe("Last week");
    expect(weekChipLabel("2026-12-28", now)).toBe("Week of 28 Dec");
    expect(weekChipLabel("2027-01-04", now)).toBe("Week of 4 Jan 2027");
  });
  it("offers this week and the next ones, plus an older start when editing", () => {
    const w = weekChoices(now, 3);
    expect(w).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
    expect(weekChoices(now, 2, ["2026-11-30", null])).toEqual(["2026-11-30", "2026-12-14", "2026-12-21"]);
  });
});

describe("schedule label", () => {
  it("single weeks", () => {
    expect(scheduleLabel(mission(), now)).toBe("This week only");
    expect(scheduleLabel(mission({ startDate: "2026-12-21", endDate: "2026-12-27" }), now)).toBe("Week of 21 Dec");
    expect(scheduleLabel(mission({ endDate: null }), now)).toBe("This week only");
  });
  it("ranges and ended missions", () => {
    expect(scheduleLabel(mission({ startDate: "2026-12-14", endDate: "2027-01-10" }), now)).toBe("14 Dec – 10 Jan 2027");
    expect(scheduleLabel(mission({ startDate: "2026-11-30", endDate: "2026-12-06" }), now)).toBe("Ended 6 Dec");
  });
  it("recurring", () => {
    expect(scheduleLabel(mission({ recurringWeekly: true, endDate: null }), now)).toBe("Every week");
    expect(scheduleLabel(mission({ recurringWeekly: true, startDate: "2026-12-28", endDate: null }), now)).toBe("Every week from 28 Dec");
    expect(scheduleLabel(mission({ recurringWeekly: true, endDate: "2027-01-31" }), now)).toBe("Every week until 31 Jan 2027");
    expect(scheduleLabel(mission({ recurringWeekly: true, startDate: "2026-11-02", endDate: "2026-11-29" }), now)).toBe("Ended 29 Nov");
  });
});

describe("labels", () => {
  it("category, audience, completion", () => {
    expect(categoryLabel("technique")).toBe("Technique");
    expect(categoryLabel("weird")).toBe("Other");
    expect(audienceLabel(mission())).toBe("Whole gym");
    expect(audienceLabel(mission({ audience: "selected", targetFighterIds: [1, 2, 3] }))).toBe("3 members");
    expect(audienceLabel(mission({ audience: "selected", targetFighterIds: [9] }))).toBe("1 member");
    expect(completionLabel({ done: 4, eligible: 8 })).toBe("4 of 8 done");
    expect(completionLabel({ done: 0, eligible: 0 })).toBe("No one to do it yet");
    expect(completionLabel(undefined)).toBe("No one to do it yet");
    expect(progressLabel({ done: 3, eligible: 5 })).toBe("3 of 5");
  });
  it("progress ratio is clamped and safe for zero", () => {
    expect(progressRatio(1, 4)).toBe(0.25);
    expect(progressRatio(3, 0)).toBe(0);
    expect(progressRatio(9, 4)).toBe(1);
  });
  it("sorts member progress best first, then by name, without mutating", () => {
    const rows = [
      { fighterId: 1, name: "Zed", done: 1, eligible: 2 },
      { fighterId: 2, name: "Amy", done: 1, eligible: 2 },
      { fighterId: 3, name: "Bo", done: 2, eligible: 2 },
    ];
    expect(sortProgress(rows).map((r) => r.name)).toEqual(["Bo", "Amy", "Zed"]);
    expect(rows[0]!.name).toBe("Zed");
  });
  it("member week progress and AI-off note", () => {
    expect(weekProgress([{ done: true }, { done: false }, { done: true }]).label).toBe("2 of 3 done");
    expect(weekProgress([]).label).toBe("0 of 0 done");
    expect(aiPlanOffNote("Carlson Gracie")).toBe("Carlson Gracie sets your missions, so your own AI plan is switched off for now.");
    expect(aiPlanOffNote(null)).toMatch(/^Your gym sets/);
  });
});

describe("templates and form", () => {
  it("has the five presets, each valid as-is", () => {
    expect(MISSION_TEMPLATES.map((t) => t.title)).toEqual(["3 sparring rounds", "Film study 20 min", "Drill 100 reps", "Stretch 10 min", "Attend 3 classes"]);
    for (const t of MISSION_TEMPLATES) expect(validateMissionForm(formFromTemplate(t, now), now).ok).toBe(true);
  });
  it("this week only -> current Monday to Sunday", () => {
    const r = validateMissionForm({ ...emptyMissionForm(now), title: "  Run  " }, now);
    expect(r).toEqual({
      ok: true,
      body: {
        title: "Run",
        detail: "",
        category: "train",
        suggestedDays: "",
        startDate: "2026-12-14",
        endDate: "2026-12-20",
        recurringWeekly: false,
        audience: "all",
        targetFighterIds: [],
      },
    });
  });
  it("every week -> recurring with no end", () => {
    const r = validateMissionForm({ ...emptyMissionForm(now), title: "Stretch", schedule: "weekly", fromWeek: "2026-12-21" }, now);
    expect(r.ok && r.body).toMatchObject({ startDate: "2026-12-21", endDate: null, recurringWeekly: true });
  });
  it("pick dates -> first Monday to the last week's Sunday", () => {
    const r = validateMissionForm({ ...emptyMissionForm(now), title: "Camp", schedule: "dates", fromWeek: "2026-12-21", untilWeek: "2027-01-04" }, now);
    expect(r.ok && r.body).toMatchObject({ startDate: "2026-12-21", endDate: "2027-01-10", recurringWeekly: false });
    const bad = validateMissionForm({ ...emptyMissionForm(now), title: "Camp", schedule: "dates", fromWeek: "2027-01-04", untilWeek: "2026-12-21" }, now);
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.errors.dates).toMatch(/last week/);
  });
  it("rejects a missing title, long text and an empty member pick", () => {
    const r = validateMissionForm(
      { ...emptyMissionForm(now), title: " ", detail: "x".repeat(501), suggestedDays: "y".repeat(61), audience: "selected", targetFighterIds: [] },
      now,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(Object.keys(r.errors).sort()).toEqual(["audience", "detail", "suggestedDays", "title"]);
      expect(r.errors.title).toBe("Give the mission a title.");
    }
    const long = validateMissionForm({ ...emptyMissionForm(now), title: "t".repeat(81) }, now);
    expect(!long.ok && long.errors.title).toMatch(/80/);
    expect(validateMissionForm({ ...emptyMissionForm(now), title: "t".repeat(80) }, now).ok).toBe(true);
  });
  it("sends targets only for chosen members, de-duplicated", () => {
    const sel = validateMissionForm({ ...emptyMissionForm(now), title: "A", audience: "selected", targetFighterIds: [3, 3, 5] }, now);
    expect(sel.ok && sel.body.targetFighterIds).toEqual([3, 5]);
    const all = validateMissionForm({ ...emptyMissionForm(now), title: "A", audience: "all", targetFighterIds: [3] }, now);
    expect(all.ok && all.body.targetFighterIds).toEqual([]);
  });
  it("edit form reads the mission back", () => {
    expect(formFromMission(mission(), now).schedule).toBe("once");
    expect(formFromMission(mission({ recurringWeekly: true, endDate: null }), now).schedule).toBe("weekly");
    const f = formFromMission(mission({ startDate: "2026-12-21", endDate: "2027-01-10", audience: "selected", targetFighterIds: [7] }), now);
    expect(f).toMatchObject({ schedule: "dates", fromWeek: "2026-12-21", untilWeek: "2027-01-04", audience: "selected", targetFighterIds: [7] });
    // Round trip keeps the same dates.
    const r = validateMissionForm(f, now);
    expect(r.ok && [r.body.startDate, r.body.endDate]).toEqual(["2026-12-21", "2027-01-10"]);
  });
  it("toggles a member in the picker", () => {
    expect(toggleTarget([1, 2], 2)).toEqual([1]);
    expect(toggleTarget([1], 2)).toEqual([1, 2]);
  });
});

describe("ticks, lists, old servers", () => {
  const resp: MemberMissionsResponse = {
    gymId: 1,
    settings: { includeAiPlan: true, countInLeaderboard: true },
    weekStart: "2026-12-14",
    items: [
      { id: 1, source: "gym", title: "A", detail: "", category: "train", suggestedDays: "", recurringWeekly: false, done: false, completedAt: null },
      { id: 2, source: "gym", title: "B", detail: "", category: "train", suggestedDays: "", recurringWeekly: true, done: true, completedAt: "2026-12-15T10:00:00Z" },
    ],
  };
  it("optimistic tick changes only that item", () => {
    const t = applyTick(resp, 1, true, "2026-12-19T12:00:00Z")!;
    expect(t.items[0]).toMatchObject({ done: true, completedAt: "2026-12-19T12:00:00Z" });
    expect(t.items[1]).toBe(resp.items[1]);
    expect(applyTick(resp, 2, false)!.items[1]).toMatchObject({ done: false, completedAt: null });
    expect(resp.items[0]!.done).toBe(false);
    expect(applyTick(null, 1, true)).toBeNull();
  });
  it("splits active and archived", () => {
    const s = splitMissions([mission({ id: 1 }), mission({ id: 2, archived: true })]);
    expect(s.active.map((m) => m.id)).toEqual([1]);
    expect(s.archived.map((m) => m.id)).toEqual([2]);
  });
  it("treats 404/405/403 as 'no gym missions here', not as an error", () => {
    expect(missionsUnavailable({ status: 404 })).toBe(true);
    expect(missionsUnavailable({ status: 405 })).toBe(true);
    expect(missionsUnavailable({ status: 403, code: "NOT_GYM_MANAGER" })).toBe(true);
    expect(missionsUnavailable({ status: 500 })).toBe(false);
    expect(missionsUnavailable(new Error("network"))).toBe(false);
    expect(missionsUnavailable(null)).toBe(false);
  });
});

describe("leaderboard with gym missions", () => {
  it("old rows (no gymMissionsDone) render exactly as before", () => {
    expect(scoreBreakdown({ missionsDone: 3, checkinDays: 1 })).toBe("3 missions · 1 check-in");
    expect(boardHasGymMissions({ rows: [{ rank: 1, name: "A", missionsDone: 1, checkinDays: 0, score: 1, isMe: false }], me: null })).toBe(false);
    expect(leaderboardExplainer(7, false)).toBe("1 point per mission you tick off and per day you check in, over the last 7 days.");
  });
  it("new rows split gym and own missions", () => {
    expect(scoreBreakdown({ missionsDone: 3, checkinDays: 1, gymMissionsDone: 2 })).toBe("2 gym missions · 3 own missions · 1 check-in");
    expect(scoreBreakdown({ missionsDone: 1, checkinDays: 2, gymMissionsDone: 1 })).toBe("1 gym mission · 1 own mission · 2 check-ins");
    expect(scoreBreakdown({ missionsDone: 3, checkinDays: 1, gymMissionsDone: 0 })).toBe("3 missions · 1 check-in");
    expect(boardHasGymMissions({ rows: [{ rank: 1, name: "A", missionsDone: 1, checkinDays: 0, gymMissionsDone: 0, score: 1, isMe: false }], me: null })).toBe(true);
    expect(leaderboardExplainer(30, true)).toMatch(/your own and your gym's.*30 days/);
  });
});
