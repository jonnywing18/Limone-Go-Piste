"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { OnboardingForm, type OnboardingValues } from "@/components/onboarding/OnboardingForm";
import { useLeaveDemo } from "@/hooks/useLeaveDemo";
import { useSession } from "@/hooks/SessionProvider";

function StartPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { startGroup } = useSession();
  useLeaveDemo(searchParams.get("demo") !== "1");
  const [autoStarting, setAutoStarting] = useState(searchParams.get("demo") === "1");

  useEffect(() => {
    if (searchParams.get("demo") !== "1") return;
    let cancelled = false;
    (async () => {
      await startGroup({
        groupName: "Demo group",
        regionScope: "full",
        displayName: "You",
        ability: "intermediate",
        defaultRegion: "full",
        markerColor: "#FF7A29",
      });
      if (!cancelled) router.push("/map");
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSubmit(values: OnboardingValues) {
    await startGroup({
      groupName: `${values.displayName}'s Limone group`,
      regionScope: values.defaultRegion,
      durationHours: values.durationHours,
      displayName: values.displayName,
      ability: values.ability,
      defaultRegion: values.defaultRegion,
      markerColor: values.markerColor,
    });
    router.push("/map");
  }

  if (autoStarting) {
    return (
      <main className="flex min-h-dvh items-center justify-center px-6">
        <p className="text-snow-muted">Setting up your demo group…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-6 pb-10 pt-8">
      <Link href="/" className="text-sm text-snow-muted">
        ← Back
      </Link>
      <div>
        <h1 className="text-2xl font-bold">Start a ski group</h1>
        <p className="mt-1 text-sm text-snow-muted">
          You&apos;ll become the host. You can end the group early at any time, which deletes everyone&apos;s positions.
        </p>
      </div>
      <OnboardingForm
        mode="start"
        submitLabel="Create group"
        onSubmit={(values) => {
          setAutoStarting(false);
          return handleSubmit(values);
        }}
      />
    </main>
  );
}

export default function StartPage() {
  return (
    <Suspense>
      <StartPageInner />
    </Suspense>
  );
}
