"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { useGeolocationPermissionCopy } from "@/components/onboarding/permissionCopy";
import { MARKER_COLORS } from "@/lib/config/limits";
import { useSession } from "@/hooks/SessionProvider";
import type { Ability } from "@/types";
import type { RegionId } from "@/lib/config/regions";

const ABILITIES: { id: Ability; label: string; hint: string }[] = [
  { id: "beginner", label: "Beginner", hint: "Blue runs" },
  { id: "intermediate", label: "Intermediate", hint: "Blue & red runs" },
  { id: "advanced", label: "Advanced", hint: "Comfortable on red & black" },
  { id: "expert", label: "Expert", hint: "Anywhere on the mountain" },
];


const DURATIONS = [
  { hours: 12, label: "Today" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "A week" },
];

export interface OnboardingValues {
  displayName: string;
  ability: Ability;
  defaultRegion: RegionId;
  markerColor: string;
  asViewer: boolean;
  durationHours: number;
}

export function OnboardingForm({
  mode,
  submitLabel,
  onSubmit,
}: {
  mode: "start" | "join";
  submitLabel: string;
  onSubmit: (values: OnboardingValues) => Promise<void>;
}) {
  const { geolocation } = useSession();
  const permissionCopy = useGeolocationPermissionCopy(geolocation.status);
  const [displayName, setDisplayName] = useState("");
  const [ability, setAbility] = useState<Ability>("intermediate");
  const [durationHours, setDurationHours] = useState(12);
  const [markerColor, setMarkerColor] = useState(MARKER_COLORS[0]);
  const [asViewer, setAsViewer] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (displayName.trim().length === 0) {
      setError("Enter a display name so your friends recognise you on the map.");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({ displayName: displayName.trim(), ability, defaultRegion: "full", markerColor, asViewer, durationHours });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6">
      <div>
        <label htmlFor="displayName" className="mb-2 block text-sm font-semibold">
          Display name
        </label>
        <input
          id="displayName"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value.slice(0, 24))}
          placeholder="e.g. Alex"
          className="h-12 w-full rounded-lg border border-border-strong bg-surface-raised px-4 text-base text-snow placeholder:text-snow-faint focus:border-accent focus:outline-none"
          maxLength={24}
          autoComplete="off"
        />
      </div>

      <div>
        <span className="mb-2 block text-sm font-semibold">Ski ability</span>
        <div className="grid grid-cols-2 gap-2">
          {ABILITIES.map((a) => (
            <button
              type="button"
              key={a.id}
              onClick={() => setAbility(a.id)}
              aria-pressed={ability === a.id}
              className={`touch-target rounded-lg border px-3 py-2 text-left transition-colors ${
                ability === a.id ? "border-accent bg-accent/10" : "border-border-strong bg-surface-raised"
              }`}
            >
              <div className="text-sm font-semibold">{a.label}</div>
              <div className="text-xs text-snow-muted">{a.hint}</div>
            </button>
          ))}
        </div>
      </div>

      {mode === "start" && (
        <div>
          <span className="mb-2 block text-sm font-semibold">How long do you need the group?</span>
          <div className="flex gap-2">
            {DURATIONS.map((d) => (
              <Chip key={d.hours} active={durationHours === d.hours} onClick={() => setDurationHours(d.hours)}>
                {d.label}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div>
        <span className="mb-2 block text-sm font-semibold">Marker colour</span>
        <div className="flex flex-wrap gap-2">
          {MARKER_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Use marker colour ${color}`}
              aria-pressed={markerColor === color}
              onClick={() => setMarkerColor(color)}
              className="touch-target rounded-full border-2"
              style={{ backgroundColor: color, borderColor: markerColor === color ? "#F5F7FA" : "transparent" }}
            />
          ))}
        </div>
      </div>

      {mode === "join" && (
        <label className="flex items-start gap-3 rounded-lg border border-border-strong bg-surface-raised p-3">
          <input
            type="checkbox"
            checked={asViewer}
            onChange={(e) => setAsViewer(e.target.checked)}
            className="mt-1 h-5 w-5 accent-accent"
          />
          <span className="text-sm text-snow-muted">
            <span className="font-semibold text-snow">Join as a viewer instead.</span> You&apos;ll see the group but
            won&apos;t share your own location.
          </span>
        </label>
      )}

      {!asViewer && (
        <div className="rounded-lg border border-border-strong bg-surface-raised p-3">
          <p className="text-sm font-semibold">Location access</p>
          <p className="mt-1 text-xs leading-relaxed text-snow-muted">
            GoPiste shares your live position only with this ski group, until the group ends. You can stop
            sharing at any time from the map. {permissionCopy}
          </p>
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="mt-3"
            onClick={() => geolocation.requestPermission()}
            disabled={geolocation.status === "granted"}
          >
            {geolocation.status === "granted" ? "Location enabled" : "Enable location"}
          </Button>
          {geolocation.errorMessage && <p className="mt-2 text-xs text-danger">{geolocation.errorMessage}</p>}
        </div>
      )}

      {error && <p className="text-sm text-danger">{error}</p>}

      <Button type="submit" size="lg" className="w-full justify-center" disabled={submitting}>
        {submitting ? "One moment…" : submitLabel}
      </Button>
    </form>
  );
}
