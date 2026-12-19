/** Gym missions against a real Postgres (pglite locally): manager auth, targeting, member ticks, leaderboard, persistence. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { and, eq } from "drizzle-orm";
import { AI_CONSENT_VERSION } from "@workspace/ai-consent";
import {
  db,
  usersTable,
  fightersTable,
  userRolesTable,
  gymMissionsTable,
  gymMissionCompletionsTable,
  gymMissionTargetsTable,
} from "@workspace/db";
import apiRouter from "../routes";
import { signToken } from "../routes/auth";
import { currentWeekStart, addDays } from "../lib/gymMissionsLogic";

const tag = `${Date.now()}`;
type U = { id: string; email: string; token: string; fighterId: number };

function mkApp() {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).log = { warn() {}, error() {}, info() {}, debug() {} };
    next();
  });
  app.use("/api", apiRouter);
  return app;
}
async function listen(app: express.Express): Promise<{ server: Server; base: string }> {
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

let server: Server;
let base = "";

async function mk(name: string, opts: { admin?: boolean; fighter?: boolean; roles?: ("athlete" | "parent" | "coach")[] } = {}): Promise<U> {
  const id = crypto.randomUUID();
  const email = `gm-${name}-${tag}@example.com`;
  await db.insert(usersTable).values({
    id,
    email,
    hashedPassword: "x",
    isAdmin: !!opts.admin,
    aiAnalysisConsentVersion: AI_CONSENT_VERSION,
    aiAnalysisConsentAt: new Date(),
  });
  let fighterId = 0;
  if (opts.fighter !== false) {
    const [f] = await db
      .insert(fightersTable)
      .values({
        userId: id,
        name,
        dateOfBirth: "1990-06-15",
        age: 36,
        art: "bjj",
        primarySport: "bjj",
        level: "amateur",
        trainingFrequency: "3-4",
        weightKg: 77,
      } as typeof fightersTable.$inferInsert)
      .returning();
    fighterId = f!.id;
  }
  for (const role of opts.roles ?? []) await db.insert(userRolesTable).values({ userId: id, role });
  return { id, email, fighterId, token: await signToken(id, email) };
}

async function call(u: { token: string }, method: string, path: string, payload?: unknown, at = base) {
  const r = await fetch(at + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${u.token}` },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await r.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not json */
  }
  return { status: r.status, json };
}

const LEAKS = ["@example.com", "email", "weightKg", "weight", "dateOfBirth", "1990-06-15", "userId", "createdByUserId"];
const noLeaks = (body: unknown) => {
  const s = JSON.stringify(body);
  for (const l of LEAKS) expect(s, l).not.toContain(l);
};

let owner: U, m1: U, m2: U, hidden: U, admin: U, otherOwner: U, otherMember: U, outsider: U;
let gymId = 0;
let otherGymId = 0;

beforeAll(async () => {
  ({ server, base } = await listen(mkApp()));
  owner = await mk("Owner");
  m1 = await mk("Mia");
  m2 = await mk("Max");
  hidden = await mk("Hana");
  admin = await mk("Admin", { admin: true });
  otherOwner = await mk("Otto");
  otherMember = await mk("Olga");
  outsider = await mk("Sam");
  const g = await call(owner, "POST", "/api/gyms", { name: `Mission Gym ${tag}` });
  expect(g.status).toBe(201);
  gymId = g.json.gym.id;
  for (const u of [m1, m2, hidden]) expect((await call(u, "POST", "/api/gym/join", { code: g.json.gym.code })).status).toBe(200);
  const g2 = await call(otherOwner, "POST", "/api/gyms", { name: `Other Mission Gym ${tag}` });
  otherGymId = g2.json.gym.id;
  await call(otherMember, "POST", "/api/gym/join", { code: g2.json.gym.code });
  await call(hidden, "PATCH", "/api/gym/membership", { leaderboardVisible: false });
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
});

const week = () => currentWeekStart();

