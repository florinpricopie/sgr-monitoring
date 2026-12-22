import { useEffect, useMemo, useState } from 'react';
import type { Device } from '../../devices';

const staleAfterMs = 20_000;
const maxTimerDelayMs = 2 ** 31 - 1;

export function useStaleReadingIds(devices: Device[]) {
  const [now, setNow] = useState(Date.now);
  const deadlines = useMemo(() => devices.flatMap(({ id, latestReading }) => latestReading
    ? [{ id, staleAt: Date.parse(latestReading.measuredAt) + staleAfterMs }]
    : []), [devices]);

  useEffect(() => {
    let timer: number | undefined;

    function updateClock() {
      const currentTime = Date.now();
      setNow(currentTime);

      let nextStaleAt = Infinity;
      for (const { staleAt } of deadlines) {
        if (staleAt > currentTime) nextStaleAt = Math.min(nextStaleAt, staleAt);
      }

      if (nextStaleAt < Infinity) {
        timer = window.setTimeout(updateClock, Math.min(nextStaleAt - currentTime, maxTimerDelayMs));
      }
    }

    updateClock();
    return () => window.clearTimeout(timer);
  }, [deadlines]);

  return new Set(deadlines.filter(({ staleAt }) => staleAt <= now).map(({ id }) => id));
}
