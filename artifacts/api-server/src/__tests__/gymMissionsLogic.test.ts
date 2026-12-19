import { describe, expect, it } from "vitest";
import {
  addDays,
  coversWeek,
  currentWeekStart,
  daysBetween,
  isDoneFor,
  isIsoDate,
  occurrenceFor,
  parseMissionBody,
  parseWeekParam,
  resolveMission,
  weekStartOf,
  MISSION_TITLE_MAX,
  MISSION_DETAIL_MAX,
  MISSION_DAYS_MAX,
  MISSION_TARGETS_MAX,
  type MissionFields,
} from "../lib/gymMissionsLogic";
import { rankMembers, scoreOf } from "../lib/gymLogic";

describe("week math (Monday-start UTC)", () => {
  it("isIsoDate accepts real dates only", () => {
    expect(isIsoDate("2026-12-21")).toBe(true);
    expect(isIsoDate("2024-02-29")).toBe(true);
    for (const v of ["2026-02-30", "2025-02-29", "2026-13-01", "2026-1-01", "20261221", "", null, 5, "2026-12-21T00:00:00Z"]) {
      expect(isIsoDate(v), String(v)).toBe(false);
    }
  });

  it("weekStartOf maps every weekday to its Monday, incl. Sunday and month/year rollovers", () => {
    expect(weekStartOf("2026-12-21")).toBe("2026-12-21"); // Monday
    expect(weekStartOf("2026-12-23")).toBe("2026-12-21"); // Wednesday
    expect(weekStartOf("2026-12-27")).toBe("2026-12-21"); // Sunday belongs to the week before
    expect(weekStartOf("2026-12-28")).toBe("2026-12-28");
    expect(weekStartOf("2027-01-02")).toBe("2026-12-28"); // across new year
    expect(weekStartOf("2026-03-01")).toBe("2026-02-23"); // across month end
  });

  it("uses UTC, not local time", () => {
    // 23:30 UTC Sunday is still Sunday's week; 00:30 UTC Monday is the new week.
    expect(weekStartOf(new Date("2026-12-27T23:30:00Z"))).toBe("2026-12-21");
    expect(weekStartOf(new Date("2026-12-28T00:30:00Z"))).toBe("2026-12-28");
    expect(currentWeekStart(new Date("2026-12-19T12:00:00Z"))).toBe("2026-12-14");
  });

  it("addDays / daysBetween", () => {
    expect(addDays("2026-12-28", 6)).toBe("2027-01-03");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(daysBetween("2026-12-21", "2026-12-28")).toBe(7);
    expect(daysBetween("2026-12-28", "2026-12-21")).toBe(-7);
  });

  it("parseWeekParam normalises to Monday, falls back to the current week", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    expect(parseWeekParam("2026-12-24", now)).toBe("2026-12-21");
    expect(parseWeekParam("nope", now)).toBe("2026-12-14");
    expect(parseWeekParam(undefined, now)).toBe("2026-12-14");
    expect(parseWeekParam(["2026-12-24"], now)).toBe("2026-12-14");
  });
});

