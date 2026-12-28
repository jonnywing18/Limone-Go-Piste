"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BottomNav } from "@/components/nav/BottomNav";
import { Button } from "@/components/ui/Button";
import { StatusPill } from "@/components/ui/StatusPill";
import { InviteCard } from "@/components/group/InviteCard";
import { useSession } from "@/hooks/SessionProvider";
import { useCountdown } from "@/hooks/useCountdown";
import { freshnessState } from "@/lib/geo/freshness";
import { pois } from "@/lib/data/snapshot";

export default function GroupPage() {
  const router = useRouter();
  const { userId, initializing, profile, group, members, locations, leaveGroup, endGroup, removeMember, setPrivacyRadius } = useSession();
  const countdown = useCountdown(group?.expiresAtMs ?? null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!initializing && (!profile || !group)) router.replace("/");
  }, [initializing, profile, group, router]);

  if (initializing) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-snow-muted">Loading your group…</p>
      </main>
    );
  }

  if (!group) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-snow-muted">Redirecting…</p>
      </main>
    );
  }

  const isHost = group.hostUserId === userId;
  const meetingPoi = group.meetingPoiId ? pois.find((p) => p.id === group.meetingPoiId) : null;
  const selfMember = members.find((m) => m.userId === userId);

  async function handleLeave() {
    setBusy("leave");
    await leaveGroup();
    router.push("/");
  }

  async function handleEnd() {
    setBusy("end");
    await endGroup();
    setBusy(null);
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <header className="mb-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{group.name}</h1>
          <p className="text-sm text-snow-muted">{countdown.label}</p>
        </div>
        {group.endedAtMs ? (
          <span className="rounded-full bg-danger/20 px-3 py-1 text-xs font-semibold text-danger">Ended</span>
        ) : countdown.expired ? (
          <span className="rounded-full bg-danger/20 px-3 py-1 text-xs font-semibold text-danger">Expired</span>
        ) : (
          <span className="rounded-full bg-live/20 px-3 py-1 text-xs font-semibold text-live">Active</span>
        )}
      </header>

      <InviteCard inviteCode={group.inviteCode} />

      {meetingPoi && (
        <div className="mt-4 rounded-lg border border-accent/40 bg-accent/10 p-3">
          <p className="text-xs uppercase tracking-wide text-accent">Meeting point</p>
          <p className="font-semibold">{meetingPoi.name}</p>
        </div>
      )}

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-semibold text-snow-muted">
          Members ({members.length}/20)
        </h2>
        <ul className="flex flex-col gap-2">
          {members.map((member) => {
            const loc = locations.find((l) => l.userId === member.userId);
            const fresh = member.userId === userId ? "live" : loc ? freshnessState(loc.updatedAtMs) : "offline";
            return (
              <li key={member.userId} className="flex items-center gap-3 rounded-lg border border-border-strong bg-surface-raised p-3">
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-base"
                  style={{ backgroundColor: member.markerColor }}
                >
                  {member.displayName.slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {member.userId !== userId && loc ? <Link href={`/friend/${member.userId}`} className="underline underline-offset-2">{member.displayName}</Link> : member.displayName}
                    {member.userId === userId && " (you)"}
                    {member.userId === group.hostUserId && (
                      <span className="ml-2 rounded bg-surface-overlay px-1.5 py-0.5 text-[10px] uppercase text-snow-muted">
                        Host
                      </span>
                    )}
                  </p>
                  <p className="text-xs capitalize text-snow-muted">
                    {member.ability} · {member.role}
                    {!member.sharingEnabled && " · not sharing"}
                  </p>
                </div>
                <StatusPill state={fresh} />
                {isHost && member.userId !== userId && (
                  <button
                    type="button"
                    onClick={() => removeMember(member.userId)}
                    className="touch-target text-xs text-danger"
                    aria-label={`Remove ${member.displayName} from group`}
                  >
                    Remove
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-6 rounded-lg border border-border-strong bg-surface-raised p-4">
        <h2 className="text-sm font-semibold">Your privacy</h2>
        <p className="mt-1 text-xs text-snow-muted">
          Approximate position hides your exact spot within a rotating radius from other members.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            variant={(selfMember?.privacyRadiusMetres ?? 0) === 0 ? "primary" : "secondary"}
            size="md"
            onClick={() => setPrivacyRadius(0)}
          >
            Exact
          </Button>
          <Button
            variant={(selfMember?.privacyRadiusMetres ?? 0) === 50 ? "primary" : "secondary"}
            size="md"
            onClick={() => setPrivacyRadius(50)}
          >
            ~50m approximate
          </Button>
        </div>
      </section>

      <section className="mt-6 flex flex-col gap-2">
        {isHost ? (
          <Button variant="danger" onClick={handleEnd} disabled={busy === "end" || Boolean(group.endedAtMs)}>
            End group for everyone
          </Button>
        ) : (
          <Button variant="danger" onClick={handleLeave} disabled={busy === "leave"}>
            Leave group
          </Button>
        )}
      </section>

      <BottomNav />
    </main>
  );
}
