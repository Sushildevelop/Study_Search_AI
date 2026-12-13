"use client";

import { animate, motion, useReducedMotion } from "framer-motion";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { revealAt } from "@/lib/explainer/timing";
import type {
  BreakdownVisual,
  CompareVisual,
  CycleVisual,
  EquationVisual,
  KeyFactVisual,
  QuantitiesVisual,
  StepsVisual,
  TimelineVisual,
  Visual,
} from "@/lib/explainer/types";
import { SceneIcon } from "./icons";

/**
 * Every visual is a pure function of `t` (seconds into the scene): a part is either revealed or not. Pausing
 * stops `t`, so nothing new appears; replaying a scene restarts from zero. Sizes use container-query units
 * (cqw), so the same scene reads well inline in the chat and in fullscreen.
 */
export type VisualProps<V extends Visual = Visual> = { visual: V; t: number; duration: number };

const EASE = [0.16, 1, 0.3, 1] as const;
export const FS = {
  xs: "text-[clamp(9px,1.25cqw,16px)]",
  sm: "text-[clamp(10px,1.5cqw,19px)]",
  md: "text-[clamp(12px,1.95cqw,26px)]",
  lg: "text-[clamp(14px,2.6cqw,34px)]",
  xl: "text-[clamp(17px,3.6cqw,48px)]",
};

type From = "up" | "down" | "left" | "right" | "scale";
const OFFSET: Record<From, Record<string, number>> = {
  up: { y: 18 },
  down: { y: -18 },
  left: { x: -26 },
  right: { x: 26 },
  scale: { scale: 0.6 },
};

