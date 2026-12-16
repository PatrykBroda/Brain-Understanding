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
  gymClubsTable,
  gymChatMessagesTable,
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

/** Create a gym through the API as a fresh throwaway owner who then leaves it (stays owner, not a member). */
let factorySeq = 0;
async function createGymAsFactory(payload: Record<string, unknown>) {
  const o = await mk(`Factory${++factorySeq}`);
  const r = await call(o, "POST", "/api/gyms", payload);
  if (r.status === 201) await call(o, "POST", "/api/gym/leave");
  return r;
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

describe("gym_clubs", () => {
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

  it("creator owns the gym and sees the code", async () => {
    const r = await createGymAsFactory({ name: `Test Gym ${tag}`, tagline: "Osss", primaryColor: "#d93a2b" });
    expect(r.status).toBe(201);
    expect(r.json.gym.primaryColor).toBe("#D93A2B");
    expect(r.json.gym.canManage).toBe(true);
    expect(r.json.gym.code).toMatch(/^[1-9]\d{5}$/);
    gymId = r.json.gym.id;
    code = r.json.gym.code;
    expect((await call(admin, "POST", "/api/gyms", { name: `Test Gym ${tag}` })).status).toBe(409);
    expect((await call(admin, "POST", "/api/gyms", { name: "Bad", primaryColor: "red" })).status).toBe(400);
  });

  it("rejects bad / unknown codes with a uniform 404, and the join is not case/dash sensitive", async () => {
    expect((await call(a, "POST", "/api/gym/join", { code: "" })).status).toBe(400);
    const miss = await call(a, "POST", "/api/gym/join", { code: "000000" });
    expect(miss.status).toBe(404);
    expect(miss.json.code).toBe("CODE_NOT_FOUND");
    expect((await call(a, "POST", "/api/gym/join", { code: "ABC123" })).status).toBe(400);
    expect((await call(a, "POST", "/api/gym/join", { code: "12345" })).status).toBe(400);
    const spaced = `${code.slice(0, 3)} ${code.slice(3)}`;
    const ok = await call(a, "POST", "/api/gym/join", { code: spaced });
    expect(ok.status).toBe(200);
    expect(ok.json.gym.id).toBe(gymId);
    expect(ok.json.gym.canManage).toBe(false);
    expect(ok.json.gym.code).toBe(code); // the code is public to members so they can share it
    const [fa] = await db.select().from(fightersTable).where(eq(fightersTable.id, a.fighterId));
    expect(fa!.gymId).toBe(gymId);
    expect(fa!.gym).toBe(`Test Gym ${tag}`); // legacy text mirrors the gym name
  });

  it("join with gymId: a code for a different gym is refused and changes nothing; the matching gym works", async () => {
    const wrong = await call(b, "POST", "/api/gym/join", { code, gymId: gymId + 999 });
    expect(wrong.status).toBe(404);
    expect(wrong.json.code).toBe("CODE_NOT_FOUND");
    const [fb] = await db.select().from(fightersTable).where(eq(fightersTable.id, b.fighterId));
    expect(fb!.gymId).toBeNull();
    const same = await call(a, "POST", "/api/gym/join", { code, gymId });
    expect(same.status).toBe(200);
    expect(same.json.gym.id).toBe(gymId);
  });

  it("GET /fighter carries gym branding but never the code", async () => {
    const r = await call(a, "GET", "/api/fighter");
    expect(r.json.fighter.gymBrand.name).toBe(`Test Gym ${tag}`);
    expect(r.json.fighter.gymBrand.primaryColor).toBe("#D93A2B");
    expect(JSON.stringify(r.json.fighter)).not.toContain(code);
    const none = await call(outsider, "GET", "/api/fighter");
    expect(none.json.fighter.gymBrand).toBeNull();
  });

  it("free-text gym is locked while in a gym (PATCH /fighter ignores it), editable after leaving", async () => {
    const owner = await mk("LockOwner");
    const g = await call(owner, "POST", "/api/gyms", { name: `Lock Gym ${tag}` });
    const r = await call(owner, "PATCH", "/api/fighter", { gym: "Somewhere else" });
    expect(r.status).toBe(200);
    expect(r.json.fighter.gym).toBe(`Lock Gym ${tag}`);
    await call(owner, "POST", "/api/gym/leave");
    const r2 = await call(owner, "PATCH", "/api/fighter", { gym: "Somewhere else" });
    expect(r2.json.fighter.gym).toBe("Somewhere else");
    await db.delete(gymClubsTable).where(eq(gymClubsTable.id, g.json.gym.id));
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
    for (const leak of ["weightKg", "dateOfBirth", "@example.com", "email", "sleep", "soreness"]) expect(text).not.toContain(leak);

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
    const g2 = await createGymAsFactory({ name: `Other Gym ${tag}` });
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
    for (let i = 0; i < 12; i++) last = (await call(u, "POST", "/api/gym/join", { code: String(100000 + i) })).status;
    expect(last).toBe(429);
  });

  it("seed: creates Carlson Gracie Thalang once, keeps its code, links matching legacy free-text only", async () => {
    const legacy = await mk("Legacy", { gymText: "  Carlson Gracie Thalang Phuket " });
    const other = await mk("Other", { gymText: "Some Other Gym" });
    const first = await seedGym(CARLSON_GRACIE_THALANG);
    expect(first.gym.primaryColor).toBe("#D93A2B");
    expect(first.gym.code).toMatch(/^[1-9]\d{5}$/);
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
    await db.delete(gymClubsTable).where(eq(gymClubsTable.id, first.gym.id));
  });
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("gym chat", () => {
  let admin: U, owner: U, m1: U, m2: U, other: U, stranger: U;
  let gymA: number, gymB: number;

  beforeAll(async () => {
    admin = await mk("cadmin", { admin: true });
    owner = await mk("Owner");
    m1 = await mk("Mia");
    m2 = await mk("Max");
    other = await mk("Otto");
    stranger = await mk("Sam");
    const a = await createGymAsFactory({ name: `Chat Gym A ${tag}` });
    const b = await createGymAsFactory({ name: `Chat Gym B ${tag}` });
    gymA = a.json.gym.id;
    gymB = b.json.gym.id;
    await call(admin, "POST", `/api/gyms/${gymA}/owner`, { email: `gym-Owner-${tag}@example.com` });
    await call(owner, "POST", "/api/gym/join", { code: a.json.gym.code });
    await call(m1, "POST", "/api/gym/join", { code: a.json.gym.code });
    await call(m2, "POST", "/api/gym/join", { code: a.json.gym.code });
    await call(other, "POST", "/api/gym/join", { code: b.json.gym.code });
  });

  it("members post and read; response carries display name only", async () => {
    const p = await call(m1, "POST", "/api/gym/chat", { text: "  Oss! <script>alert(1)</script>  " });
    expect(p.status).toBe(201);
    expect(p.json.message).toMatchObject({ text: "Oss! <script>alert(1)</script>", author: { name: "Mia", isMe: true } });
    const r = await call(m2, "GET", "/api/gym/chat");
    expect(r.status).toBe(200);
    expect(r.json.messages).toHaveLength(1);
    expect(r.json.messages[0].author).toEqual({ name: "Mia", isMe: false });
    expect(r.json.canModerate).toBe(false);
    const raw = JSON.stringify(r.json);
    for (const leak of ["@example.com", "weightKg", "dateOfBirth", "email", "userId"]) expect(raw).not.toContain(leak);
  });

  it("isolation: non-members and other gyms can neither read nor post", async () => {
    expect((await call(stranger, "GET", "/api/gym/chat")).status).toBe(404);
    expect((await call(stranger, "POST", "/api/gym/chat", { text: "hi" })).status).toBe(404);
    const o = await call(other, "GET", "/api/gym/chat");
    expect(o.status).toBe(200);
    expect(o.json.messages).toHaveLength(0);
    await call(other, "POST", "/api/gym/chat", { text: "from B" });
    const a = await call(m2, "GET", "/api/gym/chat");
    expect(a.json.messages.map((m: any) => m.text)).not.toContain("from B");
    // a member of B cannot delete A's message
    const id = a.json.messages[0].id;
    expect((await call(other, "DELETE", `/api/gym/chat/${id}`)).status).toBe(404);
    expect((await call(stranger, "DELETE", `/api/gym/chat/${id}`)).status).toBe(404);
  });

  it("rejects empty, whitespace-only and over-long text; strips control chars", async () => {
    expect((await call(m2, "POST", "/api/gym/chat", { text: "   " })).json.code).toBe("EMPTY");
    expect((await call(m2, "POST", "/api/gym/chat", {})).status).toBe(400);
    expect((await call(m2, "POST", "/api/gym/chat", { text: 5 })).status).toBe(400);
    expect((await call(m2, "POST", "/api/gym/chat", { text: "x".repeat(1001) })).json.code).toBe("TOO_LONG");
    const ok = await call(m2, "POST", "/api/gym/chat", { text: "x".repeat(1000) });
    expect(ok.status).toBe(201);
    await sleep(1100);
    const ctl = await call(m2, "POST", "/api/gym/chat", { text: "a\u0000b\u0007c\nd" });
    expect(ctl.json.message.text).toBe("abc\nd");
  });

  it("rate limit: 1/sec, then 30/min", async () => {
    const u = await mk("Spam");
    await call(u, "POST", "/api/gym/join", { code: (await db.select().from(gymClubsTable).where(eq(gymClubsTable.id, gymA)))[0]!.code });
    expect((await call(u, "POST", "/api/gym/chat", { text: "1" })).status).toBe(201);
    const fast = await call(u, "POST", "/api/gym/chat", { text: "2" });
    expect(fast.status).toBe(429);
    expect(fast.json.code).toBe("RATE_LIMITED");
    let ok = 1;
    let limited = false;
    for (let i = 0; i < 32 && !limited; i++) {
      await sleep(1050);
      const r = await call(u, "POST", "/api/gym/chat", { text: `m${i}` });
      if (r.status === 201) ok++;
      else limited = r.status === 429;
    }
    expect(limited).toBe(true);
    expect(ok).toBeLessThanOrEqual(30);
  }, 60_000);

  it("poll with ?after= returns only newer messages, oldest first; paging with ?before=", async () => {
    const all = (await call(m1, "GET", "/api/gym/chat?limit=100")).json.messages;
    const lastId = all[all.length - 1].id;
    await sleep(1100);
    await call(owner, "POST", "/api/gym/chat", { text: "new one" });
    const poll = await call(m1, "GET", `/api/gym/chat?after=${lastId}`);
    expect(poll.json.messages.map((m: any) => m.text)).toEqual(["new one"]);
    expect((await call(m1, "GET", `/api/gym/chat?after=${poll.json.messages[0].id}`)).json.messages).toHaveLength(0);
    const page = await call(m1, "GET", "/api/gym/chat?limit=2");
    expect(page.json.messages).toHaveLength(2);
    expect(page.json.hasMore).toBe(true);
    const ids = page.json.messages.map((m: any) => m.id);
    expect(ids[0]).toBeLessThan(ids[1]);
    const older = await call(m1, "GET", `/api/gym/chat?limit=2&before=${ids[0]}`);
    expect(older.json.messages.every((m: any) => m.id < ids[0])).toBe(true);
    expect((await call(m1, "GET", "/api/gym/chat?after=99999999999999")).status).toBe(200);
  });

  it("delete: author, gym owner and site admin can; another member cannot", async () => {
    const mk1 = async (u: U, text: string) => {
      await sleep(1100);
      return (await call(u, "POST", "/api/gym/chat", { text })).json.message.id as number;
    };
    const mine = await mk1(m1, "mine");
    const theirs = await mk1(m1, "to-moderate");
    const adminKill = await mk1(m1, "admin-kill");
    expect((await call(m2, "DELETE", `/api/gym/chat/${mine}`)).status).toBe(404); // other member: no
    expect((await call(m1, "DELETE", `/api/gym/chat/${mine}`)).status).toBe(200); // author
    expect((await call(owner, "DELETE", `/api/gym/chat/${theirs}`)).status).toBe(200); // owner
    expect((await call(admin, "DELETE", `/api/gym/chat/${adminKill}`)).status).toBe(200); // site admin (not a member)
    expect((await call(admin, "DELETE", `/api/gym/chat/${adminKill}`)).status).toBe(404); // already gone
    const left = (await call(owner, "GET", "/api/gym/chat?limit=100")).json;
    expect(left.canModerate).toBe(true);
    const texts = left.messages.map((m: any) => m.text);
    for (const t of ["mine", "to-moderate", "admin-kill"]) expect(texts).not.toContain(t);
    expect((await call(m1, "DELETE", "/api/gym/chat/abc")).status).toBe(404);
  });

  it("leaving the gym removes read/post access", async () => {
    await call(m2, "POST", "/api/gym/leave");
    expect((await call(m2, "GET", "/api/gym/chat")).status).toBe(404);
    expect((await call(m2, "POST", "/api/gym/chat", { text: "ghost" })).status).toBe(404);
  });
});

describe("any user can create a gym", () => {
  const made: number[] = [];
  const mkJunior = async (name: string) => {
    const u = await mk(name);
    await db.update(usersTable).set({ isJunior: true }).where(eq(usersTable.id, u.id));
    return u;
  };

  it("non-admin creates: owner, auto-joined, 6-digit code, default branding, canManage", async () => {
    const u = await mk("Creator1", { gymText: "Old free text gym" });
    const r = await call(u, "POST", "/api/gyms", { name: `  Fresh   Gym ${tag}  ` });
    expect(r.status).toBe(201);
    made.push(r.json.gym.id);
    expect(r.json.gym.name).toBe(`Fresh Gym ${tag}`);
    expect(r.json.gym.code).toMatch(/^[1-9]\d{5}$/);
    expect(r.json.codeDisplay).toMatch(/^\d{3} \d{3}$/);
    expect(r.json.gym.canManage).toBe(true);
    expect(r.json.gym.primaryColor).toBe("#D93A2B");
    expect(r.json.gym.memberCount).toBe(1);
    const [f] = await db.select().from(fightersTable).where(eq(fightersTable.id, u.fighterId));
    expect(f!.gymId).toBe(r.json.gym.id);
    expect(f!.gym).toBe(`Fresh Gym ${tag}`);
    const mine = await call(u, "GET", "/api/gym");
    expect(mine.json.gym.id).toBe(r.json.gym.id);
    const [g] = await db.select().from(gymClubsTable).where(eq(gymClubsTable.id, r.json.gym.id));
    expect(g!.ownerUserId).toBe(u.id);
  });

  it("creating switches the creator away from the gym they were in", async () => {
    const owner = await mk("OwnerSw");
    const g1 = await call(owner, "POST", "/api/gyms", { name: `Switch From ${tag}` });
    made.push(g1.json.gym.id);
    const u = await mk("Switcher");
    expect((await call(u, "POST", "/api/gym/join", { code: g1.json.gym.code })).status).toBe(200);
    const g2 = await call(u, "POST", "/api/gyms", { name: `Switch To ${tag}` });
    expect(g2.status).toBe(201);
    made.push(g2.json.gym.id);
    expect((await call(u, "GET", "/api/gym")).json.gym.id).toBe(g2.json.gym.id);
  });

  it("rejects bad names and bad colours", async () => {
    const u = await mk("BadNames");
    for (const name of ["", "   ", "!!!", "--", "a", "ab", "x".repeat(51), 42, null]) {
      const r = await call(u, "POST", "/api/gyms", { name });
      expect(r.status, JSON.stringify(name)).toBe(400);
    }
    expect((await call(u, "POST", "/api/gyms", { name: `Good Name ${tag}`, primaryColor: "red" })).status).toBe(400);
    expect((await call(u, "POST", "/api/gyms", { name: `Good Name ${tag}`, tagline: "t".repeat(121) })).status).toBe(400);
  });

  it("duplicate name is 409, case-insensitive and trimmed", async () => {
    const a = await mk("DupA");
    const b = await mk("DupB");
    const r = await call(a, "POST", "/api/gyms", { name: `Dupe Gym ${tag}` });
    expect(r.status).toBe(201);
    made.push(r.json.gym.id);
    const d = await call(b, "POST", "/api/gyms", { name: `  dUPE   gym ${tag} ` });
    expect(d.status).toBe(409);
    expect(d.json.code).toBe("NAME_TAKEN");
    // the failed attempt left b untouched
    expect((await call(b, "GET", "/api/gym")).json.gym).toBeNull();
  });

  it("non-Latin names work and still dedupe", async () => {
    const a = await mk("ThaiA");
    const b = await mk("ThaiB");
    const name = `ยิมมวยไทย${tag}`;
    const r = await call(a, "POST", "/api/gyms", { name });
    expect(r.status).toBe(201);
    made.push(r.json.gym.id);
    expect((await call(b, "POST", "/api/gyms", { name })).status).toBe(409);
  });

  it("a second gym by the same owner is 409 ALREADY_OWNER and creates nothing", async () => {
    const u = await mk("Twice");
    const r = await call(u, "POST", "/api/gyms", { name: `Twice One ${tag}` });
    expect(r.status).toBe(201);
    made.push(r.json.gym.id);
    const r2 = await call(u, "POST", "/api/gyms", { name: `Twice Two ${tag}` });
    expect(r2.status).toBe(409);
    expect(r2.json.code).toBe("ALREADY_OWNER");
    const owned = await db.select().from(gymClubsTable).where(eq(gymClubsTable.ownerUserId, u.id));
    expect(owned).toHaveLength(1);
  });

  it("concurrent creates by one user: exactly one wins", async () => {
    const u = await mk("Racer");
    const rs = await Promise.all([1, 2, 3].map((i) => call(u, "POST", "/api/gyms", { name: `Race Gym ${i} ${tag}` })));
    const ok = rs.filter((r) => r.status === 201);
    expect(ok).toHaveLength(1);
    made.push(ok[0]!.json.gym.id);
    expect(rs.filter((r) => r.status === 409)).toHaveLength(2);
    expect(await db.select().from(gymClubsTable).where(eq(gymClubsTable.ownerUserId, u.id))).toHaveLength(1);
  });

  it("junior accounts are blocked", async () => {
    const j = await mkJunior("KidGym");
    const r = await call(j, "POST", "/api/gyms", { name: `Kid Gym ${tag}` });
    expect(r.status).toBe(403);
    expect(await db.select().from(gymClubsTable).where(eq(gymClubsTable.ownerUserId, j.id))).toHaveLength(0);
  });

  it("rate limit: 3 creation attempts per hour per user, then 429", async () => {
    const u = await mk("Spammer");
    // invalid names do not consume the budget
    expect((await call(u, "POST", "/api/gyms", { name: "!!" })).status).toBe(400);
    const first = await call(u, "POST", "/api/gyms", { name: `Spam One ${tag}` });
    expect(first.status).toBe(201);
    made.push(first.json.gym.id);
    expect((await call(u, "POST", "/api/gyms", { name: `Spam Two ${tag}` })).status).toBe(409);
    expect((await call(u, "POST", "/api/gyms", { name: `Spam Three ${tag}` })).status).toBe(409);
    const r = await call(u, "POST", "/api/gyms", { name: `Spam Four ${tag}` });
    expect(r.status).toBe(429);
    expect(r.json.code).toBe("RATE_LIMITED");
  });

  it("owner can rename (dupe 409), rotate code, upload logo, list and remove members, delete messages; not delete the gym", async () => {
    const owner = await mk("OwnerPerm");
    const m1 = await mk("Member1");
    const other = await mk("OtherOwner");
    const g = await call(owner, "POST", "/api/gyms", { name: `Owner Perm ${tag}` });
    const o2 = await call(other, "POST", "/api/gyms", { name: `Other Perm ${tag}` });
    made.push(g.json.gym.id, o2.json.gym.id);
    const id = g.json.gym.id;
    expect((await call(m1, "POST", "/api/gym/join", { code: g.json.gym.code })).status).toBe(200);
    expect((await call(owner, "PATCH", `/api/gyms/${id}`, { name: `other perm ${tag}` })).status).toBe(409);
    expect((await call(owner, "PATCH", `/api/gyms/${id}`, { name: "??" })).status).toBe(400);
    const ren = await call(owner, "PATCH", `/api/gyms/${id}`, { name: `Owner Perm Renamed ${tag}`, tagline: "Osss" });
    expect(ren.status).toBe(200);
    expect((await call(owner, "POST", `/api/gyms/${id}/rotate-code`)).status).toBe(200);
    expect((await call(owner, "POST", `/api/gyms/${id}/logo`, { mimeType: "image/png", filename: "l.png", dataBase64: PNG })).status).toBe(200);
    // members
    const list = await call(owner, "GET", `/api/gyms/${id}/members`);
    expect(list.json.members.map((x: any) => x.name).sort()).toEqual(["Member1", "OwnerPerm"]);
    expect(JSON.stringify(list.json)).not.toMatch(/@|email/);
    expect((await call(m1, "GET", `/api/gyms/${id}/members`)).status).toBe(404);
    // chat moderation
    const msg = await call(m1, "POST", "/api/gym/chat", { text: "hello" });
    expect((await call(owner, "DELETE", `/api/gym/chat/${msg.json.message.id}`)).status).toBe(200);
    // remove member
    expect((await call(other, "DELETE", `/api/gyms/${id}/members/${m1.fighterId}`)).status).toBe(404);
    expect((await call(owner, "DELETE", `/api/gyms/${id}/members/${m1.fighterId}`)).status).toBe(200);
    expect((await call(m1, "GET", "/api/gym")).json.gym).toBeNull();
    expect((await call(owner, "DELETE", `/api/gyms/${id}/members/${m1.fighterId}`)).status).toBe(404);
    // owner may not delete the gym
    expect((await call(owner, "DELETE", `/api/gyms/${id}`)).status).toBe(403);
  });

  it("site admin: delete gym nulls members' gym, removes chat, keeps fighters; non-admin 403; unknown 404", async () => {
    const admin = await mk("DelAdmin", { admin: true });
    const owner = await mk("DelOwner");
    const m = await mk("DelMember");
    const g = await call(owner, "POST", "/api/gyms", { name: `Doomed Gym ${tag}` });
    const id = g.json.gym.id;
    await call(m, "POST", "/api/gym/join", { code: g.json.gym.code });
    await call(m, "POST", "/api/gym/chat", { text: "bye" });
    expect((await call(owner, "DELETE", `/api/gyms/${id}`)).status).toBe(403);
    expect((await call(m, "DELETE", `/api/gyms/${id}`)).status).toBe(403);
    expect((await call(admin, "DELETE", "/api/gyms/99999999")).status).toBe(404);
    expect((await call(admin, "DELETE", `/api/gyms/${id}`)).status).toBe(200);
    expect(await db.select().from(gymClubsTable).where(eq(gymClubsTable.id, id))).toHaveLength(0);
    expect(await db.select().from(gymChatMessagesTable).where(eq(gymChatMessagesTable.gymId, id))).toHaveLength(0);
    for (const u of [owner, m]) {
      const [f] = await db.select().from(fightersTable).where(eq(fightersTable.id, u.fighterId));
      expect(f).toBeTruthy();
      expect(f!.gymId).toBeNull();
      expect(f!.gym).toBe("");
    }
    // owner is free to create again afterwards
    const again = await call(owner, "POST", "/api/gyms", { name: `Doomed Gym ${tag}` });
    expect(again.status).toBe(201);
    made.push(again.json.gym.id);
  });

  it("site admin can rename any gym", async () => {
    const admin = await mk("RenAdmin", { admin: true });
    const owner = await mk("RenOwner");
    const g = await call(owner, "POST", "/api/gyms", { name: `Before Rename ${tag}` });
    made.push(g.json.gym.id);
    const r = await call(admin, "PATCH", `/api/gyms/${g.json.gym.id}`, { name: `After Rename ${tag}` });
    expect(r.status).toBe(200);
    expect(r.json.gym.name).toBe(`After Rename ${tag}`);
  });
});
