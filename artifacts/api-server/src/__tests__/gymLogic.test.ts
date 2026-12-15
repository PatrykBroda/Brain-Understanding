import { describe, expect, it } from "vitest";
import {
  CODE_LENGTH,
  formatGymCode,
  generateGymCode,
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
  it("normalises case, spaces, dashes and junk", () => {
    expect(normalizeGymCode(" cgtp-7k2m 9q ")).toBe("CGTP7K2M9Q");
    expect(normalizeGymCode(undefined)).toBe("");
    expect(normalizeGymCode(42)).toBe("");
  });
  it("generates prefix + readable alphabet, deterministic with injected rand", () => {
    const code = generateGymCode("cg-tp!", () => 0);
    expect(code).toBe("CGTP" + "A".repeat(CODE_LENGTH));
    const real = generateGymCode("abcd");
    expect(real).toMatch(/^ABCD[A-HJKMNP-Z2-9]{8}$/);
    expect(real.slice(4)).not.toMatch(/[01OIL]/);
  });
  it("formats in groups of four", () => {
    expect(formatGymCode("CGTP7K2M9QRS")).toBe("CGTP-7K2M-9QRS");
  });
  it("two generated codes differ", () => {
    expect(generateGymCode("x")).not.toBe(generateGymCode("x"));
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
    expect(Object.keys(rows[0]!).sort()).toEqual(["checkinDays", "fighterId", "missionsDone", "name", "rank", "score"]);
  });
  it("handles an empty gym", () => {
    expect(rankMembers([])).toEqual([]);
  });
});