function Reveal({ show, from = "up", className = "", style, children, delay = 0 }: {
  show: boolean;
  from?: From;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const hidden = reduce ? { opacity: 0 } : { opacity: 0, filter: "blur(6px)", ...OFFSET[from] };
  const visible = reduce ? { opacity: 1 } : { opacity: 1, filter: "blur(0px)", x: 0, y: 0, scale: 1 };
  return (
    <motion.div
      className={className}
      style={style}
      initial={hidden}
      animate={show ? visible : hidden}
      transition={{ type: "spring", stiffness: 260, damping: 24, mass: 0.8, delay, filter: { duration: 0.35 } }}
    >
      {children}
    </motion.div>
  );
}

function IconOrb({ name, active = false, size = "md" }: { name: string; active?: boolean; size?: "md" | "lg" }) {
  const box = size === "lg" ? "h-[clamp(40px,8cqw,104px)] w-[clamp(40px,8cqw,104px)]" : "h-[clamp(28px,5cqw,64px)] w-[clamp(28px,5cqw,64px)]";
  const icon = size === "lg" ? "h-[46%] w-[46%]" : "h-[48%] w-[48%]";
  return (
    <span className={`relative grid shrink-0 place-items-center rounded-full ${box}`}>
      <span className={`absolute inset-0 rounded-full bg-[radial-gradient(circle_at_30%_25%,var(--accent-a),var(--accent-b))] transition-opacity duration-500 ${active ? "opacity-100" : "opacity-70"}`} />
      {active && <span className="explainer-ring absolute inset-0 rounded-full ring-2 ring-[var(--accent-a)]" />}
      <SceneIcon name={name} className={`relative text-white drop-shadow ${icon}`} />
    </span>
  );
}

/** Which part is "in focus": the newest revealed one, then a slow tour once everything is visible. */
function focusIndex(t: number, times: number[]): number {
  const shown = times.filter((time) => t >= time).length;
  if (shown < times.length) return shown - 1;
  return Math.floor((t - times[times.length - 1]) / 1.6) % times.length;
}

// --- Steps ----------------------------------------------------------------------------------------------

function StepsScene({ visual, t, duration }: VisualProps<StepsVisual>) {
  const n = visual.items.length;
  const times = visual.items.map((_, index) => revealAt(index, n, duration));
  const focus = focusIndex(t, times);
  return (
    <div className="flex w-full items-stretch justify-center gap-[1.2cqw] px-[2cqw]">
      {visual.items.map((item, index) => (
        <Fragment key={index}>
          <Reveal show={t >= times[index]} className="flex min-w-0 max-w-[24cqw] flex-1">
            <div
              className={`relative flex w-full flex-col items-center gap-[1cqw] rounded-[2cqw] border p-[1.6cqw] text-center transition-all duration-500 ${
                focus === index ? "border-[var(--accent-a)]/60 bg-white/[0.09] shadow-[0_0_4cqw_-1cqw_var(--accent-a)]" : "border-white/10 bg-white/[0.04]"
              }`}
            >
              <span className={`absolute -top-[1.4cqw] left-1/2 -translate-x-1/2 rounded-full bg-ink-950 px-[1cqw] font-semibold text-[var(--accent-a)] ring-1 ring-white/15 ${FS.xs}`}>
                {index + 1}
              </span>
              <IconOrb name={item.icon} active={focus === index} />
              <div className={`font-semibold leading-tight text-white ${FS.md}`}>{item.label}</div>
              {item.detail && <div className={`hidden leading-snug text-slate-300 @md:block ${FS.xs}`}>{item.detail}</div>}
            </div>
          </Reveal>
          {index < n - 1 && <Connector show={t >= times[index] + 0.3} />}
        </Fragment>
      ))}
    </div>
  );
}

function Connector({ show }: { show: boolean }) {
  return (
    <div className="relative flex w-[3cqw] shrink-0 items-center">
      <motion.div
        className="h-[2px] w-full origin-left rounded-full bg-gradient-to-r from-[var(--accent-a)] to-[var(--accent-b)]"
        initial={{ scaleX: 0 }}
        animate={{ scaleX: show ? 1 : 0 }}
        transition={{ duration: 0.5, ease: EASE }}
      />
      {show && <span className="explainer-travel absolute left-0 h-[0.9cqw] w-[0.9cqw] rounded-full bg-white shadow-[0_0_1.4cqw_var(--accent-b)]" />}
      <motion.span
        className="absolute -right-[0.2cqw] h-0 w-0 border-y-[0.7cqw] border-l-[1cqw] border-y-transparent border-l-[var(--accent-b)]"
        initial={{ opacity: 0 }}
        animate={{ opacity: show ? 1 : 0 }}
        transition={{ delay: show ? 0.35 : 0 }}
      />
    </div>
  );
}

// --- Cycle ----------------------------------------------------------------------------------------------

const RADIUS = 38;
const polar = (degrees: number, radius = RADIUS) => {
  const radians = (degrees * Math.PI) / 180;
  return { x: 50 + radius * Math.cos(radians), y: 50 + radius * Math.sin(radians) };
};

function CycleScene({ visual, t, duration }: VisualProps<CycleVisual>) {
  const n = visual.items.length;
  const times = visual.items.map((_, index) => revealAt(index, n, duration, 0.8));
  const focus = focusIndex(t, times);
  const angle = (index: number) => -90 + (360 / n) * index;
  const gap = 360 / n / 3.2;
  const complete = t >= times[n - 1] + 0.4;

  return (
    <div className="relative aspect-square h-full max-h-full">
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
        <defs>
          <marker id="cycle-arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="var(--accent-b)" />
          </marker>
        </defs>
        <circle cx="50" cy="50" r={RADIUS} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth="0.5" strokeDasharray="1 2" className="orbit-spin [--orbit-duration:80s]" style={{ transformOrigin: "50px 50px" }} />
        {visual.items.map((_, index) => {
          const start = polar(angle(index) + gap);
          const end = polar(angle(index + 1) - gap);
          return (
            <motion.path
              key={index}
              d={`M${start.x},${start.y} A${RADIUS},${RADIUS} 0 0 1 ${end.x},${end.y}`}
              fill="none"
              stroke="var(--accent-a)"
              strokeWidth="0.8"
              strokeLinecap="round"
              markerEnd="url(#cycle-arrow)"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: t >= times[index] + 0.3 ? 1 : 0, opacity: t >= times[index] + 0.3 ? 1 : 0 }}
              transition={{ duration: 0.8, ease: EASE }}
            />
          );
        })}
      </svg>

      {complete && (
        <div className="explainer-orbit absolute inset-0" style={{ ["--orbit-duration" as string]: `${n * 1.6}s` }} aria-hidden>
          <span className="absolute left-1/2 top-[12%] h-[2.2%] w-[2.2%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_2cqw_var(--accent-b)]" />
        </div>
      )}

      <Reveal show={t >= 0.2} from="scale" className="absolute left-1/2 top-1/2 grid h-[30%] w-[30%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-white/10 bg-[radial-gradient(circle,rgb(255_255_255/0.08),transparent_70%)] p-[1.5cqw] text-center">
        <span className={`font-semibold leading-tight text-white ${FS.md}`}>{visual.center ?? ""}</span>
      </Reveal>

      {visual.items.map((item, index) => {
        const { x, y } = polar(angle(index));
        return (
          <div key={index} className="absolute w-[34%] -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
            <Reveal show={t >= times[index]} from="scale" className="flex flex-col items-center gap-[0.6cqw] text-center">
              <IconOrb name={item.icon} active={focus === index} />
              <span className={`rounded-full px-[1cqw] font-semibold leading-tight text-white transition ${focus === index ? "bg-white/10" : ""} ${FS.sm}`}>{item.label}</span>
              {item.detail && <span className={`hidden max-w-full leading-snug text-slate-300 @2xl:block ${FS.xs}`}>{item.detail}</span>}
            </Reveal>
          </div>
        );
      })}
    </div>
  );
}

