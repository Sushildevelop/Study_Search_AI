"use client";

import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import { Atom, BookOpenText, Calculator, Dna, FlaskConical, Globe2, Landmark, Languages, Sparkles, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";

type Node = { icon: LucideIcon; angle: number; tint: string };
type Ring = { size: number; duration: number; reverse?: boolean; nodes: Node[] };

// Subjects orbiting the core: what the tutor knows, drawn as a small solar system.
const RINGS: Ring[] = [
  { size: 46, duration: 48, nodes: [{ icon: Atom, angle: 20, tint: "text-sky-300" }, { icon: Calculator, angle: 200, tint: "text-violet-300" }] },
  {
    size: 72, duration: 75, reverse: true,
    nodes: [{ icon: Dna, angle: 70, tint: "text-emerald-300" }, { icon: Globe2, angle: 190, tint: "text-cyan-300" }, { icon: Languages, angle: 310, tint: "text-amber-200" }],
  },
  {
    size: 98, duration: 110,
    nodes: [{ icon: FlaskConical, angle: 130, tint: "text-pink-300" }, { icon: Landmark, angle: 250, tint: "text-orange-200" }, { icon: BookOpenText, angle: 10, tint: "text-indigo-200" }],
  },
];

// Faint constellation behind the orbits (percent coordinates).
const STARS = [[18, 22], [30, 12], [44, 20], [72, 14], [86, 30], [80, 70], [64, 86], [26, 82], [12, 60]];
const LINKS = [[0, 1], [1, 2], [3, 4], [4, 5], [5, 6], [7, 8], [8, 0]];

export function KnowledgeOrbit() {
  const reduceMotion = useReducedMotion();
  const container = useRef<HTMLDivElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const rotateX = useSpring(useTransform(pointerY, [-1, 1], [10, -10]), { stiffness: 90, damping: 18 });
  const rotateY = useSpring(useTransform(pointerX, [-1, 1], [-12, 12]), { stiffness: 90, damping: 18 });

  // The whole window steers the tilt, so the motion feels alive without hovering the visual itself.
  useEffect(() => {
    if (reduceMotion) return;
    const onMove = (event: PointerEvent) => {
      const rect = container.current?.getBoundingClientRect();
      if (!rect) return;
      pointerX.set(Math.max(-1, Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2))));
      pointerY.set(Math.max(-1, Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / (window.innerHeight / 2))));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [pointerX, pointerY, reduceMotion]);

  return (
    <div ref={container} className="relative mx-auto aspect-square w-[min(68vw,300px)] [perspective:900px]" aria-hidden>
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,rgba(99,102,241,.35),rgba(34,211,238,.12)_45%,transparent_70%)] blur-2xl" />
      <motion.div
        className="relative h-full w-full [transform-style:preserve-3d]"
        style={reduceMotion ? undefined : { rotateX, rotateY }}
        initial={{ opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
      >
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <defs>
            <linearGradient id="orbit-link" x1="0" x2="1">
              <stop offset="0" stopColor="#818cf8" stopOpacity="0" />
              <stop offset=".5" stopColor="#a5b4fc" stopOpacity=".55" />
              <stop offset="1" stopColor="#67e8f9" stopOpacity="0" />
            </linearGradient>
          </defs>
          {LINKS.map(([a, b]) => (
            <line key={`${a}-${b}`} x1={STARS[a][0]} y1={STARS[a][1]} x2={STARS[b][0]} y2={STARS[b][1]} stroke="url(#orbit-link)" strokeWidth=".25" />
          ))}
          {STARS.map(([x, y], index) => (
            <circle key={index} cx={x} cy={y} r={index % 3 === 0 ? 0.7 : 0.45} fill="#c7d2fe" opacity={index % 2 ? 0.5 : 0.85} />
          ))}
        </svg>

        {RINGS.map((ring) => (
          <div
            key={ring.size}
            className="orbit-spin absolute left-1/2 top-1/2 rounded-full border border-white/[0.07]"
            style={{
              width: `${ring.size}%`, height: `${ring.size}%`, marginLeft: `-${ring.size / 2}%`, marginTop: `-${ring.size / 2}%`,
              ["--orbit-duration" as string]: `${ring.duration}s`,
              animationDirection: ring.reverse ? "reverse" : "normal",
              boxShadow: "inset 0 0 30px rgba(129,140,248,.05)",
            }}
          >
            {ring.nodes.map(({ icon: Icon, angle, tint }) => (
              <div
                key={angle}
                className="absolute h-0 w-0"
                // Percent positions on the ring itself, so the layout scales with the visual's size.
                style={{
                  left: `${50 + 50 * Math.sin((angle * Math.PI) / 180)}%`,
                  top: `${50 - 50 * Math.cos((angle * Math.PI) / 180)}%`,
                }}
              >
                {/* Counter-rotation keeps each glyph upright while its ring turns. */}
                <span
                  className="orbit-counter absolute -left-4 -top-4 grid h-8 w-8 place-items-center rounded-full border border-white/10 bg-ink-850/80 shadow-lg shadow-black/40 backdrop-blur-sm"
                  style={{ ["--orbit-duration" as string]: `${ring.duration}s`, animationDirection: ring.reverse ? "reverse" : "normal" }}
                >
                  <Icon className={`h-4 w-4 ${tint}`} strokeWidth={1.75} />
                </span>
              </div>
            ))}
          </div>
        ))}

        <div className="absolute left-1/2 top-1/2 grid h-[24%] w-[24%] -translate-x-1/2 -translate-y-1/2 place-items-center">
          <span className="core-breathe absolute inset-0 rounded-full bg-gradient-to-br from-accent-400 via-indigo-500 to-glow-300 opacity-90 shadow-[0_0_60px_rgba(99,102,241,.55)]" />
          <span className="absolute inset-[3px] rounded-full bg-[radial-gradient(circle_at_30%_25%,rgba(255,255,255,.45),transparent_55%)]" />
          <Sparkles className="relative h-1/2 w-1/2 text-white drop-shadow" strokeWidth={1.6} />
        </div>
      </motion.div>
    </div>
  );
}
