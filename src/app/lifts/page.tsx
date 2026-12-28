"use client";

import { BottomNav } from "@/components/nav/BottomNav";
import { useSession } from "@/hooks/SessionProvider";
import { liftFeatureCollection, pisteFeatureCollection } from "@/lib/data/snapshot";
import { FEATURED_REGION_IDS, REGIONS } from "@/lib/config/regions";
import type { RegionId } from "@/lib/config/regions";
import type { PisteDifficulty } from "@/types";

type State = "open" | "closed" | "unknown";
interface Row { key: string; name: string; region: RegionId; refs: string[]; detail: string; difficulty?: PisteDifficulty }

const DOT: Record<string, string> = { blue: "bg-[#2E7DD1]", red: "bg-[#D0342C]", black: "bg-black ring-1 ring-white/70" };
const LABEL: Record<State, string> = { open: "Open", closed: "Closed", unknown: "Unknown" };
const TONE: Record<State, string> = { open: "bg-live/20 text-live", closed: "bg-danger/20 text-danger", unknown: "bg-surface-overlay text-snow-muted" };

const lifts: Row[] = liftFeatureCollection.features.map(({ properties: l }) => ({
  key: l.id, name: `${l.name}`, region: l.region, refs: l.statusRefs, detail: `${l.baseElevationMetres} m to ${l.topElevationMetres} m${l.ref === "L12" ? ", ski school only" : ""}`,
}));
const pistes: Row[] = [...new Map(pisteFeatureCollection.features.filter((f) => f.properties.ref).map(({ properties: p }) => [
  p.name, { key: p.name, name: p.name, region: p.region, refs: p.statusRefs, detail: `${p.difficulty[0].toUpperCase()}${p.difficulty.slice(1)}`, difficulty: p.difficulty } satisfies Row,
])).values()].sort((a, b) => a.name.localeCompare(b.name));

export default function LiftsPage() {
  const { resort } = useSession();
  const board = resort.board;
  const stateOf = (refs: string[]): State => {
    const known = refs.map((r) => board?.statuses[r]).filter(Boolean);
    return known.length === 0 ? "unknown" : known.includes("open") ? "open" : "closed";
  };

  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 pb-28 pt-[calc(env(safe-area-inset-top)+1rem)]">
      <h1 className="text-xl font-bold">Lifts and pistes</h1>
      <p className="mt-1 text-sm text-snow-muted">
        {board
          ? `${board.liftsOpen} lifts and ${board.pistesOpen} pistes open. From the resort's website at ${new Date(board.fetchedAtMs).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
          : resort.loading ? "Checking the resort's website…" : "The resort's open and closed list isn't available right now, so check the signs at each lift."}
      </p>
      <a className="mt-1 inline-block text-sm font-semibold text-accent underline underline-offset-2" href="https://riservabianca.it/info" target="_blank" rel="noopener">Resort status page</a>

      {([["Lifts", lifts], ["Pistes", pistes]] as const).map(([title, rows]) => (
        <section key={title} className="mt-6">
          <h2 className="text-lg font-bold">{title}</h2>
          {FEATURED_REGION_IDS.map((region) => (
            <div key={region} className="mt-3">
              <h3 className="mb-1 text-sm font-semibold text-snow-muted">{REGIONS[region].label}</h3>
              <ul className="divide-y divide-border rounded-lg border border-border-strong bg-surface-raised">
                {rows.filter((r) => r.region === region).map((r) => {
                  const state = stateOf(r.refs);
                  return (
                    <li key={r.key} className="flex items-center gap-3 px-3 py-2.5">
                      {r.difficulty && <span aria-hidden className={`h-3 w-3 shrink-0 rounded-full ${DOT[r.difficulty]}`} />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{r.name}</p>
                        <p className="text-xs text-snow-muted">{r.detail}</p>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[state]}`}>{LABEL[state]}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
      <BottomNav />
    </main>
  );
}