// --- Compare --------------------------------------------------------------------------------------------

function CompareScene({ visual, t, duration }: VisualProps<CompareVisual>) {
  const total = visual.left.points.length + visual.right.points.length + 2;
  let slot = 0;
  const next = () => revealAt(slot++, total, duration);
  const leftAt = next();
  const leftPoints = visual.left.points.map(() => next());
  const rightAt = next();
  const rightPoints = visual.right.points.map(() => next());
  const verdictAt = Math.min(duration * 0.7, rightPoints[rightPoints.length - 1] + 0.9);

  const side = (data: CompareVisual["left"], at: number, points: number[], from: From) => (
    <Reveal show={t >= at} from={from} className="flex min-w-0 flex-col gap-[1cqw] rounded-[2cqw] border border-white/10 bg-white/[0.04] p-[2cqw]">
      <div className="flex items-center gap-[1.2cqw]">
        <IconOrb name={data.icon} active />
        <span className={`font-semibold text-white ${FS.lg}`}>{data.title}</span>
      </div>
      <ul className="space-y-[0.8cqw]">
        {data.points.map((point, index) => (
          <Reveal key={index} show={t >= points[index]} from={from} className={`flex gap-[0.8cqw] leading-snug text-slate-200 ${FS.sm}`}>
            <span className="mt-[0.7cqw] h-[0.8cqw] w-[0.8cqw] shrink-0 rounded-full bg-[var(--accent-a)]" />
            <span>{point}</span>
          </Reveal>
        ))}
      </ul>
    </Reveal>
  );

  return (
    <div className="flex w-full flex-col gap-[1.6cqw] px-[3cqw]">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-[2cqw]">
        {side(visual.left, leftAt, leftPoints, "left")}
        <Reveal show={t >= leftAt + 0.2} from="scale" className="grid h-[6cqw] w-[6cqw] place-items-center rounded-full bg-gradient-to-br from-[var(--accent-a)] to-[var(--accent-b)] font-black text-ink-950 shadow-[0_0_3cqw_-0.5cqw_var(--accent-a)]">
          <span className={FS.md}>VS</span>
        </Reveal>
        {side(visual.right, rightAt, rightPoints, "right")}
      </div>
      {visual.verdict && (
        <Reveal show={t >= verdictAt} className={`mx-auto max-w-[80%] rounded-full border border-[var(--accent-a)]/30 bg-[var(--accent-a)]/10 px-[2.4cqw] py-[0.9cqw] text-center font-medium text-white ${FS.sm}`}>
          {visual.verdict}
        </Reveal>
      )}
    </div>
  );
}

// --- Equation -------------------------------------------------------------------------------------------

