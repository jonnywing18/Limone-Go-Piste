"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";

export default function SettingsPage() {
  const router = useRouter();
  const { group, members, userId, setSharingEnabled, setPrivacyRadius, units, setUnits, batterySaver, setBatterySaver, keepAwake, setKeepAwake, screenHoldSupported, deleteMyData } = useSession();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const selfMember = members.find((m) => m.userId === userId);

  async function handleDelete() {
    await deleteMyData();
    router.push("/");
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Settings & privacy</h1>
        <Link href="/map" className="text-sm text-snow-muted">
          Done
        </Link>
      </div>

      {group && (
        <section className="rounded-lg border border-border-strong bg-surface-raised p-4">
          <h2 className="text-sm font-semibold">Location sharing</h2>
          <p className="mt-1 text-xs text-snow-muted">Stop sharing instantly without leaving the group.</p>
          <Button
            className="mt-3"
            variant={selfMember?.sharingEnabled ? "danger" : "primary"}
            onClick={() => setSharingEnabled(!(selfMember?.sharingEnabled ?? true))}
          >
            {selfMember?.sharingEnabled ? "Stop sharing" : "Resume sharing"}
          </Button>

          <h2 className="mt-5 text-sm font-semibold">Privacy radius</h2>
          <p className="mt-1 text-xs text-snow-muted">
            Approximate mode shows others a stable position within ~50m that rotates periodically, instead of
            your exact spot. Route accuracy for others routing to you will be reduced.
          </p>
          <div className="mt-2 flex gap-2">
            <Button variant={(selfMember?.privacyRadiusMetres ?? 0) === 0 ? "primary" : "secondary"} size="md" onClick={() => setPrivacyRadius(0)}>
              Exact
            </Button>
            <Button variant={(selfMember?.privacyRadiusMetres ?? 0) === 50 ? "primary" : "secondary"} size="md" onClick={() => setPrivacyRadius(50)}>
              ~50m approximate
            </Button>
          </div>
        </section>
      )}

      <section className="rounded-lg border border-border-strong bg-surface-raised p-4">
        <h2 className="text-sm font-semibold">Units</h2>
        <div className="mt-2 flex gap-2">
          <Button variant={units === "metric" ? "primary" : "secondary"} size="md" onClick={() => setUnits("metric")}>
            Metric (km, m)
          </Button>
          <Button variant={units === "imperial" ? "primary" : "secondary"} size="md" onClick={() => setUnits("imperial")}>
            Imperial (mi, ft)
          </Button>
        </div>

        <h2 className="mt-5 text-sm font-semibold">Keep screen on</h2>
        <p className="mt-1 text-xs text-snow-muted">
          {screenHoldSupported ? "Your friends can only see you move while GoPiste is on screen. This stops your phone locking itself." : "This browser can't keep the screen on. Set Auto-Lock to Never while you ski."}
        </p>
        {screenHoldSupported && (
          <Button className="mt-2" variant={keepAwake ? "primary" : "secondary"} size="md" onClick={() => setKeepAwake(!keepAwake)}>
            {keepAwake ? "On" : "Off"}
          </Button>
        )}

        <h2 className="mt-5 text-sm font-semibold">Battery saving</h2>
        <p className="mt-1 text-xs text-snow-muted">Update your location less often to save battery on long days.</p>
        <Button className="mt-2" variant={batterySaver ? "primary" : "secondary"} size="md" onClick={() => setBatterySaver(!batterySaver)}>
          {batterySaver ? "On" : "Off"}
        </Button>
      </section>

      <section className="rounded-lg border border-border-strong bg-surface-raised p-4 text-xs leading-relaxed text-snow-muted">
        <h2 className="text-sm font-semibold text-snow">Privacy summary</h2>
        <p className="mt-2">
          Only people in your group can see your position, and only your latest one. Your track for the day stays on
          this phone. When the group ends, everyone&apos;s positions are deleted. There are no analytics or adverts.
        </p>
      </section>

      <section className="rounded-lg border border-danger/40 bg-danger/5 p-4">
        <h2 className="text-sm font-semibold text-danger">Delete my data</h2>
        <p className="mt-1 text-xs text-snow-muted">
          Takes you out of the group and deletes your position, name and day&apos;s track. This can&apos;t be undone.
        </p>
        {!confirmingDelete ? (
          <Button variant="danger" size="md" className="mt-2" onClick={() => setConfirmingDelete(true)}>
            Delete my data
          </Button>
        ) : (
          <div className="mt-2 flex gap-2">
            <Button variant="danger" size="md" onClick={handleDelete}>
              Confirm delete
            </Button>
            <Button variant="secondary" size="md" onClick={() => setConfirmingDelete(false)}>
              Cancel
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
