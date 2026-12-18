/**
 * "I have to log back in every time with the gym code" / "the gyms don't save".
 *
 * The code-based gym membership (fighters.gym_id) persists across logins, but the Parent and Coach views
 * only read the junior-portal data from GET /junior/me (staff rows, children's memberships), which never
 * mentions it. So after joining by code, every visit to the Parent/Coach view says "no gym" and sends the
 * user back to the code entry. These tests pin: persistence across a fresh token, /junior/me exposing the
 * code-gym membership (additive `club`), GET /gym exposing the viewer's role (additive `membership`), and
 * a coach/parent-only account getting an accurate answer instead of "Finish setting up your profile".
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { eq } from "drizzle-orm";
import { AI_CONSENT_VERSION } from "@workspace/ai-consent";
import { db, usersTable, fightersTable, userRolesTable } from "@workspace/db";
import apiRouter from "../routes";
import { signToken } from "../routes/auth";

let server: Server;
let base = "";
const tag = `${Date.now()}`;
type U = { id: string; email: string; token: string };

async function mkUser(name: string, opts: { fighter?: boolean; roles?: ("athlete" | "parent" | "coach")[] } = {}): Promise<U> {
  const id = crypto.randomUUID();
  const email = `gp-${name}-${tag}@example.com`;
  await db.insert(usersTable).values({
    id,
    email,
    hashedPassword: "x",
    aiAnalysisConsentVersion: AI_CONSENT_VERSION,
    aiAnalysisConsentAt: new Date(),
  });
  if (opts.fighter !== false) {
    await db.insert(fightersTable).values({
      userId: id,
      name,
      dateOfBirth: "1990-06-15",
      age: 36,
      art: "bjj",
      primarySport: "bjj",
      level: "amateur",
      trainingFrequency: "3-4",
      weightKg: 77,
    } as typeof fightersTable.$inferInsert);
  }
  for (const role of opts.roles ?? []) await db.insert(userRolesTable).values({ userId: id, role });
  return { id, email, token: await signToken(id, email) };
}

async function call(u: { token: string }, method: string, path: string, payload?: unknown) {
  const r = await fetch(base + path, {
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

/** A fresh login: a brand-new token for the same user. */
const relogin = async (u: U): Promise<U> => ({ ...u, token: await signToken(u.id, u.email) });

