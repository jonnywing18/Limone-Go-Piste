import { haversineDistanceMetres } from "@/lib/geo/haversine";
import { smoothedAltitude, verticalDescentDeltaMetres } from "@/lib/geo/filters";
import { TRACKING_LIMITS } from "@/lib/config/limits";
import { classifyRunsAndLifts, type AltitudeSample } from "@/lib/stats/classification";
import type { FilteredLocationSample } from "@/types";

export interface StatsSnapshot {
  distanceMetres: number;
  verticalDescentMetres: number;
  movingSeconds: number;
  topSpeedKmh: number;
  highestAltitudeMetres: number | null;
  currentAltitudeMetres: number | null;
  currentSpeedKmh: number | null;
  estimatedRuns: number;
  estimatedLifts: number;
  classificationConfidence: "low" | "medium" | "high";
  manualRunAdjustment: number;
  manualLiftAdjustment: number;
}

const MOVING_SPEED_THRESHOLD_KMH = 2;
const HISTORY_INTERVAL_MS = 4_000;
/** A longer silence means the phone was locked: distance still counts, time doesn't. */
const GAP_SECONDS = 60;

/**
 * Accumulates live ski-day statistics from a stream of already-filtered
 * location samples. Distance/vertical/top-speed are incremental; run/lift
 * counts are recomputed from the buffered altitude timeline on read (cheap
 * even for a full day at pilot data volumes).
 */
export class SkiTracker {
  private altitudeHistory: AltitudeSample[] = [];
  private recentAltitudes: number[] = [];
  private lastSample: FilteredLocationSample | null = null;
  private lastSmoothedAltitude: number | null = null;
  /** Descent is measured from here, so a gentle piste sampled every second still adds up. */
  private descentReference: number | null = null;

  private distanceMetres = 0;
  private verticalDescentMetres = 0;
  private movingSeconds = 0;
  private topSpeedKmh = 0;
  private highestAltitudeMetres: number | null = null;
  private manualRunAdjustment = 0;
  private manualLiftAdjustment = 0;

  addSample(sample: FilteredLocationSample): void {
    const altitude = sample.altitudeMetres ?? this.lastSmoothedAltitude ?? 0;
    this.recentAltitudes.push(altitude);
    if (this.recentAltitudes.length > 20) this.recentAltitudes.shift();
    const smoothed = smoothedAltitude(this.recentAltitudes);

    this.descentReference ??= smoothed;

    if (this.lastSample) {
      const distance = haversineDistanceMetres(
        [this.lastSample.longitude, this.lastSample.latitude],
        [sample.longitude, sample.latitude]
      );
      this.distanceMetres += distance;

      const dtSeconds = (sample.timestampMs - this.lastSample.timestampMs) / 1000;

      const speedKmh = this.resolveSpeedKmh(sample, distance, dtSeconds);
      if (speedKmh != null) {
        if (dtSeconds > 0 && dtSeconds < GAP_SECONDS && speedKmh > MOVING_SPEED_THRESHOLD_KMH) {
          this.movingSeconds += dtSeconds;
        }
        this.updateTopSpeed(speedKmh);
      }

      const reference = this.descentReference;
      const drop = verticalDescentDeltaMetres(reference, smoothed);
      this.verticalDescentMetres += drop;
      this.descentReference = drop > 0 || smoothed > reference ? smoothed : reference;
    }

    this.highestAltitudeMetres = Math.max(this.highestAltitudeMetres ?? -Infinity, altitude);
    const previous = this.altitudeHistory[this.altitudeHistory.length - 1];
    if (!previous || sample.timestampMs - previous.timestampMs >= HISTORY_INTERVAL_MS) this.altitudeHistory.push({
      altitudeMetres: smoothed,
      timestampMs: sample.timestampMs,
      speedKmh: sample.speedMetresPerSecond != null ? sample.speedMetresPerSecond * 3.6 : null,
    });
    if (this.altitudeHistory.length > TRACKING_LIMITS.maxRawTrackPointsPerUser) {
      this.altitudeHistory.shift();
    }

    this.lastSmoothedAltitude = smoothed;
    this.lastSample = sample;
  }

  /** Rejects an implausible single-point top-speed spike unless the previous reading corroborates it. */
  private updateTopSpeed(candidateKmh: number): void {
    if (candidateKmh <= this.topSpeedKmh) return;
    const previousSpeedKmh =
      this.lastSample?.speedMetresPerSecond != null ? this.lastSample.speedMetresPerSecond * 3.6 : null;
    if (previousSpeedKmh != null && candidateKmh - previousSpeedKmh > TRACKING_LIMITS.topSpeedSpikeToleranceKmh * 3) {
      return; // one-off spike with no corroborating neighbour — ignore for top-speed purposes
    }
    this.topSpeedKmh = candidateKmh;
  }

  private resolveSpeedKmh(sample: FilteredLocationSample, distanceMetres: number, dtSeconds: number): number | null {
    if (sample.speedMetresPerSecond != null && sample.speedMetresPerSecond >= 0) {
      return sample.speedMetresPerSecond * 3.6;
    }
    if (dtSeconds <= 0) return null;
    return (distanceMetres / dtSeconds) * 3.6;
  }

  addManualRun(): void {
    this.manualRunAdjustment += 1;
  }

  addManualLift(): void {
    this.manualLiftAdjustment += 1;
  }

  snapshot(): StatsSnapshot {
    const classification = classifyRunsAndLifts(this.altitudeHistory);
    return {
      distanceMetres: Math.round(this.distanceMetres),
      verticalDescentMetres: Math.round(this.verticalDescentMetres),
      movingSeconds: Math.round(this.movingSeconds),
      topSpeedKmh: Math.round(this.topSpeedKmh * 10) / 10,
      highestAltitudeMetres: this.highestAltitudeMetres,
      currentAltitudeMetres: this.lastSmoothedAltitude,
      currentSpeedKmh: this.lastSample?.speedMetresPerSecond != null ? this.lastSample.speedMetresPerSecond * 3.6 : null,
      estimatedRuns: classification.estimatedRuns + this.manualRunAdjustment,
      estimatedLifts: classification.estimatedLifts + this.manualLiftAdjustment,
      classificationConfidence: classification.confidence,
      manualRunAdjustment: this.manualRunAdjustment,
      manualLiftAdjustment: this.manualLiftAdjustment,
    };
  }

  /** Everything needed to carry on after the browser reloads the page. */
  serialise(): string {
    return JSON.stringify({ ...this, altitudeHistory: this.altitudeHistory.map((a) => [Math.round(a.altitudeMetres * 10) / 10, a.timestampMs, a.speedKmh == null ? null : Math.round(a.speedKmh)]) });
  }

  restore(saved: string): boolean {
    try {
      const data = JSON.parse(saved);
      if (!Array.isArray(data.altitudeHistory) || typeof data.distanceMetres !== "number") return false;
      Object.assign(this, data, { altitudeHistory: data.altitudeHistory.map(([altitudeMetres, timestampMs, speedKmh]: [number, number, number | null]) => ({ altitudeMetres, timestampMs, speedKmh })) });
      return true;
    } catch {
      return false;
    }
  }

  reset(): void {
    this.altitudeHistory = [];
    this.recentAltitudes = [];
    this.lastSample = null;
    this.lastSmoothedAltitude = null;
    this.descentReference = null;
    this.distanceMetres = 0;
    this.verticalDescentMetres = 0;
    this.movingSeconds = 0;
    this.topSpeedKmh = 0;
    this.highestAltitudeMetres = null;
    this.manualRunAdjustment = 0;
    this.manualLiftAdjustment = 0;
  }
}
