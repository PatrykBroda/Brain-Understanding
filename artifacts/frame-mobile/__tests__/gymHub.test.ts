import { describe, expect, it } from "vitest";
import {
  ordinal,
  brandAccent,
  canDeleteMessage,
  chatDayLabel,
  chatTime,
  formatCodeTyping,
  gymInitials,
  gymRoleLabel,
  gymShareText,
  gymTabs,
  joinedLabel,
  needsAthleteView,
  plural,
  podiumTone,
  scoreBreakdown,
  weekSummary,
  withDaySeparators,
  type ChatMessage,
} from "../lib/gym";

// Local-time constructors so the tests hold in any timezone.
const now = new Date(2026, 11, 18, 15, 0);
const at = (y: number, mo: number, d: number, h = 10, mi = 0) => new Date(y, mo, d, h, mi).toISOString();
const msg = (id: number, iso: string, isMe = false): ChatMessage => ({ id, text: `m${id}`, createdAt: iso, author: { name: "A", isMe } });

describe("plurals", () => {
  it("singular for exactly one", () => {
    expect(plural(1, "mission")).toBe("1 mission");
    expect(plural(0, "mission")).toBe("0 missions");
    expect(plural(2, "check-in")).toBe("2 check-ins");
    expect(scoreBreakdown({ missionsDone: 1, checkinDays: 1 })).toBe("1 mission · 1 check-in");
    expect(scoreBreakdown({ missionsDone: 5, checkinDays: 6 })).toBe("5 missions · 6 check-ins");
  });
});

describe("code formatting and share text", () => {
  it("formats while typing", () => {
    expect(formatCodeTyping("")).toBe("");
    expect(formatCodeTyping("482")).toBe("482");
    expect(formatCodeTyping("4829")).toBe("482 9");
    expect(formatCodeTyping("482 917")).toBe("482 917");
    expect(formatCodeTyping("4829178")).toBe("482 917");
  });
  it("share text names the gym and the spaced code", () => {
    expect(gymShareText("Carlson Gracie ", "482917")).toBe("Join Carlson Gracie on FRAME with code 482 917");
  });
});

describe("role label and tabs", () => {
  it("owner > coach (canManage) > member", () => {
    expect(gymRoleLabel("owner", true)).toBe("Owner");
    expect(gymRoleLabel("member", true)).toBe("Coach");
    expect(gymRoleLabel("member", false)).toBe("Member");
    expect(gymRoleLabel(undefined, undefined)).toBe("Member");
  });
  it("Members tab only for managers", () => {
    expect(gymTabs(false).map((t) => t.key)).toEqual(["overview", "chat", "board"]);
    expect(gymTabs(true).map((t) => t.key)).toEqual(["overview", "chat", "board", "missions", "members"]);
    expect(gymTabs(true, false).map((t) => t.key)).toEqual(["overview", "chat", "board", "members"]);
  });
});

describe("podium, brand accent, initials", () => {
  it("top 3 only", () => {
    expect([1, 2, 3, 4].map(podiumTone)).toEqual(["gold", "silver", "bronze", null]);
  });
  it("keeps visible brand colours, swaps near-black and invalid for the fallback", () => {
    expect(brandAccent("#D93A2B")).toBe("#D93A2B");
    expect(brandAccent("#1A1A1A")).toBe("#C9CDD2");
    expect(brandAccent("red")).toBe("#C9CDD2");
    expect(brandAccent(null, "#fff")).toBe("#fff");
  });
  it("initials", () => {
    expect(gymInitials("Carlson Gracie Thalang")).toBe("CG");
    expect(gymInitials("tiger")).toBe("T");
    expect(gymInitials("  ")).toBe("G");
  });
});

describe("athlete-view error detection", () => {
  it("matches NO_FIGHTER with the athlete-view message, or an explicit reason", () => {
    expect(needsAthleteView({ code: "NO_FIGHTER", message: "Gym codes join your own training profile. Switch to the Athlete view first, then enter the code." })).toBe(true);
    expect(needsAthleteView({ reason: "ATHLETE_VIEW_REQUIRED" })).toBe(true);
    expect(needsAthleteView({ code: "NO_FIGHTER", message: "Finish setting up your profile first." })).toBe(false);
    expect(needsAthleteView({ code: "BAD_CODE", message: "athlete view" })).toBe(false);
    expect(needsAthleteView(null)).toBe(false);
  });
});

describe("chat days and times", () => {
  it("Today / Yesterday / weekday date / with year", () => {
    expect(chatDayLabel(at(2026, 11, 18, 9), now)).toBe("Today");
    expect(chatDayLabel(at(2026, 11, 17, 23, 59), now)).toBe("Yesterday");
    expect(chatDayLabel(at(2026, 11, 14), now)).toBe("Mon 14 Dec");
    expect(chatDayLabel(at(2025, 11, 31), now)).toBe("Wed 31 Dec 2025");
    expect(chatDayLabel("nope", now)).toBe("");
  });
  it("Yesterday works across a month boundary", () => {
    expect(chatDayLabel(at(2026, 10, 30), new Date(2026, 11, 1, 8))).toBe("Yesterday");
  });
  it("24h zero-padded time", () => {
    expect(chatTime(at(2026, 11, 18, 9, 5))).toBe("09:05");
  });
  it("inserts one separator per local day", () => {
    const rows = withDaySeparators([msg(1, at(2026, 11, 17, 9)), msg(2, at(2026, 11, 17, 20)), msg(3, at(2026, 11, 18, 8))], now);
    expect(rows.map((r) => (r.kind === "day" ? r.label : r.message.id))).toEqual(["Yesterday", 1, 2, "Today", 3]);
    expect(withDaySeparators([], now)).toEqual([]);
  });
  it("author or moderator may delete", () => {
    expect(canDeleteMessage(msg(1, at(2026, 11, 18), true), false)).toBe(true);
    expect(canDeleteMessage(msg(1, at(2026, 11, 18), false), false)).toBe(false);
    expect(canDeleteMessage(msg(1, at(2026, 11, 18), false), true)).toBe(true);
  });
});

describe("this-week summary", () => {
  it("covers none, hidden, zero and ranked", () => {
    expect(weekSummary(null).headline).toBe("Not on the board yet");
    expect(weekSummary({ hidden: true, rank: null, missionsDone: 1, checkinDays: 2, score: 3 }).detail).toContain("1 mission · 2 check-ins");
    expect(weekSummary({ hidden: false, rank: null, missionsDone: 0, checkinDays: 0, score: 0 }).headline).toBe("No points yet");
    expect(weekSummary({ hidden: false, rank: 3, missionsDone: 3, checkinDays: 4, score: 7 })).toEqual({ headline: "3rd in your gym", detail: "7 points · 3 missions · 4 check-ins" });
    expect(weekSummary({ hidden: false, rank: 1, missionsDone: 1, checkinDays: 0, score: 1 }).detail).toBe("1 point · 1 mission · 0 check-ins");
  });
  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"]);
  });
});

describe("member joined label", () => {
  it("drops the year when it is this year", () => {
    expect(joinedLabel(at(2026, 11, 3), now)).toBe("Joined 3 Dec");
    expect(joinedLabel(at(2025, 0, 9), now)).toBe("Joined 9 Jan 2025");
    expect(joinedLabel(null, now)).toBe("");
  });
});
