"use client";

import { useCallback, useEffect, useState } from "react";

/** Seconds remaining until an action (such as resending a code) is allowed again. */
export function useCountdown(initialSeconds = 0) {
  const [seconds, setSeconds] = useState(initialSeconds);

  useEffect(() => {
    if (seconds <= 0) return;
    const timer = setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const start = useCallback((value: number) => setSeconds(value), []);
  return { seconds, active: seconds > 0, start };
}