describe("manager endpoints: authorization", () => {
  let missionId = 0;
  beforeAll(async () => {
    const r = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Auth probe", category: "train" });
    missionId = r.json.mission.id;
  });

  const endpoints = (gid: number, mid: number): [string, string, unknown?][] => [
    ["GET", `/api/gyms/${gid}/missions`],
    ["GET", `/api/gyms/${gid}/missions?includeArchived=1`],
    ["POST", `/api/gyms/${gid}/missions`, { title: "hax" }],
    ["PATCH", `/api/gyms/${gid}/missions/${mid}`, { title: "hax" }],
    ["DELETE", `/api/gyms/${gid}/missions/${mid}`],
    ["PUT", `/api/gyms/${gid}/missions/settings`, { countInLeaderboard: false }],
    ["GET", `/api/gyms/${gid}/missions/progress`],
  ];

  it("members, other gyms' owners/members and outsiders get 403 NOT_GYM_MANAGER on every manager endpoint", async () => {
    for (const u of [m1, otherOwner, otherMember, outsider]) {
      for (const [method, path, body] of endpoints(gymId, missionId)) {
        const r = await call(u, method, path, body);
        expect(r.status, `${method} ${path}`).toBe(403);
        expect(r.json.code).toBe("NOT_GYM_MANAGER");
      }
    }
    // nothing changed
    const [m] = await db.select().from(gymMissionsTable).where(eq(gymMissionsTable.id, missionId));
    expect(m!.title).toBe("Auth probe");
    expect(m!.archivedAt).toBeNull();
    expect((await call(owner, "GET", `/api/gyms/${gymId}/missions`)).json.settings.countInLeaderboard).toBe(true);
  });

  it("an unknown gym id answers exactly like someone else's gym (no existence leak)", async () => {
    const unknown = await call(m1, "GET", "/api/gyms/99999999/missions");
    const foreign = await call(m1, "GET", `/api/gyms/${otherGymId}/missions`);
    expect(unknown).toEqual(foreign);
    expect((await call(m1, "GET", "/api/gyms/abc/missions")).status).toBe(403);
  });

  it("an owner cannot reach their own gym's endpoints with another gym's mission id", async () => {
    const o = await call(otherOwner, "POST", `/api/gyms/${otherGymId}/missions`, { title: "Theirs" });
    expect(o.status).toBe(201);
    expect((await call(owner, "PATCH", `/api/gyms/${gymId}/missions/${o.json.mission.id}`, { title: "stolen" })).status).toBe(404);
    expect((await call(owner, "DELETE", `/api/gyms/${gymId}/missions/${o.json.mission.id}`)).status).toBe(404);
    const [m] = await db.select().from(gymMissionsTable).where(eq(gymMissionsTable.id, o.json.mission.id));
    expect(m!.title).toBe("Theirs");
  });

  it("site admin may manage any gym", async () => {
    const r = await call(admin, "GET", `/api/gyms/${gymId}/missions`);
    expect(r.status).toBe(200);
    expect(r.json.missions.some((m: any) => m.id === missionId)).toBe(true);
  });

  afterAll(async () => {
    await db.delete(gymMissionsTable).where(eq(gymMissionsTable.id, missionId));
  });
});

