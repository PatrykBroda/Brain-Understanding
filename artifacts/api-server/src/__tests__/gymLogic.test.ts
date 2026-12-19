import { describe, expect, it } from "vitest";
import {
  CODE_LENGTH,
  cleanGymName,
  formatGymCode,
  generateGymCode,
  isValidGymCode,
  isHexColor,
  normalizeGymCode,
  parseWindow,
  rankMembers,
  readableOn,
  slugify,
  type MemberActivity,
} from "../lib/gymLogic";

const m = (id: number, name: string, missionsDone: number, checkinDays: number, visible = true): MemberActivity => ({
  fighterId: id,
  name,
  missionsDone,
  checkinDays,
  visible,
});

describe("gym codes", () => {
  it("normalises spaces, dashes and junk; non-strings give empty", () => {
    expect(normalizeGymCode(" 482 917 ")).toBe("482917");
    expect(normalizeGymCode("482-917")).toBe("482917");
    expect(normalizeGymCode(undefined)).toBe("");
    expect(normalizeGymCode(482917)).toBe("");
  });
  it("accepts exactly six digits", () => {
    expect(isValidGymCode("482917")).toBe(true);
    for (const bad of ["", "48291", "4829171", "48291a", "ABCDEF", "48 291", "CGTP7K2M9Q"]) expect(isValidGymCode(bad)).toBe(false);
  });
  it("generates six digits, deterministic with injected rand, never a leading zero", () => {
    expect(generateGymCode("", () => 123456)).toBe("123456");
    expect(CODE_LENGTH).toBe(6);
    for (let i = 0; i < 500; i++) {
      const c = generateGymCode();
      expect(c).toMatch(/^[1-9]\d{5}$/);
    }
  });
  it("formats as 3+3", () => {
    expect(formatGymCode("482917")).toBe("482 917");
  });
  it("codes are spread out", () => {
    const set = new Set(Array.from({ length: 200 }, () => generateGymCode()));
    expect(set.size).toBeGreaterThan(190);
  });
});

describe("branding helpers", () => {
  it("slugifies", () => {
    expect(slugify("Carlson Gracie Thalang Phuket")).toBe("carlson-gracie-thalang-phuket");
    expect(slugify("  Café -- Dojo! ")).toBe("cafe-dojo");
    expect(slugify("!!!")).toBe("");
  });
  it("validates hex colours", () => {
    expect(isHexColor("#D93A2B")).toBe(true);
    expect(isHexColor("D93A2B")).toBe(false);
    expect(isHexColor("#FFF")).toBe(false);
    expect(isHexColor("red; background:url(x)")).toBe(false);
  });
  it("picks readable text colour", () => {
    expect(readableOn("#000000")).toBe("#FFFFFF");
    expect(readableOn("#FFFFFF")).toBe("#000000");
    expect(readableOn("#D93A2B")).toBe("#FFFFFF");
    expect(readableOn("nonsense")).toBe("#FFFFFF");
  });
});

describe("leaderboard ranking", () => {
  it("parses the window, defaulting to 7", () => {
    expect(parseWindow("30")).toBe(30);
    expect(parseWindow("7")).toBe(7);
    expect(parseWindow("999")).toBe(7);
    expect(parseWindow(undefined)).toBe(7);
  });
  it("ranks by missions + check-in days, ties share a rank", () => {
    const rows = rankMembers([m(1, "Bea", 2, 1), m(2, "Al", 3, 0), m(3, "Cy", 5, 2), m(4, "Di", 0, 0)]);
    expect(rows.map((r) => [r.name, r.rank, r.score])).toEqual([
      ["Cy", 1, 7],
      ["Al", 2, 3],
      ["Bea", 2, 3],
      ["Di", 4, 0],
    ]);
  });
  it("hides opted-out members and exposes only name + counts", () => {
    const rows = rankMembers([m(1, "Secret", 9, 9, false), m(2, "Open", 1, 0)]);
    expect(rows).toHaveLength(1);
    expect(Object.keys(rows[0]!).sort()).toEqual(["checkinDays", "fighterId", "gymMissionsDone", "missionsDone", "name", "rank", "score"]);
  });
  it("handles an empty gym", () => {
    expect(rankMembers([])).toEqual([]);
  });
});

describe("cleanGymName", () => {
  it("trims, collapses whitespace, strips control chars", () => {
    expect(cleanGymName("  Iron   Gym \n")).toEqual({ ok: true, name: "Iron Gym" });
    expect(cleanGymName("Iron\u0000Gym")).toEqual({ ok: true, name: "Iron Gym" });
  });
  it("accepts non-Latin names", () => {
    expect(cleanGymName("ยิมมวยไทย")).toEqual({ ok: true, name: "ยิมมวยไทย" });
  });
  it("rejects empty, symbol-only, too short and too long", () => {
    for (const v of ["", "   ", "!!!", "---", "a", "ab", "a!", "x".repeat(51), 5, null, undefined, {}]) {
      expect(cleanGymName(v).ok, String(v)).toBe(false);
    }
    expect(cleanGymName("x".repeat(50)).ok).toBe(true);
  });
});