describe("recurrence + range coverage", () => {
  const oneOff = { startDate: "2026-12-14", endDate: "2026-12-20", recurringWeekly: false };
  const recurring = { startDate: "2026-12-14", endDate: null, recurringWeekly: true };
  const bounded = { startDate: "2026-12-14", endDate: "2026-12-30", recurringWeekly: true };

  it("one-off covers only its range", () => {
    expect(coversWeek(oneOff, "2026-12-07")).toBe(false);
    expect(coversWeek(oneOff, "2026-12-14")).toBe(true);
    expect(coversWeek(oneOff, "2026-12-17")).toBe(true); // any day of the week works
    expect(coversWeek(oneOff, "2026-12-21")).toBe(false);
  });

  it("open-ended recurring covers every week from its start", () => {
    expect(coversWeek(recurring, "2026-12-07")).toBe(false);
    expect(coversWeek(recurring, "2026-12-14")).toBe(true);
    expect(coversWeek(recurring, "2027-06-07")).toBe(true);
  });

  it("bounded recurring: end is inclusive and a partial final week counts", () => {
    expect(coversWeek(bounded, "2026-12-28")).toBe(true); // ends Wed 30th
    expect(coversWeek(bounded, "2027-01-04")).toBe(false);
  });

  it("occurrence keys: recurring per week, one-off a single key", () => {
    expect(occurrenceFor(recurring, "2026-12-23")).toBe("2026-12-21");
    expect(occurrenceFor({ ...oneOff, endDate: "2027-01-10" }, "2026-12-30")).toBe("2026-12-14");
  });

  it("done semantics", () => {
    expect(isDoneFor(recurring, "2026-12-21", ["2026-12-14"])).toBe(false);
    expect(isDoneFor(recurring, "2026-12-21", ["2026-12-14", "2026-12-21"])).toBe(true);
    expect(isDoneFor(oneOff, "2026-12-14", ["2026-12-14"])).toBe(true);
    expect(isDoneFor(oneOff, "2026-12-14", [])).toBe(false);
  });
});

describe("parseMissionBody", () => {
  it("create needs a title; trims, strips control chars, collapses spaces", () => {
    expect(parseMissionBody({}, "create").ok).toBe(false);
    expect(parseMissionBody({ title: "   " }, "create").ok).toBe(false);
    const r = parseMissionBody({ title: "  Hip \u0000 escapes  x3 ", detail: "line1\r\nline2\u0007" }, "create");
    expect(r.ok && r.patch).toMatchObject({ title: "Hip escapes x3", detail: "line1\nline2" });
  });

  it("caps lengths", () => {
    expect(parseMissionBody({ title: "x".repeat(MISSION_TITLE_MAX) }, "create").ok).toBe(true);
    expect(parseMissionBody({ title: "x".repeat(MISSION_TITLE_MAX + 1) }, "create").ok).toBe(false);
    expect(parseMissionBody({ title: "t", detail: "d".repeat(MISSION_DETAIL_MAX + 1) }, "create").ok).toBe(false);
    expect(parseMissionBody({ title: "t", suggestedDays: "d".repeat(MISSION_DAYS_MAX + 1) }, "create").ok).toBe(false);
    const many = Array.from({ length: MISSION_TARGETS_MAX + 1 }, (_, i) => i + 1);
    expect(parseMissionBody({ title: "t", targetFighterIds: many }, "create").ok).toBe(false);
  });

  it("rejects bad enums, types, dates and ids", () => {
    for (const body of [
      { title: "t", category: "cardio" },
      { title: "t", audience: "everyone" },
      { title: "t", recurringWeekly: "yes" },
      { title: "t", startDate: "2026-02-30" },
      { title: "t", endDate: "tomorrow" },
      { title: "t", targetFighterIds: "1,2" },
      { title: "t", targetFighterIds: [1, -2] },
      { title: "t", targetFighterIds: [1.5] },
      { title: "t", targetFighterIds: ["1"] },
      { title: 42 },
      [],
      null,
    ]) {
      expect(parseMissionBody(body, "create").ok, JSON.stringify(body)).toBe(false);
    }
  });

  it("normalises start to Monday and dedupes targets; archived only on patch", () => {
    const r = parseMissionBody({ title: "t", startDate: "2026-12-24", targetFighterIds: [3, 3, 4], category: "other" }, "create");
    expect(r.ok && r.patch).toMatchObject({ startDate: "2026-12-21", targetFighterIds: [3, 4], category: "other" });
    expect(parseMissionBody({ title: "t", archived: true }, "create").ok).toBe(false);
    const p = parseMissionBody({ archived: true }, "patch");
    expect(p.ok && p.patch).toEqual({ archived: true });
    expect(parseMissionBody({ archived: "yes" }, "patch").ok).toBe(false);
  });

  it("patch keeps absent keys absent", () => {
    const p = parseMissionBody({ detail: "new" }, "patch");
    expect(p.ok && p.patch).toEqual({ detail: "new" });
  });
});

