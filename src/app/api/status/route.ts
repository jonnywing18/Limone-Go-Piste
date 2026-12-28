import { NextResponse } from "next/server";
import { parseResortStatus, type ResortStatus } from "@/lib/status/parse";

export const dynamic = "force-dynamic";
const SOURCE = "https://riservabianca.it/info";
const KEEP_MS = 10 * 60_000, RETRY_MS = 2 * 60_000, USABLE_MS = 3 * 3600_000;

interface Cached { good: (ResortStatus & { fetchedAtMs: number }) | null; triedAtMs: number; pending: Promise<void> | null }
const holder = globalThis as typeof globalThis & { __gopisteStatus?: Cached };
const cache: Cached = (holder.__gopisteStatus ??= { good: null, triedAtMs: 0, pending: null });

async function refresh() {
  cache.triedAtMs = Date.now();
  try {
    const res = await fetch(SOURCE, { cache: "no-store", signal: AbortSignal.timeout(12_000), headers: { "User-Agent": "GoPiste-Limone private test (one request per 10 min)", "Accept-Language": "it" } });
    if (!res.ok) throw new Error(`status page answered ${res.status}`);
    const parsed = parseResortStatus(await res.text());
    if (!parsed) throw new Error("status page not in the expected form");
    cache.good = { ...parsed, fetchedAtMs: Date.now() };
  } catch (error) {
    console.warn("resort status unavailable:", error instanceof Error ? error.message : error);
  }
}

/** Shared by everyone in every group, so the resort's site sees one visit per ten minutes at most. */
export async function GET() {
  const now = Date.now(), age = cache.good ? now - cache.good.fetchedAtMs : Infinity;
  if (age > KEEP_MS && now - cache.triedAtMs > RETRY_MS && !cache.pending) cache.pending = refresh().finally(() => { cache.pending = null; });
  if (cache.pending && !cache.good) await cache.pending;
  const good = cache.good && Date.now() - cache.good.fetchedAtMs < USABLE_MS ? cache.good : null;
  return NextResponse.json(good ? { available: true, source: SOURCE, ...good } : { available: false, source: SOURCE }, { headers: { "Cache-Control": "no-store" } });
}
