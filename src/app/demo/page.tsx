"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { useSession } from "@/hooks/SessionProvider";
import { demoSimulator } from "@/lib/demo/simulator";
import { SIMULATED_SKIERS } from "@/lib/demo/simulatedSkiers";
import { FEATURED_REGION_IDS, REGIONS } from "@/lib/config/regions";
import type { RegionId } from "@/lib/config/regions";

export default function DemoControlPanel() {
  const { backend, userId, group, endGroup, setPrivacyRadius, members } = useSession();
  const [selectedSkier, setSelectedSkier] = useState(SIMULATED_SKIERS[0].id);
  const [speed, setSpeed] = useState(1);

  if (backend.mode !== "demo") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-bold">Demo controls unavailable</h1>
        <p className="text-sm text-snow-muted">
          You&apos;re in a real group. Use &quot;Try the demo&quot; on the home screen to explore with simulated skiers.
        </p>
        <Link href="/" className="text-sm font-semibold text-accent">
          Back home
        </Link>
      </main>
    );
  }

  const selfMember = members.find((m) => m.userId === userId);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-6 px-4 pb-10 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Demo / developer controls</h1>
        <Link href="/map" className="text-sm text-snow-muted">
          Back to map
        </Link>
      </div>
      <p className="text-xs text-snow-faint">
        Not part of the pilot-tester UI — reach this via /demo or ?demoControls=true for QA and demonstrations.
      </p>

      <section className="rounded-lg border border-border-strong bg-surface-raised p-4">
        <h2 className="text-sm font-semibold">Simulator playback</h2>
        <div className="mt-2 flex gap-2">
          <Button size="md" variant="secondary" onClick={() => demoSimulator.resume()}>
            Start
          </Button>
          <Button size="md" variant="secondary" onClick={() => demoSimulator.pause()}>
            Pause
          </Button>
        </div>
        <div className="mt-3 flex gap-2">
          {[1, 4, 20].map((mult) => (
            <Button
              key={mult}
              size="md"
              variant={speed === mult ? "primary" : "secondary"}
              onClick={() => {
                setSpeed(mult);
                demoSimulator.setSpeedMultiplier(mult);
              }}
            >
              {mult}×
            </Button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border-strong bg-surface-raised p-4">
        <h2 className="text-sm font-semibold">Target skier</h2>
        <select
          value={selectedSkier}
          onChange={(e) => setSelectedSkier(e.target.value)}
          className="mt-2 h-12 w-full rounded-lg border border-border-strong bg-surface-overlay px-3"
        >
          {SIMULATED_SKIERS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.displayName}
            </option>
          ))}
        </select>

        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="md" variant="secondary" onClick={() => demoSimulator.setPresenceOverride(selectedSkier, "stale")}>
            Make stale
          </Button>
          <Button size="md" variant="secondary" onClick={() => demoSimulator.setPresenceOverride(selectedSkier, "offline")}>
            Make offline
          </Button>
          <Button size="md" variant="secondary" onClick={() => demoSimulator.setPresenceOverride(selectedSkier, null)}>
            Clear override
          </Button>
          <Button size="md" variant="secondary" onClick={() => demoSimulator.triggerPoorAccuracy(selectedSkier)}>
            Poor GPS accuracy
          </Button>
          <Button size="md" variant="secondary" onClick={() => demoSimulator.triggerImpossibleJump(selectedSkier)}>
            Impossible GPS jump
          </Button>
        </div>

        <p className="mb-1 mt-3 text-xs font-semibold text-snow-muted">Move to region</p>
        <div className="flex flex-wrap gap-2">
          {FEATURED_REGION_IDS.map((region: RegionId) => (
            <Button key={region} size="md" variant="secondary" onClick={() => demoSimulator.moveSkierToRegion(selectedSkier, region)}>
              {REGIONS[region].shortLabel}
            </Button>
          ))}
        </div>
      </section>

      <section className="rounded-lg border border-border-strong bg-surface-raised p-4">
        <h2 className="text-sm font-semibold">You</h2>
        <div className="mt-2 flex gap-2">
          <Button size="md" variant="secondary" onClick={() => userId && demoSimulator.setSelfSource(userId, "simulated")}>
            Simulate my movement
          </Button>
          <Button size="md" variant="secondary" onClick={() => userId && demoSimulator.setSelfSource(userId, "device")}>
            Use my real device
          </Button>
        </div>
        <div className="mt-3 flex gap-2">
          <Button
            size="md"
            variant={(selfMember?.privacyRadiusMetres ?? 0) === 0 ? "primary" : "secondary"}
            onClick={() => setPrivacyRadius(0)}
          >
            Privacy: exact
          </Button>
          <Button
            size="md"
            variant={(selfMember?.privacyRadiusMetres ?? 0) === 50 ? "primary" : "secondary"}
            onClick={() => setPrivacyRadius(50)}
          >
            Privacy: ~50m
          </Button>
        </div>
      </section>

      <section className="rounded-lg border border-danger/40 bg-danger/5 p-4">
        <h2 className="text-sm font-semibold text-danger">Group</h2>
        <p className="mt-1 text-xs text-snow-muted">
          {group ? `Expires ${new Date(group.expiresAtMs).toLocaleTimeString()}` : "No active group yet."}
        </p>
        <Button size="md" variant="danger" className="mt-2" onClick={() => endGroup()}>
          Expire group now
        </Button>
      </section>

      <section className="rounded-lg border border-border-strong bg-surface-raised p-4 text-xs text-snow-muted">
        <p>
          To test routing between sectors: select <strong>Priya</strong> above (she loops Pancani → Quota 1400 → Limonetto), open her friend card from the map, and choose &quot;Route to friend&quot;.
        </p>
      </section>
    </main>
  );
}