describe("resolveMission", () => {
  const today = "2026-12-19"; // Saturday; week starts 2026-12-14
  const parse = (b: unknown) => {
    const r = parseMissionBody(b, "create");
    if (!r.ok) throw new Error(r.error);
    return r.patch;
  };

  it("one-off defaults to this week, end = start + 6", () => {
    const r = resolveMission(null, parse({ title: "t" }), today);
    expect(r.ok && r.fields).toMatchObject({ startDate: "2026-12-14", endDate: "2026-12-20", recurringWeekly: false, audience: "all", category: "train" });
  });

  it("recurring may be open-ended", () => {
    const r = resolveMission(null, parse({ title: "t", recurringWeekly: true }), today);
    expect(r.ok && r.fields.endDate).toBeNull();
  });

  it("rejects end before start, spans over a year, and starts far from today", () => {
    expect(resolveMission(null, parse({ title: "t", startDate: "2026-12-21", endDate: "2026-12-20" }), today)).toMatchObject({ ok: false, code: "INVALID_RANGE" });
    expect(resolveMission(null, parse({ title: "t", startDate: "2026-12-21", endDate: "2028-01-01", recurringWeekly: true }), today)).toMatchObject({ ok: false, code: "INVALID_RANGE" });
    expect(resolveMission(null, parse({ title: "t", startDate: "2030-01-07" }), today)).toMatchObject({ ok: false, code: "INVALID_RANGE" });
  });

  it("selected audience needs targets; all clears them", () => {
    expect(resolveMission(null, parse({ title: "t", audience: "selected" }), today)).toMatchObject({ ok: false, code: "NO_TARGETS" });
    const sel = resolveMission(null, parse({ title: "t", audience: "selected", targetFighterIds: [7] }), today);
    expect(sel.ok && sel.fields.targetFighterIds).toEqual([7]);
    const all = resolveMission(null, parse({ title: "t", audience: "all", targetFighterIds: [7] }), today);
    expect(all.ok && all.fields.targetFighterIds).toEqual([]);
  });

  it("patch: moving a one-off's start re-derives an end the client did not send", () => {
    const existing: MissionFields = {
      title: "t", detail: "", category: "train", suggestedDays: "", startDate: "2026-12-14", endDate: "2026-12-20",
      recurringWeekly: false, audience: "all", targetFighterIds: [],
    };
    const r = resolveMission(existing, { startDate: "2027-01-04" }, today);
    expect(r.ok && r.fields).toMatchObject({ startDate: "2027-01-04", endDate: "2027-01-10" });
    // switching recurring → one-off with no end gets an end
    const rec = { ...existing, recurringWeekly: true, endDate: null };
    const r2 = resolveMission(rec, { recurringWeekly: false }, today);
    expect(r2.ok && r2.fields.endDate).toBe("2026-12-20");
    // an old mission's start is not re-checked against today when it is unchanged
    const old = { ...existing, startDate: "2024-01-01", endDate: "2024-01-07" };
    expect(resolveMission(old, { title: "renamed" }, today).ok).toBe(true);
  });
});

describe("leaderboard score with gym missions", () => {
  it("score = missions + gym missions + check-in days; gymMissionsDone defaults to 0", () => {
    expect(scoreOf({ missionsDone: 2, checkinDays: 3 })).toBe(5);
    expect(scoreOf({ missionsDone: 2, checkinDays: 3, gymMissionsDone: 4 })).toBe(9);
  });
  it("rankMembers uses it and exposes gymMissionsDone", () => {
    const rows = rankMembers([
      { fighterId: 1, name: "A", missionsDone: 1, checkinDays: 0, visible: true },
      { fighterId: 2, name: "B", missionsDone: 0, checkinDays: 0, gymMissionsDone: 3, visible: true },
      { fighterId: 3, name: "C", missionsDone: 0, checkinDays: 0, gymMissionsDone: 9, visible: false },
    ]);
    expect(rows.map((r) => [r.name, r.score, r.gymMissionsDone, r.rank])).toEqual([["B", 3, 3, 1], ["A", 1, 0, 2]]);
  });
});
