import { beforeEach, describe, expect, it } from "vitest";
import { GroupError, GroupStore } from "@/server/groupStore";

const person = (displayName: string) => ({ displayName, ability: "intermediate", markerColor: "#38BDF8", defaultRegion: "full" });
const here = { latitude: 44.17, longitude: 7.58, altitudeMetres: 1700, altitudeSource: "device" as const, accuracyMetres: 8, ageMs: 0 };
let now = 0, store: GroupStore, host: ReturnType<GroupStore["create"]>, friend: ReturnType<GroupStore["join"]>;
const fails = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as GroupError).code; } return "allowed"; };

beforeEach(() => {
  now = 1_800_000_000_000;
  store = new GroupStore("secret", () => now);
  host = store.create(person("Jonny"), "Limone", "full", 12);
  friend = store.join(host.inviteCode, person("Sam"), "participant", "ip");
});

describe("sharing", () => {
  it("shows friends to each other", () => {
    store.updateLocation(friend.token, here);
    expect(store.state(host.token).locations.map((l) => l.userId)).toEqual([friend.userId]);
  });
  it("deletes the position on stop, and refuses any more", () => {
    store.updateLocation(friend.token, here);
    store.setSharing(friend.token, false);
    expect(store.state(host.token).locations).toEqual([]);
    expect(fails(() => store.updateLocation(friend.token, here, true))).toBe("sharing_off");
    expect(store.state(host.token).locations).toEqual([]);
  });
  it("ignores late positions and nonsense", () => {
    store.updateLocation(friend.token, here);
    store.updateLocation(friend.token, { ...here, latitude: 44.18, ageMs: 60_000 });
    expect(store.state(host.token).locations[0].latitude).toBe(44.17);
    expect(fails(() => store.updateLocation(friend.token, { ...here, latitude: Number.NaN }))).toBe("bad_location");
  });
  it("never passes off an old position as live", () => {
    expect(fails(() => store.updateLocation(friend.token, { ...here, ageMs: 11 * 60_000 }))).toBe("too_old");
    store.updateLocation(friend.token, { ...here, ageMs: 5 * 60_000 });
    expect(now - store.state(host.token).locations[0].updatedAtMs).toBe(5 * 60_000);
  });
  it("viewers don't share", () => {
    const v = store.join(host.inviteCode, person("Gran"), "viewer", "ip");
    expect(fails(() => store.updateLocation(v.token, here))).toBe("sharing_off");
  });
});

describe("who gets in", () => {
  it("needs the code, a real pass, and only its own group", () => {
    expect(fails(() => store.join("AAAAAA", person("X"), "participant", "ip2"))).toBe("invite_not_found");
    expect(fails(() => store.state("made.up"))).toBe("bad_pass");
    const [body, sig] = friend.token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), uid: host.userId, role: "host" })).toString("base64url");
    expect(fails(() => store.end(`${forged}.${sig}`))).toBe("bad_pass");
    const other = store.create(person("Stranger"), "Other", "full", 12);
    store.updateLocation(friend.token, here);
    expect(store.state(other.token).locations).toEqual([]);
  });
  it("keeps removed people out, and only the host can remove or end", () => {
    expect(fails(() => store.remove(friend.token, host.userId))).toBe("not_host");
    expect(fails(() => store.end(friend.token))).toBe("not_host");
    store.updateLocation(friend.token, here);
    store.remove(host.token, friend.userId);
    expect(fails(() => store.state(friend.token))).toBe("removed");
    expect(store.state(host.token).locations).toEqual([]);
  });
  it("previews without giving away ids or positions", () => {
    const p = store.preview(host.inviteCode, "ip")!;
    expect(p.hostDisplayName).toBe("Jonny");
    expect(JSON.stringify(p)).not.toContain(host.groupId);
  });
  it("stops code guessing", () => {
    for (let i = 0; i < 25; i++) store.preview("AAAAAA", "guesser");
    expect(fails(() => store.preview(host.inviteCode, "guesser"))).toBe("slow_down");
    expect(fails(() => store.preview(host.inviteCode, "someone else"))).toBe("allowed");
  });
  it("opening the invite twice on one phone doesn't make two of you", () => {
    const again = store.join(host.inviteCode, person("Sammy"), "participant", "ip", friend.token);
    expect(again.userId).toBe(friend.userId);
    expect(store.state(host.token).members.map((m) => m.displayName)).toEqual(["Jonny", "Sammy"]);
  });
});

describe("endings and restarts", () => {
  it("erases everything on end and on expiry", () => {
    store.updateLocation(friend.token, here);
    store.end(host.token);
    expect(fails(() => store.state(friend.token))).toBe("group_ended");
    expect(store.preview(host.inviteCode, "ip")).toBeNull();
    const g = store.create(person("A"), "B", "full", 1);
    now += 3600_001;
    expect(fails(() => store.state(g.token))).toBe("group_ended");
    expect(store.preview(g.inviteCode, "ip")).toBeNull();
  });
  it("rebuilds the group after a server restart, with sharing as each phone left it", () => {
    const fresh = new GroupStore("secret", () => now);
    fresh.state(friend.token, false);
    const s = fresh.state(host.token, true);
    expect(s.members).toHaveLength(2);
    expect(s.group.inviteCode).toBe(host.inviteCode);
    expect(fails(() => fresh.updateLocation(friend.token, here))).toBe("sharing_off");
    expect(fails(() => fresh.updateLocation(host.token, here))).toBe("allowed");
    expect(fails(() => new GroupStore("different", () => now).state(host.token))).toBe("bad_pass");
  });
});