function EquationScene({ visual, t, duration }: VisualProps<EquationVisual>) {
  const total = visual.left.length + visual.right.length + 1;
  const times = Array.from({ length: total }, (_, index) => revealAt(index, total, duration));
  const operatorAt = times[visual.left.length];
  const done = t >= times[total - 1] + 0.6;

  const term = (item: EquationVisual["left"][number], at: number, key: string, plus: boolean) => (
    <Fragment key={key}>
      {plus && (
        <Reveal show={t >= at} from="scale" className={`self-start pt-[0.6cqw] font-light text-slate-400 ${FS.xl}`}>
          +
        </Reveal>
      )}
      <Reveal show={t >= at} from="down" className="flex flex-col items-center gap-[0.8cqw]">
        <span className={`rounded-[1.4cqw] border border-white/10 bg-white/[0.06] px-[1.6cqw] py-[0.6cqw] font-semibold tracking-tight text-white ${FS.xl}`}>{item.text}</span>
        {item.note && (
          <span className={`flex max-w-[18cqw] flex-col items-center text-center leading-tight text-[var(--accent-a)] ${FS.xs}`}>
            <span className="mb-[0.4cqw] h-[1.4cqw] w-px bg-[var(--accent-a)]/60" />
            {item.note}
          </span>
        )}
      </Reveal>
    </Fragment>
  );

  return (
    <div className="relative flex w-full flex-wrap items-start justify-center gap-x-[1.4cqw] gap-y-[2cqw] px-[3cqw]">
      {visual.left.map((item, index) => term(item, times[index], `l${index}`, index > 0))}
      <div className="flex flex-col items-center self-start pt-[0.4cqw]">
        <Reveal show={t >= operatorAt} className={`mb-[0.4cqw] whitespace-nowrap text-center text-amber-200/90 ${FS.xs}`}>
          {visual.condition ?? " "}
        </Reveal>
        <div className="flex h-[4cqw] w-[9cqw] items-center">
          <motion.div
            className="h-[0.35cqw] min-h-[2px] w-full origin-left rounded-full bg-gradient-to-r from-[var(--accent-a)] to-[var(--accent-b)]"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: t >= operatorAt ? 1 : 0 }}
            transition={{ duration: 0.6, ease: EASE }}
          />
          <motion.span className={`-ml-[0.6cqw] font-bold text-[var(--accent-b)] ${FS.lg}`} initial={{ opacity: 0 }} animate={{ opacity: t >= operatorAt + 0.4 ? 1 : 0 }}>
            {visual.operator === "→" ? "▶" : visual.operator}
          </motion.span>
        </div>
      </div>
      {visual.right.map((item, index) => term(item, times[visual.left.length + 1 + index], `r${index}`, index > 0))}
      {done && <span className="explainer-sweep pointer-events-none absolute inset-0" aria-hidden />}
    </div>
  );
}

// --- Breakdown ------------------------------------------------------------------------------------------

function BreakdownScene({ visual, t, duration }: VisualProps<BreakdownVisual>) {
  const n = visual.branches.length;
  const times = visual.branches.map((_, index) => revealAt(index + 1, n + 1, duration));
  const focus = focusIndex(t, times);
  const position = (index: number) => {
    const degrees = -90 + (360 / n) * index + (n === 2 ? 90 : 0);
    const radians = (degrees * Math.PI) / 180;
    return { x: 50 + 37 * Math.cos(radians), y: 50 + 36 * Math.sin(radians) };
  };

  return (
    <div className="relative h-full w-full">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        {visual.branches.map((_, index) => {
          const { x, y } = position(index);
          return (
            <motion.line
              key={index}
              x1="50" y1="50" x2={x} y2={y}
              stroke="var(--accent-a)"
              strokeOpacity={focus === index ? 0.9 : 0.4}
              strokeWidth="0.35"
              vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: t >= times[index] - 0.25 ? 1 : 0 }}
              transition={{ duration: 0.6, ease: EASE }}
            />
          );
        })}
      </svg>
      <Reveal show={t >= 0.3} from="scale" className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-[0.8cqw] text-center">
        <span className="explainer-halo rounded-full">
          <IconOrb name={visual.center_icon} active size="lg" />
        </span>
        <span className={`max-w-[26cqw] rounded-full bg-ink-950/80 px-[1.4cqw] py-[0.3cqw] font-semibold text-white ring-1 ring-white/10 ${FS.md}`}>{visual.center}</span>
      </Reveal>
      {visual.branches.map((branch, index) => {
        const { x, y } = position(index);
        return (
          <div key={index} className="absolute w-[26cqw] -translate-x-1/2 -translate-y-1/2" style={{ left: `${x}%`, top: `${y}%` }}>
            <Reveal show={t >= times[index]} from="scale">
              <div className={`flex items-center gap-[1cqw] rounded-[1.6cqw] border bg-ink-900/90 p-[1cqw] backdrop-blur transition-colors duration-500 ${focus === index ? "border-[var(--accent-a)]/60" : "border-white/10"}`}>
                <IconOrb name={branch.icon} active={focus === index} />
                <div className="min-w-0">
                  <div className={`font-semibold leading-tight text-white ${FS.sm}`}>{branch.label}</div>
                  {branch.detail && <div className={`hidden leading-snug text-slate-300 @xl:block ${FS.xs}`}>{branch.detail}</div>}
                </div>
              </div>
            </Reveal>
          </div>
        );
      })}
    </div>
  );
}

