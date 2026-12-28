"use client";

import { useEffect, useState } from "react";

export function useCountdown(targetMs: number | null): { label: string; expired: boolean; minutesLeft: number } {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  if (targetMs == null) return { label: "—", expired: false, minutesLeft: 0 };

  const remainingMs = targetMs - now;
  if (remainingMs <= 0) return { label: "Expired", expired: true, minutesLeft: 0 };

  const totalMinutes = Math.floor(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const label = hours > 0 ? `${hours}h ${minutes}m left` : `${minutes}m left`;
  return { label, expired: false, minutesLeft: totalMinutes };
}
