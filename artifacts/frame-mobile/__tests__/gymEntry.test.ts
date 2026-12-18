import { describe, expect, it } from "vitest";
import {
  childGymLines,
  gymInitials,
  gymMetaLine,
  gymRoleLabel,
  gymStepDone,
  mergeGymHits,
  needsAthleteView,
  normGymName,
  type JuniorMe,
} from "../lib/junior";

const club = (id: number, name: string, city = "") => ({ id, name, city });
const jgym = (id: string, name: string, city: string | null = null) => ({ id, name, city });

describe("mergeGymHits: one row per real gym in /join-gym search", () => {
  it("merges a code gym and a junior gym with the same name into one row with both actions", () => {
    const rows = mergeGymHits(
      [club(1, "Carlson Gracie Thalang Phuket", "Thalang, Phuket")],
      [jgym("u1", "Carlson Gracie  Thalang-Phuket", "Thalang, Phuket")],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Carlson Gracie Thalang Phuket", club: { id: 1 }, junior: { id: "u1" } });
  });
  it("keeps different gyms apart and keeps junior-only gyms after the clubs", () => {
    const rows = mergeGymHits([club(1, "Tiger Muay Thai")], [jgym("u1", "Phuket Top Team"), jgym("u2", "Tiger Muay Thai")]);
    expect(rows.map((r) => r.key)).toEqual(["club-1+gym-u2", "gym-u1"]);
  });
  it("same name in two different cities stays two rows (two branches)", () => {
    const rows = mergeGymHits([club(1, "Gracie Barra", "Bangkok")], [jgym("u1", "Gracie Barra", "Phuket")]);
    expect(rows).toHaveLength(2);
  });
  it("a missing city on either side still merges", () => {
    expect(mergeGymHits([club(1, "Gracie Barra", "")], [jgym("u1", "Gracie Barra", "Phuket")])).toHaveLength(1);
    expect(mergeGymHits([club(1, "Gracie Barra", "Phuket")], [jgym("u1", "Gracie Barra", null)])[0]!.city).toBe("Phuket");
  });
  it("each junior gym merges at most once", () => {
    const rows = mergeGymHits([club(1, "Alpha"), club(2, "Alpha")], [jgym("u1", "Alpha")]);
    expect(rows.map((r) => r.key)).toEqual(["club-1+gym-u1", "club-2"]);
  });
  it("handles empty/missing lists", () => {
    expect(mergeGymHits(undefined, null)).toEqual([]);
    expect(mergeGymHits([], [jgym("u1", "A")])).toHaveLength(1);
  });
  it("normGymName folds case, accents and punctuation", () => {
    expect(normGymName("  Évolve MMA & Fitness! ")).toBe("evolve mma and fitness");
    expect(normGymName(null)).toBe("");
  });
});

describe("gym card copy", () => {
  it("role and meta line", () => {
    expect(gymRoleLabel("owner")).toBe("Owner");
    expect(gymRoleLabel("member")).toBe("Member");
    expect(gymRoleLabel("coach")).toBe("Coach");
    expect(gymMetaLine(7, "Owner")).toBe("7 members · Owner");
    expect(gymMetaLine(1, "Member")).toBe("1 member · Member");
    expect(gymMetaLine(undefined, "Member")).toBe("Member");
  });
  it("initials", () => {
    expect(gymInitials("Carlson Gracie Thalang Phuket")).toBe("CG");
    expect(gymInitials("AKA")).toBe("A");
    expect(gymInitials(" - ")).toBe("G");
  });
});

const me = (over: Partial<JuniorMe> = {}): JuniorMe => ({ roles: ["parent"], activeRole: "parent", staff: [], children: [], parentEntitlement: false, ...over });
const kid = (id: string, membership: JuniorMe["children"][number]["membership"]) => ({ id, displayName: id.toUpperCase(), birthYearMonth: "2017-01", membership });

describe("childGymLines / gymStepDone", () => {
  it("lists where each child trains; rejected reads as no gym", () => {
    const lines = childGymLines(
      me({
        children: [
          kid("a", { status: "approved", gymId: "g1", gymName: "CG" }),
          kid("b", { status: "pending", gymId: "g1", gymName: "CG" }),
          kid("c", { status: "rejected", gymId: "g1", gymName: "CG" }),
          kid("d", null),
        ],
      }),
    );
    expect(lines.map((l) => l.kind)).toEqual(["approved", "pending", "none", "none"]);
    expect(lines[0]).toMatchObject({ gymName: "CG", name: "A" });
  });
  it("parent step is done once any child has a place (approved or waiting)", () => {
    expect(gymStepDone({ role: "parent", me: me({ children: [kid("a", null)] }) })).toBe(false);
    expect(gymStepDone({ role: "parent", me: me({ children: [kid("a", { status: "pending", gymId: "g", gymName: "X" })] }) })).toBe(true);
  });
  it("coach/athlete step is done with a club, a code gym or a staff row: never asks for the code again", () => {
    expect(gymStepDone({ role: "coach", me: me() })).toBe(false);
    expect(gymStepDone({ role: "coach", me: me({ club: { id: 1, name: "CG", role: "member" } }) })).toBe(true);
    expect(gymStepDone({ role: "coach", myGym: "member", me: me() })).toBe(true);
    expect(gymStepDone({ role: "coach", me: me({ staff: [{ gymId: "g", role: "coach", gymName: "X" }] }) })).toBe(true);
    expect(gymStepDone({ role: "athlete", myGym: "loading" })).toBe(false);
  });
});

describe("needsAthleteView", () => {
  it("recognises the server's parent/coach-only join refusal", () => {
    expect(needsAthleteView({ code: "NO_FIGHTER" })).toBe(true);
    expect(needsAthleteView({ code: "X", reason: "ATHLETE_VIEW_REQUIRED" })).toBe(true);
    expect(needsAthleteView({ code: "INVALID_CODE" })).toBe(false);
    expect(needsAthleteView(null)).toBe(false);
    expect(needsAthleteView("NO_FIGHTER")).toBe(false);
  });
});
