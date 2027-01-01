import { useEffect, useState } from 'react';

function computeSecondsRemaining(
  lastScanAt: number,
  autoCheckEnabled: boolean,
  intervalSec: number,
  nowMs: number
): number {
  const safeInterval = Math.max(5, Math.round(intervalSec || 45));
  if (!autoCheckEnabled) return safeInterval;
  const elapsedSec = Math.max(0, Math.floor((nowMs - lastScanAt) / 1000));
  const rem = safeInterval - (elapsedSec % safeInterval);
  return rem <= 0 ? safeInterval : rem;
}

export function useAutoCheckCountdown(
  lastScanAt: number,
  autoCheckEnabled: boolean,
  autoCheckIntervalSec: number
): number {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    computeSecondsRemaining(lastScanAt, autoCheckEnabled, autoCheckIntervalSec, Date.now())
  );

  useEffect(() => {
    const sync = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setSecondsLeft(
        computeSecondsRemaining(lastScanAt, autoCheckEnabled, autoCheckIntervalSec, Date.now())
      );
    };
    sync();
    if (!autoCheckEnabled) return;
    const timer = setInterval(sync, 1000);
    return () => clearInterval(timer);
  }, [lastScanAt, autoCheckEnabled, autoCheckIntervalSec]);

  return secondsLeft;
}
