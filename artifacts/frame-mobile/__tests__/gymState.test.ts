import { describe, expect, it } from "vitest";
import { gymRouteFor, myGymState, type Gym } from "../lib/gym";
import { roleGymAction, type JuniorMe } from "../lib/junior";

const gym = { id: 1, name: "Carlson Gracie Thalang Phuket" } as Gym;

describe("myGymState: only real server data means 'no gym'", () => {
  it("a disabled/pending query (auth still settling) is loading, not 'no gym'", () => {
    expect(myGymState({ isPending: true, isError: false, data: undefined }).status).toBe("loading");
  });
  it("a failed request is an error, never 'no gym' (which would show the code entry again)", () => {
    expect(myGymState({ isPending: false, isError: true, data: undefined }).status).toBe("error");
    expect(gymRouteFor(myGymState({ isPending: false, isError: true, data: undefined }))).toBeNull();
  });
  it("keeps the last good answer when a background refetch fails", () => {
    const s = myGymState({ isPending: false, isError: true, data: { gym, membership: { role: "member", joinedAt: null, leaderboardVisible: true } } });
    expect(s).toMatchObject({ status: "member", id: 1, role: "member" });
  });
  it("server says no gym -> none -> join screen; in a gym -> gym page", () => {
    expect(gymRouteFor(myGymState({ isPending: false, isError: false, data: { gym: null } }))).toBe("/join-gym");
    expect(gymRouteFor(myGymState({ isPending: false, isError: false, data: { gym } }))).toBe("/gym");
  });
  it("role comes from the server's membership; older servers without it fall back to canManage", () => {
    expect(myGymState({ isPending: false, isError: false, data: { gym, membership: { role: "owner", joinedAt: null, leaderboardVisible: true } } })).toMatchObject({ role: "owner" });
    expect(myGymState({ isPending: false, isError: false, data: { gym: { ...gym, canManage: true } } })).toMatchObject({ role: "owner" });
    expect(myGymState({ isPending: false, isError: false, data: { gym } })).toMatchObject({ role: "member" });
  });
  it("the /junior/me club counts when /gym has not answered", () => {
    expect(myGymState({ isPending: true, isError: false, data: undefined }, { id: 1, name: "CG", role: "member" })).toMatchObject({ status: "member", id: 1 });
  });
});

const me = (over: Partial<JuniorMe>): JuniorMe => ({ roles: ["athlete", "coach"], activeRole: "coach", staff: [], children: [], parentEntitlement: false, ...over });

describe("roleGymAction: the Parent/Coach views see a code-gym membership", () => {
  it("coach who joined a gym by code is sent to that gym, not back to a code entry", () => {
    expect(roleGymAction(me({ club: { id: 1, name: "CG", role: "member" } }))).toEqual({ kind: "club", label: "Open CG", href: "/gym" });
  });
  it("junior staff rows still win for coaches", () => {
    expect(roleGymAction(me({ staff: [{ gymId: "u1", role: "coach", gymName: "Junior Gym" }], club: { id: 1, name: "CG", role: "member" } }))?.kind).toBe("staff");
  });
  it("no gym anywhere -> join; unknown (me not loaded) -> nothing", () => {
    expect(roleGymAction(me({ club: null }))).toEqual({ kind: "none", label: "Join a gym", href: "/join-gym" });
    expect(roleGymAction(me({}))).toEqual({ kind: "none", label: "Join a gym", href: "/join-gym" });
    expect(roleGymAction(undefined)).toBeNull();
  });
});

describe("myGymState: explicit server answer beats a stale /junior/me club", () => {
  it("GET /gym says null (just left) while a club is still cached -> none, not a stuck member", () => {
    const s = myGymState({ data: { gym: null }, isError: false, isPending: false }, { id: 1, name: "Carlson Gracie Thalang Phuket", role: "member" });
    expect(s.status).toBe("none");
  });
});