describe("owner: create / edit / archive", () => {
  it("creates with defaults (this week, one-off end = start+6) and validates input", async () => {
    const r = await call(owner, "POST", `/api/gyms/${gymId}/missions`, {
      title: "  50 hip escapes  ",
      detail: "Before every class.",
      category: "technique",
      suggestedDays: "Mon, Wed",
    });
    expect(r.status).toBe(201);
    expect(r.json.mission).toMatchObject({
      title: "50 hip escapes",
      detail: "Before every class.",
      category: "technique",
      suggestedDays: "Mon, Wed",
      startDate: week(),
      endDate: addDays(week(), 6),
      recurringWeekly: false,
      audience: "all",
      targetFighterIds: [],
      archived: false,
      thisWeek: { done: 0, eligible: 4 }, // owner + 3 members
    });
    noLeaks(r.json);
    for (const body of [
      {},
      { title: "" },
      { title: "x".repeat(81) },
      { title: "t", detail: "d".repeat(501) },
      { title: "t", suggestedDays: "d".repeat(61) },
      { title: "t", category: "cardio" },
      { title: "t", startDate: "2026-02-30" },
      { title: "t", startDate: addDays(week(), 7), endDate: week() },
      { title: "t", audience: "selected" },
      { title: "t", archived: true },
    ]) {
      expect((await call(owner, "POST", `/api/gyms/${gymId}/missions`, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("edits partially, archives (soft, idempotent) and unarchives", async () => {
    const c = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Edit me", recurringWeekly: true });
    const id = c.json.mission.id;
    expect(c.json.mission.endDate).toBeNull();
    const e = await call(owner, "PATCH", `/api/gyms/${gymId}/missions/${id}`, { detail: "new detail", category: "regulate" });
    expect(e.status).toBe(200);
    expect(e.json.mission).toMatchObject({ title: "Edit me", detail: "new detail", category: "regulate", recurringWeekly: true });
    expect((await call(owner, "PATCH", `/api/gyms/${gymId}/missions/${id}`, { title: "" })).status).toBe(400);
    expect((await call(owner, "PATCH", `/api/gyms/${gymId}/missions/999999`, { title: "x" })).status).toBe(404);

    const d1 = await call(owner, "DELETE", `/api/gyms/${gymId}/missions/${id}`);
    expect(d1.status).toBe(200);
    expect(d1.json.mission.archived).toBe(true);
    const [row1] = await db.select().from(gymMissionsTable).where(eq(gymMissionsTable.id, id));
    const d2 = await call(owner, "DELETE", `/api/gyms/${gymId}/missions/${id}`);
    expect(d2.status).toBe(200);
    const [row2] = await db.select().from(gymMissionsTable).where(eq(gymMissionsTable.id, id));
    expect(row2!.archivedAt!.getTime()).toBe(row1!.archivedAt!.getTime()); // second archive changed nothing
    const list = await call(owner, "GET", `/api/gyms/${gymId}/missions`);
    expect(list.json.missions.map((m: any) => m.id)).not.toContain(id);
    const all = await call(owner, "GET", `/api/gyms/${gymId}/missions?includeArchived=1`);
    expect(all.json.missions.find((m: any) => m.id === id)).toMatchObject({ archived: true, thisWeek: { eligible: 0 } });

    const un = await call(owner, "PATCH", `/api/gyms/${gymId}/missions/${id}`, { archived: false });
    expect(un.json.mission.archived).toBe(false);
    await call(owner, "PATCH", `/api/gyms/${gymId}/missions/${id}`, { archived: true });
  });

  it("caps active missions per gym at 50", async () => {
    const fresh = await mk("CapOwner");
    const g = await call(fresh, "POST", "/api/gyms", { name: `Cap Gym ${tag}` });
    const gid = g.json.gym.id;
    await db.insert(gymMissionsTable).values(
      Array.from({ length: 50 }, (_, i) => ({ gymId: gid, title: `m${i}`, startDate: week(), endDate: addDays(week(), 6) })),
    );
    const r = await call(fresh, "POST", `/api/gyms/${gid}/missions`, { title: "one too many" });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("MISSION_CAP");
  });

  it("settings: defaults true/true, PUT validates and persists", async () => {
    const fresh = await mk("SetOwner");
    const g = await call(fresh, "POST", "/api/gyms", { name: `Settings Gym ${tag}` });
    const gid = g.json.gym.id;
    expect((await call(fresh, "GET", `/api/gyms/${gid}/missions`)).json.settings).toEqual({ includeAiPlan: true, countInLeaderboard: true });
    expect((await call(fresh, "PUT", `/api/gyms/${gid}/missions/settings`, { includeAiPlan: "no" })).status).toBe(400);
    const p = await call(fresh, "PUT", `/api/gyms/${gid}/missions/settings`, { includeAiPlan: false });
    expect(p.json.settings).toEqual({ includeAiPlan: false, countInLeaderboard: true });
    const p2 = await call(fresh, "PUT", `/api/gyms/${gid}/missions/settings`, { countInLeaderboard: false });
    expect(p2.json.settings).toEqual({ includeAiPlan: false, countInLeaderboard: false });
    expect((await call(fresh, "GET", "/api/gym/missions")).json.settings).toEqual({ includeAiPlan: false, countInLeaderboard: false });
  });
});

describe("targets and visibility", () => {
  let allId = 0, selId = 0;
  it("targets must be members of the same gym", async () => {
    for (const ids of [[otherMember.fighterId], [outsider.fighterId], [m1.fighterId, otherMember.fighterId], [99999999]]) {
      const r = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Targeted", audience: "selected", targetFighterIds: ids });
      expect(r.status, JSON.stringify(ids)).toBe(400);
      expect(r.json.code).toBe("TARGET_NOT_MEMBER");
    }
    const ok = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Only Mia", audience: "selected", targetFighterIds: [m1.fighterId] });
    expect(ok.status).toBe(201);
    expect(ok.json.mission).toMatchObject({ audience: "selected", targetFighterIds: [m1.fighterId], thisWeek: { eligible: 1, done: 0 } });
    selId = ok.json.mission.id;
    // PATCH validates newly sent targets too
    const bad = await call(owner, "PATCH", `/api/gyms/${gymId}/missions/${selId}`, { targetFighterIds: [otherMember.fighterId] });
    expect(bad.status).toBe(400);
    const tg = await db.select().from(gymMissionTargetsTable).where(eq(gymMissionTargetsTable.missionId, selId));
    expect(tg.map((t) => t.fighterId)).toEqual([m1.fighterId]);
    const a = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Everyone", audience: "all" });
    allId = a.json.mission.id;
  });

  it("audience selected vs all: member list", async () => {
    const mia = await call(m1, "GET", "/api/gym/missions");
    expect(mia.status).toBe(200);
    expect(mia.json.gymId).toBe(gymId);
    expect(mia.json.weekStart).toBe(week());
    const miaIds = mia.json.items.map((i: any) => i.id);
    expect(miaIds).toContain(selId);
    expect(miaIds).toContain(allId);
    expect(mia.json.items.find((i: any) => i.id === allId)).toMatchObject({ source: "gym", title: "Everyone", done: false, completedAt: null });
    noLeaks(mia.json);
    const max = (await call(m2, "GET", "/api/gym/missions")).json.items.map((i: any) => i.id);
    expect(max).toContain(allId);
    expect(max).not.toContain(selId);
    // owner is a member too
    expect((await call(owner, "GET", "/api/gym/missions")).json.items.map((i: any) => i.id)).toContain(allId);
    // other gym never sees ours
    expect((await call(otherMember, "GET", "/api/gym/missions")).json.items.map((i: any) => i.id)).not.toContain(allId);
    // no gym → empty
    expect((await call(outsider, "GET", "/api/gym/missions")).json).toMatchObject({ gymId: null, items: [] });
  });

  it("missions outside their range are not listed and cannot be ticked", async () => {
    const future = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Next week", startDate: addDays(week(), 7) });
    expect(future.status).toBe(201);
    expect(future.json.mission.thisWeek.eligible).toBe(0);
    expect((await call(m1, "GET", "/api/gym/missions")).json.items.map((i: any) => i.id)).not.toContain(future.json.mission.id);
    const t = await call(m1, "POST", `/api/gym/missions/${future.json.mission.id}/complete`, { done: true });
    expect(t.status).toBe(403);
    expect(t.json.code).toBe("NOT_ELIGIBLE");
  });

  it("member complete / uncomplete is idempotent; not eligible 403; other gym 404", async () => {
    const t1 = await call(m1, "POST", `/api/gym/missions/${allId}/complete`, { done: true });
    expect(t1.status).toBe(200);
    expect(t1.json.item).toMatchObject({ id: allId, done: true });
    expect(typeof t1.json.item.completedAt).toBe("string");
    const t2 = await call(m1, "POST", `/api/gym/missions/${allId}/complete`, { done: true });
    expect(t2.json.item.done).toBe(true);
    expect(t2.json.item.completedAt).toBe(t1.json.item.completedAt);
    const rows = await db
      .select()
      .from(gymMissionCompletionsTable)
      .where(and(eq(gymMissionCompletionsTable.missionId, allId), eq(gymMissionCompletionsTable.fighterId, m1.fighterId)));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.occurrenceDate).toBe(week());

    const u1 = await call(m1, "POST", `/api/gym/missions/${allId}/complete`, { done: false });
    expect(u1.json.item).toMatchObject({ done: false, completedAt: null });
    expect((await call(m1, "POST", `/api/gym/missions/${allId}/complete`, { done: false })).status).toBe(200);
    expect(await db.select().from(gymMissionCompletionsTable).where(eq(gymMissionCompletionsTable.missionId, allId))).toHaveLength(0);

    // not targeted
    const nt = await call(m2, "POST", `/api/gym/missions/${selId}/complete`, { done: true });
    expect(nt.status).toBe(403);
    expect(nt.json.code).toBe("NOT_ELIGIBLE");
    // other gym / unknown / no gym
    expect((await call(otherMember, "POST", `/api/gym/missions/${allId}/complete`, { done: true })).status).toBe(404);
    expect((await call(outsider, "POST", `/api/gym/missions/${allId}/complete`, { done: true })).status).toBe(404);
    expect((await call(m1, "POST", "/api/gym/missions/99999999/complete", { done: true })).status).toBe(404);
    expect((await call(m1, "POST", `/api/gym/missions/${allId}/complete`, { done: "yes" })).status).toBe(400);
    // archived → not eligible
    const arch = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Soon archived" });
    await call(owner, "DELETE", `/api/gyms/${gymId}/missions/${arch.json.mission.id}`);
    expect((await call(m1, "POST", `/api/gym/missions/${arch.json.mission.id}/complete`, { done: true })).status).toBe(403);
  });

  it("concurrent double tick writes one row", async () => {
    await Promise.all([1, 2, 3].map(() => call(m2, "POST", `/api/gym/missions/${allId}/complete`, { done: true })));
    const rows = await db
      .select()
      .from(gymMissionCompletionsTable)
      .where(and(eq(gymMissionCompletionsTable.missionId, allId), eq(gymMissionCompletionsTable.fighterId, m2.fighterId)));
    expect(rows).toHaveLength(1);
    await call(m2, "POST", `/api/gym/missions/${allId}/complete`, { done: false });
  });

  it("owner progress: names + counts only, includes leaderboard-hidden members, manager list counts", async () => {
    await call(m1, "POST", `/api/gym/missions/${selId}/complete`, { done: true });
    await call(hidden, "POST", `/api/gym/missions/${allId}/complete`, { done: true });
    const p = await call(owner, "GET", `/api/gyms/${gymId}/missions/progress?week=${addDays(week(), 3)}`);
    expect(p.status).toBe(200);
    expect(p.json.week).toBe(week());
    const by = Object.fromEntries(p.json.members.map((r: any) => [r.name, r]));
    for (const r of p.json.members) expect(Object.keys(r).sort()).toEqual(["done", "eligible", "fighterId", "name"]);
    expect(by.Hana).toMatchObject({ done: 1 });
    expect(by.Mia.done).toBe(1);
    expect(by.Mia.eligible).toBe(by.Max.eligible + 1); // the selected-only mission
    expect(Object.keys(by).sort()).toEqual(["Hana", "Max", "Mia", "Owner"]);
    noLeaks(p.json);
    const list = await call(owner, "GET", `/api/gyms/${gymId}/missions`);
    expect(list.json.missions.find((m: any) => m.id === allId).thisWeek).toEqual({ done: 1, eligible: 4 });
    expect(list.json.missions.find((m: any) => m.id === selId).thisWeek).toEqual({ done: 1, eligible: 1 });
    noLeaks(list.json);
  });

  it("planner GET carries gymMissions + includeAiPlan (additive)", async () => {
    const r = await call(m1, "GET", "/api/planner/current");
    expect(r.status).toBe(200);
    expect(r.json).toHaveProperty("plan");
    expect(r.json).toHaveProperty("completions");
    expect(r.json.includeAiPlan).toBe(true);
    expect(r.json.gymMissions.map((i: any) => i.id)).toContain(selId);
  });
});

describe("one-off vs recurring occurrences", () => {
  it("a multi-week one-off is done once; a recurring one is per week", async () => {
    const oneOff = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "One-off 3 weeks", startDate: addDays(week(), -7), endDate: addDays(week(), 13) });
    expect(oneOff.status).toBe(201);
    const oid = oneOff.json.mission.id;
    // ticked last week (inserted directly, as the API always uses the current week)
    await db.insert(gymMissionCompletionsTable).values({ missionId: oid, fighterId: m2.fighterId, occurrenceDate: addDays(week(), -7), completedAt: new Date(Date.now() - 7 * 86_400_000) });
    const item = (await call(m2, "GET", "/api/gym/missions")).json.items.find((i: any) => i.id === oid);
    expect(item.done).toBe(true);
    await call(m2, "POST", `/api/gym/missions/${oid}/complete`, { done: true }); // no second row
    expect(await db.select().from(gymMissionCompletionsTable).where(eq(gymMissionCompletionsTable.missionId, oid))).toHaveLength(1);

    const rec = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Weekly", recurringWeekly: true, startDate: addDays(week(), -7) });
    const rid = rec.json.mission.id;
    await db.insert(gymMissionCompletionsTable).values({ missionId: rid, fighterId: m2.fighterId, occurrenceDate: addDays(week(), -7), completedAt: new Date(Date.now() - 7 * 86_400_000) });
    expect((await call(m2, "GET", "/api/gym/missions")).json.items.find((i: any) => i.id === rid).done).toBe(false);
    expect((await call(m2, "POST", `/api/gym/missions/${rid}/complete`, { done: true })).json.item.done).toBe(true);
    expect(await db.select().from(gymMissionCompletionsTable).where(eq(gymMissionCompletionsTable.missionId, rid))).toHaveLength(2);
    // unticking this week keeps last week's
    await call(m2, "POST", `/api/gym/missions/${rid}/complete`, { done: false });
    expect(await db.select().from(gymMissionCompletionsTable).where(eq(gymMissionCompletionsTable.missionId, rid))).toHaveLength(1);
    // progress for last week sees it
    const p = await call(owner, "GET", `/api/gyms/${gymId}/missions/progress?week=${addDays(week(), -7)}`);
    const max = p.json.members.find((r: any) => r.fighterId === m2.fighterId);
    expect(max.done).toBeGreaterThanOrEqual(2);
    await db.delete(gymMissionsTable).where(eq(gymMissionsTable.id, oid));
    await db.delete(gymMissionsTable).where(eq(gymMissionsTable.id, rid));
  });
});

describe("leaderboard", () => {
  let lbOwner: U, a: U, b: U, h: U, lbGym = 0, code = "";
  const board = async (u: U) => (await call(u, "GET", "/api/gym/leaderboard?window=7")).json;

  beforeAll(async () => {
    lbOwner = await mk("LbOwner");
    a = await mk("Ana");
    b = await mk("Ben");
    h = await mk("Hid");
    const g = await call(lbOwner, "POST", "/api/gyms", { name: `Board Gym ${tag}` });
    lbGym = g.json.gym.id;
    code = g.json.gym.code;
    await call(lbOwner, "POST", "/api/gym/leave");
    for (const u of [a, b, h]) await call(u, "POST", "/api/gym/join", { code });
    await call(h, "PATCH", "/api/gym/membership", { leaderboardVisible: false });
  });

  it("score includes gym completions, ticking twice counts once, old fields intact", async () => {
    const m1r = await call(lbOwner, "POST", `/api/gyms/${lbGym}/missions`, { title: "Run 5k" });
    const m2r = await call(lbOwner, "POST", `/api/gyms/${lbGym}/missions`, { title: "Stretch", recurringWeekly: true });
    for (const id of [m1r.json.mission.id, m2r.json.mission.id]) {
      await call(a, "POST", `/api/gym/missions/${id}/complete`, { done: true });
      await call(a, "POST", `/api/gym/missions/${id}/complete`, { done: true }); // twice
    }
    await call(h, "POST", `/api/gym/missions/${m1r.json.mission.id}/complete`, { done: true });
    const lb = await board(b);
    expect(lb.metric).toContain("gym missions");
    const ana = lb.rows.find((r: any) => r.name === "Ana");
    expect(ana).toMatchObject({ missionsDone: 0, checkinDays: 0, gymMissionsDone: 2, score: 2, rank: 1 });
    expect(lb.rows.find((r: any) => r.name === "Ben")).toMatchObject({ gymMissionsDone: 0, score: 0 });
    // hidden member stays out of rows (but sees own score)
    expect(lb.rows.map((r: any) => r.name)).not.toContain("Hid");
    expect(lb.hiddenCount).toBe(1);
    expect((await board(h)).me).toMatchObject({ hidden: true, rank: null, gymMissionsDone: 1, score: 1 });
    noLeaks(lb);
  });

  it("archived missions' past completions still count", async () => {
    const list = await call(lbOwner, "GET", `/api/gyms/${lbGym}/missions`);
    for (const m of list.json.missions) await call(lbOwner, "DELETE", `/api/gyms/${lbGym}/missions/${m.id}`);
    expect((await board(b)).rows.find((r: any) => r.name === "Ana").gymMissionsDone).toBe(2);
  });

  it("countInLeaderboard=false removes gym completions from the score; back on restores", async () => {
    await call(lbOwner, "PUT", `/api/gyms/${lbGym}/missions/settings`, { countInLeaderboard: false });
    const off = (await board(b)).rows.find((r: any) => r.name === "Ana");
    expect(off).toMatchObject({ gymMissionsDone: 0, score: 0 });
    await call(lbOwner, "PUT", `/api/gyms/${lbGym}/missions/settings`, { countInLeaderboard: true });
    expect((await board(b)).rows.find((r: any) => r.name === "Ana").score).toBe(2);
  });

  it("after switching gyms, completions from the old gym do not count in the new one", async () => {
    const g2 = await call(await mk("NewOwner"), "POST", "/api/gyms", { name: `New Board Gym ${tag}` });
    await call(a, "POST", "/api/gym/join", { code: g2.json.gym.code });
    const lb = await board(a);
    expect(lb.me).toMatchObject({ gymMissionsDone: 0, score: 0 });
    // and the old gym no longer lists Ana at all; her rows stay in the DB
    expect((await board(b)).rows.map((r: any) => r.name)).not.toContain("Ana");
    const rows = await db.select().from(gymMissionCompletionsTable).where(eq(gymMissionCompletionsTable.fighterId, a.fighterId));
    expect(rows.length).toBe(2);
  });
});

describe("junior + parent/coach-only accounts", () => {
  it("a junior login is fenced off (403) like gym join", async () => {
    const j = await mk("Kiddo");
    await db.update(usersTable).set({ isJunior: true }).where(eq(usersTable.id, j.id));
    expect((await call(j, "GET", "/api/gym/missions")).status).toBe(403);
    expect((await call(j, "POST", "/api/gym/missions/1/complete", { done: true })).status).toBe(403);
    expect((await call(j, "GET", `/api/gyms/${gymId}/missions`)).status).toBe(403);
  });

  it("a parent-only account reads an empty list and never gets a stub fighter", async () => {
    const p = await mk("ParentOnly", { fighter: false, roles: ["parent"] });
    const r = await call(p, "GET", "/api/gym/missions");
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ gymId: null, items: [] });
    expect((await call(p, "POST", "/api/gym/missions/1/complete", { done: true })).status).toBe(404);
    expect(await db.select().from(fightersTable).where(eq(fightersTable.userId, p.id))).toHaveLength(0);
  });
});

describe("persistence", () => {
  it("missions, targets, settings and completions survive a fresh app instance and a fresh login", async () => {
    const c = await call(owner, "POST", `/api/gyms/${gymId}/missions`, { title: "Persist me", audience: "selected", targetFighterIds: [m2.fighterId], recurringWeekly: true });
    const id = c.json.mission.id;
    await call(owner, "PUT", `/api/gyms/${gymId}/missions/settings`, { includeAiPlan: false });
    await call(m2, "POST", `/api/gym/missions/${id}/complete`, { done: true });

    const fresh = await listen(mkApp());
    try {
      const relog = async (u: U) => ({ ...u, token: await signToken(u.id, u.email) });
      const o2 = await relog(owner);
      const x2 = await relog(m2);
      const list = await call(o2, "GET", `/api/gyms/${gymId}/missions`, undefined, fresh.base);
      expect(list.json.settings.includeAiPlan).toBe(false);
      expect(list.json.missions.find((m: any) => m.id === id)).toMatchObject({
        title: "Persist me",
        audience: "selected",
        targetFighterIds: [m2.fighterId],
        recurringWeekly: true,
        thisWeek: { done: 1, eligible: 1 },
      });
      const mine = await call(x2, "GET", "/api/gym/missions", undefined, fresh.base);
      expect(mine.json.settings.includeAiPlan).toBe(false);
      expect(mine.json.items.find((i: any) => i.id === id)).toMatchObject({ done: true });
      // and straight from the tables
      const [row] = await db.select().from(gymMissionsTable).where(eq(gymMissionsTable.id, id));
      expect(row).toMatchObject({ title: "Persist me", gymId, recurringWeekly: true, createdByUserId: owner.id });
      expect(await db.select().from(gymMissionCompletionsTable).where(eq(gymMissionCompletionsTable.missionId, id))).toHaveLength(1);
    } finally {
      await new Promise((r) => fresh.server.close(r));
      await call(owner, "PUT", `/api/gyms/${gymId}/missions/settings`, { includeAiPlan: true });
    }
  });
});
