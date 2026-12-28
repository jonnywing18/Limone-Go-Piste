"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { OnboardingForm, type OnboardingValues } from "@/components/onboarding/OnboardingForm";
import { useLeaveDemo } from "@/hooks/useLeaveDemo";
import { useSession } from "@/hooks/SessionProvider";
import { useCountdown } from "@/hooks/useCountdown";
import { REGIONS } from "@/lib/config/regions";
import { isGroupActive } from "@/lib/groups/rules";
import type { GroupPreview } from "@/lib/backend/types";

export default function JoinWithCodePage() {
  const params = useParams<{ code: string }>();
  const code = (params.code ?? "").toUpperCase();
  const router = useRouter();
  const { previewGroup, joinGroup } = useSession();
  useLeaveDemo();
  const [preview, setPreview] = useState<GroupPreview | null | "loading">("loading");
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const countdown = useCountdown(preview && preview !== "loading" ? preview.expiresAtMs : null);

  useEffect(() => {
    let cancelled = false;
    previewGroup(code).then((result) => {
      if (!cancelled) setPreview(result);
    }).catch((e) => {
      if (!cancelled) setProblem(e instanceof Error ? e.message : "Couldn't look up that group.");
    });
    return () => {
      cancelled = true;
    };
  }, [code, previewGroup, attempt]);

  async function handleSubmit(values: OnboardingValues) {
    await joinGroup(code, {
      displayName: values.displayName,
      ability: values.ability,
      defaultRegion: values.defaultRegion,
      markerColor: values.markerColor,
      role: values.asViewer ? "viewer" : "participant",
    });
    router.push("/map");
  }

  if (problem) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-snow-muted">{problem}</p>
        <button className="touch-target text-sm font-semibold text-accent" onClick={() => { setProblem(null); setAttempt((n) => n + 1); }}>Try again</button>
      </main>
    );
  }

  if (preview === "loading") {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6 text-center">
        <p className="text-snow-muted">Looking up group {code}. The first visit of the day can take a minute.</p>
      </main>
    );
  }

  if (!preview) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-bold">Invite not found or expired</h1>
        <p className="text-sm text-snow-muted">
          This invite code isn&apos;t valid any more. Ask your friend for a fresh link or code.
        </p>
        <Link href="/join" className="text-sm font-semibold text-accent">
          Try a different code
        </Link>
      </main>
    );
  }

  if (!isGroupActive(preview)) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-bold">This group has ended</h1>
        <p className="text-sm text-snow-muted">
          {preview.hostDisplayName}&apos;s ski group session is no longer active.
        </p>
        <Link href="/" className="text-sm font-semibold text-accent">
          Back to GoPiste
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pb-10 pt-8">
      <Link href="/" className="text-sm text-snow-muted">
        ← Back
      </Link>
      <div className="rounded-lg border border-border-strong bg-surface-raised p-4">
        <p className="text-xs uppercase tracking-wide text-snow-muted">Invited by</p>
        <p className="text-lg font-bold">{preview.hostDisplayName}</p>
        <p className="mt-1 text-sm text-snow-muted">
          {preview.memberCount} skier{preview.memberCount === 1 ? "" : "s"} · {REGIONS[preview.regionScope].label} ·{" "}
          {countdown.label}
        </p>
      </div>
      <p className="text-sm leading-relaxed text-snow-muted">
        Joining shares your live location with this group only. You can stop sharing any time from the map, or
        join as a viewer to just watch.
      </p>
      <OnboardingForm mode="join" submitLabel="Join group" onSubmit={handleSubmit} />
    </main>
  );
}
