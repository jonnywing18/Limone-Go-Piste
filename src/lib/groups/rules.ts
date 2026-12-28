import { GROUP_LIMITS } from "@/lib/config/limits";

export interface GroupExpiryInput {
  expiresAtMs: number;
  endedAtMs: number | null;
}

/** Server-side truth for whether a group can still accept live updates / new members. */
export function isGroupActive(group: GroupExpiryInput, nowMs: number = Date.now()): boolean {
  return group.endedAtMs == null && group.expiresAtMs > nowMs;
}

export function isGroupJoinable(
  group: GroupExpiryInput,
  currentMemberCount: number,
  nowMs: number = Date.now(),
  maxMembers: number = GROUP_LIMITS.maxMembers
): boolean {
  return isGroupActive(group, nowMs) && currentMemberCount < maxMembers;
}

/** Format check only (length + alphabet) — the real validity check is the server invite lookup. */
export function isValidInviteCodeFormat(code: string): boolean {
  if (code.length !== GROUP_LIMITS.inviteCodeLength) return false;
  const alphabet = new Set(GROUP_LIMITS.inviteCodeAlphabet.split(""));
  return code
    .toUpperCase()
    .split("")
    .every((char) => alphabet.has(char));
}
