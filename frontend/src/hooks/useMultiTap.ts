import { useState, useCallback } from 'react';

type UseMultiTapOptions = {
  targetTaps: number;
  intervalMs: number;
  onComplete: () => void;
};

export function useMultiTap({ targetTaps, intervalMs, onComplete }: UseMultiTapOptions) {
  const [tapCount, setTapCount] = useState(0);
  const [lastTapTime, setLastTapTime] = useState(0);

  const onTap = useCallback(() => {
    const now = Date.now();

    setTapCount((prevCount) => {
      if (now - lastTapTime > intervalMs) {
        setLastTapTime(now);
        return 1;
      }
      const newCount = prevCount + 1;
      if (newCount === targetTaps) {
        onComplete();
        setLastTapTime(0);
        return 0;
      }
      setLastTapTime(now);
      return newCount;
    });
  }, [intervalMs, lastTapTime, onComplete, targetTaps]);

  return onTap;
}
