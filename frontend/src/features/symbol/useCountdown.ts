import { useEffect, useState } from 'react';

/** Remaining ms until `target` (epoch ms), refreshed once per second by a single interval that is cleared on unmount. */
export function useCountdown(target: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (target === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [target]);
  return target === null ? null : Math.max(0, target - now);
}
