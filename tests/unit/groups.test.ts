import { describe, expect, it } from "vitest";
import { isGroupActive, isGroupJoinable, isValidInviteCodeFormat } from "@/lib/groups/rules";
import { GROUP_LIMITS } from "@/lib/config/limits";

describe("isGroupActive (session expiry)", () => {
  const now = Date.now();

  it("is active when not ended and not yet expired", () => {
    expect(isGroupActive({ expiresAtMs: now + 60_000, endedAtMs: null }, now)).toBe(true);
  });

  it("is inactive once past the expiry timestamp", () => {
    expect(isGroupActive({ expiresAtMs: now - 1, endedAtMs: null }, now)).toBe(false);
  });

  it("is inactive once ended early, even if not yet expired", () => {
    expect(isGroupActive({ expiresAtMs: now + 60_000, endedAtMs: now - 1 }, now)).toBe(false);
  });

  it("treats the exact expiry instant as expired (server enforces >, not >=)", () => {
    expect(isGroupActive({ expiresAtMs: now, endedAtMs: null }, now)).toBe(false);
  });
});

describe("isGroupJoinable", () => {
  const now = Date.now();
  const activeGroup = { expiresAtMs: now + 60_000, endedAtMs: null };

  it("allows joining an active group under the member cap", () => {
    expect(isGroupJoinable(activeGroup, 5, now)).toBe(true);
  });

  it("rejects joining a full group", () => {
    expect(isGroupJoinable(activeGroup, GROUP_LIMITS.maxMembers, now)).toBe(false);
  });

  it("rejects joining an expired group even under the member cap", () => {
    expect(isGroupJoinable({ expiresAtMs: now - 1, endedAtMs: null }, 1, now)).toBe(false);
  });
});

describe("isValidInviteCodeFormat", () => {
  it("accepts a well-formed 6-character code", () => {
    expect(isValidInviteCodeFormat("AB23CD")).toBe(true);
  });

  it("rejects codes of the wrong length", () => {
    expect(isValidInviteCodeFormat("AB23C")).toBe(false);
    expect(isValidInviteCodeFormat("AB23CDE")).toBe(false);
  });

  it("rejects ambiguous characters excluded from the alphabet (0, O, 1, I)", () => {
    expect(isValidInviteCodeFormat("AB01CD")).toBe(false);
    expect(isValidInviteCodeFormat("ABOICD")).toBe(false);
  });

  it("is case-insensitive", () => {
    expect(isValidInviteCodeFormat("ab23cd")).toBe(true);
  });
});
