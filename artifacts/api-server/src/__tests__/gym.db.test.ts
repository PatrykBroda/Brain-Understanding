/** Gyms against a REAL Postgres: join by code, one gym per fighter, leaderboard, branding permissions, seed. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import crypto from "node:crypto";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { eq } from "drizzle-orm";
import { AI_CONSENT_VERSION } from "@workspace/ai-consent";
import {
  db,
  usersTable,
  fightersTable,
  gymsTable,
  weeklyPlansTable,
  weeklyPlanItemCompletionsTable,
  dailyCheckinsTable,
} from "@workspace/db";
import apiRouter from "../routes";
import { signToken } from "../routes/auth";
import { seedGym, CARLSON_GRACIE_THALANG } from "../lib/gymSeed";

let server: Server;
let base = "";
type U = { id: string; token: string; fighterId: number };
const tag = `${Date.now()}`;

async function mk(name: string, opts: { admin?: boolean; gymText?: string } = {}): Promise<U> {
  const id = crypto.randomUUID();
  const email = `gym-${name}-${tag}@example.com`;
  await db.insert(usersTable).values({
    id,
    email,
    hashedPassword: "x",
    isAdmin: !!opts.admin,
    aiAnalysisConsentVersion: AI_CONSENT_VERSION,
    aiAnalysisConsentAt: new Date(),
  });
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
      gym: opts.gymText ?? "",
    } as typeof fightersTable.$inferInsert)
    .returning();
  return { id, fighterId: f!.id, token: await signToken(id, email) };
}

async function call(u: { token: string }, method: string, path: string, payload?: unknown) {
  const r = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${u.token}` },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const ct = r.headers.get("content-type") ?? "";
  return { status: r.status, ct, json: ct.includes("json") ? ((await r.json()) as any) : null };
}

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "20mb" }));
  app.use("/api", apiRouter);
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise((r) => server.close(r));
});

// 1x1 PNG
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("gyms", () => {
  let admin: U, a: U, b: U, c: U, outsider: U;
  let gymId: number;
  let code: string;

  beforeAll(async () => {
    admin = await mk("admin", { admin: true });
    a = await mk("Alice");
    b = await mk("Bob");
    c = await mk("Cara");
    outsider = await mk("Olly");
  });

  it("only site admins create gyms; creator owns it and sees the code", async () => {
    expect((await call(a, "POST", "/api/gyms", { name: "Nope Gym" })).status).toBe(403);
    const r = await call(admin, "POST", "/api/gyms", { name: `Test Gym ${tag}`, tagline: "Osss", primaryColor: "#d93a2b" });
    expect(r.status).toBe(201);
    expect(r.json.gym.primaryColor).toBe("#D93A2B");
    expect(r.json.gym.canManage).toBe(true);
    expect(r.json.gym.code).toMatch(/^[A-Z0-9]{12}$/);
    gymId = r.json.gym.id;
    code = r.json.gym.code;
    expect((await call(admin, "POST", "/api/gyms", { name: `Test Gym ${tag}` })).status).toBe(409);
    expect((await call(admin, "POST", "/api/gyms", { name: "Bad", primaryColor: "red" })).status).toBe(400);
  });

  it("rejects bad / unknown codes with a uniform 404, and the join is not case/dash sensitive", async () => {
    expect((await call(a, "POST", "/api/gym/join", { code: "" })).status).toBe(400);
    const miss = await call(a, "POST", "/api/gym/join", { code: "ZZZZZZZZZZZZ" });
    expect(miss.status).toBe(404);
    expect(miss.json.code).toBe("CODE_NOT_FOUND");
    const spaced = code.toLowerCase().replace(/(.{4})/g, "$1-");
    const ok = await call(a, "POST", "/api/gym/join", { code: spaced });
    expect(ok.status).toBe(200);
    expect(ok.json.gym.id).toBe(gymId);
    expect(ok.json.gym.canManage).toBe(false);
    expect(ok.json.gym.code).toBeUndefined(); // members don't get the code
    const [fa] = await db.select().from(fightersTable).where(eq(fightersTable.id, a.fighterId));
    expect(fa!.gymId).toBe(gymId);
    expect(fa!.gym).toBe(`Test Gym ${tag}`); // legacy text mirrors the gym name
  });

  it("GET /fighter carries gym branding but never the code", async () => {
    const r = await call(a, "GET", "/api/fighter");
    expect(r.json.fighter.gymBrand.name).toBe(`Test Gym ${tag}`);
    expect(r.json.fighter.gymBrand.primaryColor).toBe("#D93A2B");
    expect(JSON.stringify(r.json.fighter)).not.toContain(code);
    const none = await call(outsider, "GET", "/api/fighter");
    expect(none.json.fighter.gymBrand).toBeNull();
  });

  it("clients cannot write gym membership through /fighter", async () => {
    const r = await call(outsider, "PATCH", "/api/fighter", { gymId });
    expect(r.status).toBe(200);
    const [f] = await db.select().from(fightersTable).where(eq(fightersTable.id, outsider.fighterId));
    expect(f!.gymId).toBeNull();
  });

  it("leaderboard: ranks recent activity, honours window, hides opted-out, leaks nothing private", async () => {
    await call(b, "POST", "/api/gym/join", { code });
    await call(c, "POST", "/api/gym/join", { code });
    const now = new Date();
    const old = new Date(now.getTime() - 20 * 86_400_000);
    const mkPlan = async (u: U, weekStart: Date) =>
      (await db.insert(weeklyPlansTable).values({ fighterId: u.fighterId, weekStart, items: [] }).returning())[0]!;
    const pa = await mkPlan(a, new Date(now.getTime() - 86_400_000));
    const pb = await mkPlan(b, new Date(now.getTime() - 30 * 86_400_000));
    await db.insert(weeklyPlanItemCompletionsTable).values([
      { planId: pa.id, itemKey: "x1", completedAt: now },
      { planId: pa.id, itemKey: "x2", completedAt: now },
      { planId: pb.id, itemKey: "y1", completedAt: old }, // only inside the 30-day window
    ]);
    const day = now.toISOString().slice(0, 10);
    await db.insert(dailyCheckinsTable).values({ fighterId: b.fighterId, checkinDate: day, sleep: 50, energy: 50, soreness: 50, stress: 50 });

    const w7 = await call(a, "GET", "/api/gym/leaderboard?window=7");
    expect(w7.status).toBe(200);
    expect(w7.json.rows.map((r: any) => [r.name, r.rank, r.score])).toEqual([
      ["Alice", 1, 2],
      ["Bob", 2, 1],
      ["Cara", 3, 0],
    ]);
    expect(w7.json.rows[0].isMe).toBe(true);
    const w30 = await call(a, "GET", "/api/gym/leaderboard?window=30");
    expect(w30.json.rows.map((r: any) => [r.name, r.score])).toEqual([["Alice", 2], ["Bob", 2], ["Cara", 0]]);
    expect(w30.json.rows.map((r: any) => r.rank)).toEqual([1, 1, 3]);

    const text = JSON.stringify(w7.json);
    for (const leak of ["weightKg", "dateOfBirth", "@example.com", "email", "sleep", "soreness", code]) expect(text).not.toContain(leak);

    // opt out: Bob disappears for others, but still sees himself flagged hidden
    expect((await call(b, "PATCH", "/api/gym/membership", { leaderboardVisible: false })).status).toBe(200);
    const after = await call(a, "GET", "/api/gym/leaderboard?window=7");
    expect(after.json.rows.map((r: any) => r.name)).toEqual(["Alice", "Cara"]);
    const mine = await call(b, "GET", "/api/gym/leaderboard?window=7");
    expect(mine.json.me).toMatchObject({ hidden: true, rank: null, score: 1 });
    expect((await call(b, "PATCH", "/api/gym/membership", { leaderboardVisible: "yes" })).status).toBe(400);
  });

  it("no gym → leaderboard 404 NO_GYM", async () => {
    const r = await call(outsider, "GET", "/api/gym/leaderboard");
    expect(r.status).toBe(404);
    expect(r.json.code).toBe("NO_GYM");
  });

  it("switching gyms moves the fighter (one gym only); leaving clears it", async () => {
    const g2 = await call(admin, "POST", "/api/gyms", { name: `Other Gym ${tag}` });
    const r = await call(c, "POST", "/api/gym/join", { code: g2.json.gym.code });
    expect(r.json.switched).toBe(true);
    const [f] = await db.select().from(fightersTable).where(eq(fightersTable.id, c.fighterId));
    expect(f!.gymId).toBe(g2.json.gym.id);
    expect((await call(admin, "GET", `/api/gyms/${gymId}`)).json.gym.memberCount).toBe(2);
    const left = await call(c, "POST", "/api/gym/leave");
    expect(left.json.gym).toBeNull();
    const [f2] = await db.select().from(fightersTable).where(eq(fightersTable.id, c.fighterId));
    expect(f2!.gymId).toBeNull();
    expect(f2!.gym).toBe("");
  });

  it("branding + logo: managers only, members can read the logo, strangers cannot", async () => {
    expect((await call(a, "PATCH", `/api/gyms/${gymId}`, { tagline: "hax" })).status).toBe(404);
    const ok = await call(admin, "PATCH", `/api/gyms/${gymId}`, { tagline: "Train hard", accentColor: "#ffffff" });
    expect(ok.status).toBe(200);
    expect(ok.json.gym.tagline).toBe("Train hard");
    expect((await call(admin, "PATCH", `/api/gyms/${gymId}`, { accentColor: "javascript:1" })).status).toBe(400);

    expect((await call(a, "POST", `/api/gyms/${gymId}/logo`, { mimeType: "image/png", filename: "l.png", dataBase64: PNG })).status).toBe(404);
    const up = await call(admin, "POST", `/api/gyms/${gymId}/logo`, { mimeType: "image/png", filename: "l.png", dataBase64: PNG });
    expect(up.status).toBe(200);
    expect(up.json.gym.hasLogo).toBe(true);
    expect((await call(admin, "POST", `/api/gyms/${gymId}/logo`, { mimeType: "image/png", filename: "l.png", dataBase64: Buffer.from("not an image").toString("base64") })).status).toBe(415);

    const member = await fetch(`${base}/api/gyms/${gymId}/logo`, { headers: { authorization: `Bearer ${a.token}` } });
    expect(member.status).toBe(200);
    expect(member.headers.get("content-type")).toBe("image/png");
    const stranger = await fetch(`${base}/api/gyms/${gymId}/logo`, { headers: { authorization: `Bearer ${outsider.token}` } });
    expect(stranger.status).toBe(404);
    expect((await call(admin, "DELETE", `/api/gyms/${gymId}/logo`)).json.gym.hasLogo).toBe(false);
  });

  it("renaming keeps members' legacy text in step; rotating the code invalidates the old one but keeps members", async () => {
    await call(admin, "PATCH", `/api/gyms/${gymId}`, { name: `Renamed Gym ${tag}` });
    const [fa] = await db.select().from(fightersTable).where(eq(fightersTable.id, a.fighterId));
    expect(fa!.gym).toBe(`Renamed Gym ${tag}`);
    const rot = await call(admin, "POST", `/api/gyms/${gymId}/rotate-code`);
    expect(rot.json.gym.code).not.toBe(code);
    expect((await call(outsider, "POST", "/api/gym/join", { code })).status).toBe(404);
    const [still] = await db.select().from(fightersTable).where(eq(fightersTable.id, a.fighterId));
    expect(still!.gymId).toBe(gymId);
  });

  it("join attempts are rate limited", async () => {
    const u = await mk("Spammy");
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await call(u, "POST", "/api/gym/join", { code: `WRONGCODE${i}` })).status;
    expect(last).toBe(429);
  });

  it("seed: creates Carlson Gracie Thalang once, keeps its code, links matching legacy free-text only", async () => {
    const legacy = await mk("Legacy", { gymText: "  Carlson Gracie Thalang Phuket " });
    const other = await mk("Other", { gymText: "Some Other Gym" });
    const first = await seedGym(CARLSON_GRACIE_THALANG);
    expect(first.gym.primaryColor).toBe("#D93A2B");
    expect(first.gym.code).toMatch(/^CGTP[A-Z0-9]{8}$/);
    expect(first.gym.logoBase64).toBeNull(); // no invented crest
    const again = await seedGym(CARLSON_GRACIE_THALANG);
    expect(again.created).toBe(false);
    expect(again.gym.code).toBe(first.gym.code);
    const [l] = await db.select().from(fightersTable).where(eq(fightersTable.id, legacy.fighterId));
    const [o] = await db.select().from(fightersTable).where(eq(fightersTable.id, other.fighterId));
    expect(l!.gymId).toBe(first.gym.id);
    expect(o!.gymId).toBeNull();
    expect(o!.gym).toBe("Some Other Gym");
    await db.update(fightersTable).set({ gymId: null }).where(eq(fightersTable.gymId, first.gym.id));
    await db.delete(gymsTable).where(eq(gymsTable.id, first.gym.id));
  });
});