// --- Timeline -------------------------------------------------------------------------------------------

function TimelineScene({ visual, t, duration }: VisualProps<TimelineVisual>) {
  const n = visual.events.length;
  const times = visual.events.map((_, index) => revealAt(index, n, duration));
  const shown = times.filter((time) => t >= time).length;
  const progress = n <= 1 ? 1 : Math.max(0, shown - 1) / (n - 1);

  return (
    <div className="relative flex h-full w-full items-center px-[5cqw]">
      <div className="absolute left-[5cqw] right-[5cqw] top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-white/10" />
      <motion.div
        className="absolute left-[5cqw] top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-gradient-to-r from-[var(--accent-a)] to-[var(--accent-b)]"
        // Both ends in the same calc() form, so framer-motion can interpolate between them.
        initial={{ width: "calc((100% - 10cqw) * 0)" }}
        animate={{ width: `calc((100% - 10cqw) * ${progress})` }}
        transition={{ duration: 0.8, ease: EASE }}
      />
      <div className="relative flex w-full justify-between">
        {visual.events.map((event, index) => {
          const above = index % 2 === 0;
          const show = t >= times[index];
          return (
            <div key={index} className="relative flex w-0 flex-col items-center">
              <motion.span
                className="relative z-10 h-[1.8cqw] w-[1.8cqw] rounded-full border-[0.4cqw] border-ink-950 bg-[var(--accent-a)] shadow-[0_0_2cqw_var(--accent-a)]"
                initial={{ scale: 0 }}
                animate={{ scale: show ? 1 : 0 }}
                transition={{ type: "spring", stiffness: 400, damping: 18 }}
              />
              <Reveal
                show={show}
                from={above ? "up" : "down"}
                className={`absolute w-[18cqw] text-center ${above ? "bottom-[3cqw]" : "top-[3cqw]"}`}
              >
                <span className={`inline-block rounded-full bg-[var(--accent-a)]/15 px-[1cqw] font-semibold text-[var(--accent-a)] ${FS.xs}`}>{event.when}</span>
                <div className={`mt-[0.5cqw] font-semibold leading-tight text-white ${FS.sm}`}>{event.label}</div>
                {event.detail && <div className={`mt-[0.3cqw] hidden leading-snug text-slate-300 @xl:block ${FS.xs}`}>{event.detail}</div>}
              </Reveal>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --- Quantities -----------------------------------------------------------------------------------------

function Counter({ value, run, unit }: { value: number; run: boolean; unit?: string | null }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const target = run ? value : 0;
    const controls = animate(from.current, target, {
      duration: 1.1,
      ease: EASE,
      onUpdate: (latest) => {
        from.current = latest;
        setShown(latest);
      },
    });
    return () => controls.stop();
  }, [run, value]);
  const digits = Math.abs(value) < 10 && !Number.isInteger(value) ? 2 : Math.abs(value) < 100 && !Number.isInteger(value) ? 1 : 0;
  return <>{new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(shown)}{unit ? ` ${unit}` : ""}</>;
}

function QuantitiesScene({ visual, t, duration }: VisualProps<QuantitiesVisual>) {
  const values = visual.bars.map((bar) => bar.value);
  const max = Math.max(...values, 0);
  const positive = values.filter((value) => value > 0);
  // Values spanning many orders of magnitude are drawn on a log scale (and labelled as such).
  const log = positive.length > 1 && Math.max(...positive) / Math.min(...positive) > 200;
  const scale = (value: number) => {
    if (max <= 0 || value <= 0) return 0;
    return log ? Math.log10(value + 1) / Math.log10(max + 1) : value / max;
  };
  const times = visual.bars.map((_, index) => revealAt(index, visual.bars.length, duration));

  return (
    <div className="flex w-full flex-col gap-[1.4cqw] px-[6cqw]">
      {visual.bars.map((bar, index) => {
        const show = t >= times[index];
        const top = bar.value === max && max > 0;
        return (
          <div key={index} className="grid grid-cols-[22cqw_1fr_auto] items-center gap-[1.6cqw]">
            <Reveal show={show} from="left" className={`truncate text-right font-medium text-slate-200 ${FS.sm}`}>
              {bar.label}
            </Reveal>
            <div className="h-[3.2cqw] overflow-hidden rounded-full bg-white/[0.06]">
              <motion.div
                className={`h-full rounded-full bg-gradient-to-r from-[var(--accent-a)] to-[var(--accent-b)] ${top ? "shadow-[0_0_3cqw_-0.5cqw_var(--accent-b)]" : "opacity-80"}`}
                initial={{ width: 0 }}
                animate={{ width: show ? `${Math.max(2, scale(bar.value) * 100)}%` : 0 }}
                transition={{ duration: 1.1, ease: EASE }}
              />
            </div>
            <span className={`min-w-[12cqw] font-semibold tabular-nums text-white ${FS.sm}`}>
              {bar.display ? (
                <motion.span initial={{ opacity: 0 }} animate={{ opacity: show ? 1 : 0 }} transition={{ delay: 0.5 }}>
                  {bar.display}
                </motion.span>
              ) : (
                <Counter value={bar.value} run={show} unit={visual.unit} />
              )}
            </span>
          </div>
        );
      })}
      {log && <div className={`text-right text-slate-500 ${FS.xs}`}>Bar lengths on a log scale</div>}
    </div>
  );
}

// --- Key fact -------------------------------------------------------------------------------------------

function KeyFactScene({ visual, t, duration }: VisualProps<KeyFactVisual>) {
  const words = visual.statement.split(/\s+/);
  const perWord = Math.min(0.12, (duration * 0.4) / Math.max(1, words.length));
  const chipsAt = 0.6 + words.length * perWord + 0.2;
  const reduce = useReducedMotion();
  return (
    <div className="flex w-full flex-col items-center gap-[2.4cqw] px-[6cqw] text-center">
      <Reveal show={t >= 0.1} from="scale" className="explainer-halo rounded-full">
        <IconOrb name={visual.icon} active size="lg" />
      </Reveal>
      <p className={`max-w-[78cqw] font-semibold leading-[1.25] tracking-tight text-white ${FS.xl}`}>
        {words.map((word, index) => (
          <motion.span
            key={index}
            className="inline-block whitespace-pre"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, filter: "blur(8px)" }}
            animate={t >= 0.5 + index * perWord ? { opacity: 1, y: 0, filter: "blur(0px)" } : reduce ? { opacity: 0 } : { opacity: 0, y: 12, filter: "blur(8px)" }}
            transition={{ duration: 0.45, ease: EASE }}
          >
            {word}{index < words.length - 1 ? " " : ""}
          </motion.span>
        ))}
      </p>
      {visual.chips.length > 0 && (
        <div className="flex flex-wrap justify-center gap-[1cqw]">
          {visual.chips.map((chip, index) => (
            <Reveal key={index} show={t >= chipsAt + index * 0.25} from="scale" className={`rounded-full border border-white/15 bg-white/[0.06] px-[1.6cqw] py-[0.5cqw] text-slate-100 ${FS.sm}`}>
              {chip}
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}

export function SceneVisual(props: VisualProps) {
  const { visual } = props;
  switch (visual.kind) {
    case "steps":
      return <StepsScene {...props} visual={visual} />;
    case "cycle":
      return <CycleScene {...props} visual={visual} />;
    case "compare":
      return <CompareScene {...props} visual={visual} />;
    case "equation":
      return <EquationScene {...props} visual={visual} />;
    case "breakdown":
      return <BreakdownScene {...props} visual={visual} />;
    case "timeline":
      return <TimelineScene {...props} visual={visual} />;
    case "quantities":
      return <QuantitiesScene {...props} visual={visual} />;
    case "keyfact":
      return <KeyFactScene {...props} visual={visual} />;
  }
}