beforeAll(async () => {
  process.env["JUNIOR_PORTAL_ENABLED"] = "1";
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).log = { warn() {}, error() {}, info() {}, debug() {} };
    next();
  });
  app.use("/api", apiRouter);
  await new Promise<void>((r) => {
    server = app.listen(0, "127.0.0.1", () => r());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterAll(async () => {
  delete process.env["JUNIOR_PORTAL_ENABLED"];
  await new Promise<void>((r) => server.close(() => r()));
});

async function makeGym(ownerName: string) {
  const owner = await mkUser(ownerName);
  const r = await call(owner, "POST", "/gyms", { name: `Persist Gym ${ownerName} ${tag}` });
  expect(r.status).toBe(201);
  return { owner, gym: r.json.gym as { id: number; name: string; code: string } };
}

describe("code-gym membership survives a fresh login", () => {
  it("join by code, new token: GET /gym and GET /fighter still show the gym, in every role", async () => {
    const { gym } = await makeGym("OwnerA");
    const u = await mkUser("MemberA");
    expect((await call(u, "POST", "/gym/join", { code: gym.code })).status).toBe(200);

    const fresh = await relogin(u);
    expect((await call(fresh, "GET", "/gym")).json.gym?.id).toBe(gym.id);
    expect((await call(fresh, "GET", "/fighter")).json.fighter.gymId).toBe(gym.id);

    for (const role of ["coach", "parent", "athlete"] as const) {
      expect((await call(fresh, "POST", "/junior/roles", { role })).status).toBe(200);
      expect((await call(fresh, "GET", "/gym")).json.gym?.id).toBe(gym.id);
    }
  });
});

describe("GET /junior/me tells the Parent/Coach views about the code-gym (additive `club`)", () => {
  it("a member who joined by code is not 'no gym' in the coach view", async () => {
    const { gym } = await makeGym("OwnerB");
    const u = await mkUser("MemberB");
    await call(u, "POST", "/gym/join", { code: gym.code });
    await call(u, "POST", "/junior/roles", { role: "coach" });

    const me = await call(await relogin(u), "GET", "/junior/me");
    expect(me.status).toBe(200);
    expect(me.json.staff).toEqual([]); // unchanged: a code-gym gives no junior staff rights
    expect(me.json.club).toMatchObject({ id: gym.id, name: gym.name, role: "member" });
  });

  it("the gym's creator is reported as owner; no gym is null; /junior/me never creates a fighter", async () => {
    const { owner, gym } = await makeGym("OwnerC");
    expect((await call(owner, "GET", "/junior/me")).json.club).toMatchObject({ id: gym.id, role: "owner" });

    const none = await mkUser("NoGymC");
    expect((await call(none, "GET", "/junior/me")).json.club).toBeNull();

    const coachOnly = await mkUser("CoachOnlyC", { fighter: false, roles: ["coach"] });
    const me = await call(coachOnly, "GET", "/junior/me");
    expect(me.status).toBe(200);
    expect(me.json.club).toBeNull();
    expect(await db.select().from(fightersTable).where(eq(fightersTable.userId, coachOnly.id))).toHaveLength(0);
  });
});

describe("GET /gym exposes the viewer's role (additive `membership`)", () => {
  it("owner vs member vs none", async () => {
    const { owner, gym } = await makeGym("OwnerD");
    const u = await mkUser("MemberD");
    await call(u, "POST", "/gym/join", { code: gym.code });

    const o = await call(owner, "GET", "/gym");
    expect(o.json.membership).toMatchObject({ role: "owner", leaderboardVisible: true });
    expect(typeof o.json.membership.joinedAt).toBe("string");
    expect((await call(u, "GET", "/gym")).json.membership).toMatchObject({ role: "member" });

    const none = await mkUser("NoneD");
    const n = await call(none, "GET", "/gym");
    expect(n.json).toEqual({ gym: null, membership: null });
  });
});

describe("a Parent/Coach-only account (no athlete profile) gets an accurate answer", () => {
  it("join by code says to open the Athlete view, not 'Finish setting up your profile'", async () => {
    const { gym } = await makeGym("OwnerE");
    const coachOnly = await mkUser("CoachOnlyE", { fighter: false, roles: ["coach"] });
    const r = await call(coachOnly, "POST", "/gym/join", { code: gym.code });
    expect(r.status).toBe(404);
    expect(r.json.code).toBe("NO_FIGHTER"); // unchanged for old builds
    expect(r.json.reason).toBe("ATHLETE_VIEW_REQUIRED");
    expect(r.json.error).toMatch(/Athlete view/);
    // Still never gets a stub fighter.
    expect(await db.select().from(fightersTable).where(eq(fightersTable.userId, coachOnly.id))).toHaveLength(0);
  });
});

describe("members list: isOwner/role are real (was hard-coded false)", () => {
  it("owner row is isOwner + role owner, members are role member; display-safe fields only", async () => {
    const { owner, gym } = await makeGym("OwnerF");
    const u = await mkUser("MemberF");
    await call(u, "POST", "/gym/join", { code: gym.code });
    await call(u, "PATCH", "/gym/membership", { leaderboardVisible: false });

    const r = await call(owner, "GET", `/gyms/${gym.id}/members`);
    expect(r.status).toBe(200);
    const byName = Object.fromEntries(r.json.members.map((m: any) => [m.name, m]));
    expect(byName["OwnerF"]).toMatchObject({ isOwner: true, role: "owner", leaderboardVisible: true });
    expect(byName["MemberF"]).toMatchObject({ isOwner: false, role: "member", leaderboardVisible: false });
    expect(typeof byName["MemberF"].joinedAt).toBe("string");
    for (const m of r.json.members) {
      expect(Object.keys(m).sort()).toEqual(["fighterId", "isOwner", "joinedAt", "leaderboardVisible", "name", "role"]);
    }
    // GET /gym membership agrees with canManage for both.
    const o = (await call(owner, "GET", "/gym")).json;
    expect(o.membership.role).toBe("owner");
    expect(o.gym.canManage).toBe(true);
    const m = (await call(u, "GET", "/gym")).json;
    expect(m.membership.role).toBe("member");
    expect(m.gym.canManage).toBe(false);
  });
});

describe("owner leaves their gym", () => {
  it("GET /gym is null for them, create says ALREADY_OWNER with ownedGym (incl. code), and the code rejoins as owner", async () => {
    const { owner, gym } = await makeGym("OwnerG");
    expect((await call(owner, "POST", "/gym/leave")).status).toBe(200);
    expect((await call(owner, "GET", "/gym")).json).toEqual({ gym: null, membership: null });

    const again = await call(owner, "POST", "/gyms", { name: `Second Gym G ${tag}` });
    expect(again.status).toBe(409);
    expect(again.json.code).toBe("ALREADY_OWNER"); // unchanged for old builds
    expect(again.json.error).toMatch(/already own/);
    expect(again.json.ownedGym).toEqual({
      id: gym.id,
      name: gym.name,
      code: gym.code,
      codeDisplay: `${gym.code.slice(0, 3)} ${gym.code.slice(3)}`,
    });

    expect((await call(owner, "POST", "/gym/join", { code: again.json.ownedGym.code })).status).toBe(200);
    const back = (await call(owner, "GET", "/gym")).json;
    expect(back.gym.id).toBe(gym.id);
    expect(back.membership.role).toBe("owner");
    expect(back.gym.canManage).toBe(true);
  });

  it("NAME_TAKEN 409 carries no ownedGym", async () => {
    const { gym } = await makeGym("OwnerH");
    const other = await mkUser("OtherH");
    const r = await call(other, "POST", "/gyms", { name: gym.name });
    expect(r.status).toBe(409);
    expect(r.json.code).toBe("NAME_TAKEN");
    expect(r.json.ownedGym).toBeUndefined();
  });
});
