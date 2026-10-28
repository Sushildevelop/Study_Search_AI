"use client";

import { animate, useReducedMotion } from "framer-motion";
import { useEffect, useRef, useState } from "react";

/** Animates a number from its previous value to `target`; jumps straight there when motion is reduced. */
export function useCountUp(target: number, duration = 0.9): number {
  const reduceMotion = useReducedMotion();
  const [value, setValue] = useState(reduceMotion ? target : 0);
  const from = useRef(reduceMotion ? target : 0);

  useEffect(() => {
    if (reduceMotion) {
      from.current = target;
      setValue(target);
      return;
    }
    const controls = animate(from.current, target, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        from.current = latest;
        setValue(Math.round(latest));
      },
    });
    return () => controls.stop();
  }, [target, duration, reduceMotion]);

  return value;
}
