"use client";

import { motion, useReducedMotion } from "framer-motion";
import { useMemo, useState } from "react";

type Day = { date: string; questions: number };

// Sequential blue, dark-mode steps (stronger = lighter against the dark surface); level 0 is the empty cell.
const LEVELS = ["rgb(var(--app-fg, 255 255 255) / 0.05)", "var(--heat-1, #184f95)", "var(--heat-2, #256abf)", "var(--heat-3, #3987e5)", "var(--heat-4, #6da7ec)"];
const WEEKDAYS = ["Mon", "", "Wed", "", "Fri", "", ""];

function level(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((value / max) * 4)));
}

function parse(day: string): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** Days arranged in Monday-first week columns, padded so the first column starts on a Monday. */
function toWeeks(days: Day[]): (Day | null)[][] {
  if (!days.length) return [];
  const offset = (parse(days[0].date).getUTCDay() + 6) % 7;
  const cells: (Day | null)[] = [...Array<null>(offset).fill(null), ...days];
  const weeks: (Day | null)[][] = [];
  for (let index = 0; index < cells.length; index += 7) {
    const week = cells.slice(index, index + 7);
    while (week.length < 7) week.push(null);
    weeks.push(week);
  }
  return weeks;
}

/** `unit` names what is counted per day (default "question"). */
export function ActivityHeatmap({ days, unit = "question" }: { days: Day[]; unit?: string }) {
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState<Day | null>(null);
  const weeks = useMemo(() => toWeeks(days), [days]);
  const max = Math.max(0, ...days.map((day) => day.questions));
  const activeDays = days.filter((day) => day.questions > 0).length;
  const months = weeks.map((week, column) => {
    const first = week.find((day): day is Day => day !== null);
    if (!first) return "";
    const date = parse(first.date);
    const previous = weeks[column - 1]?.find((day): day is Day => day !== null);
    return column === 0 || (previous && parse(previous.date).getUTCMonth() !== date.getUTCMonth())
      ? date.toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })
      : "";
  });

  return (
    <div>
      <div className="flex gap-2">
        <div className="grid shrink-0 grid-rows-[14px_repeat(7,minmax(0,1fr))] gap-[3px] pr-1 text-[10px] text-slate-500" aria-hidden>
          <span />
          {WEEKDAYS.map((label, index) => (
            <span key={index} className="flex items-center leading-none">{label}</span>
          ))}
        </div>
        <div className="grid min-w-0 flex-1 gap-[3px]" style={{ gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))` }} role="img" aria-label={`${activeDays} active days in the last ${days.length} days`}>
          {weeks.map((week, column) => (
            <div key={column} className="grid grid-rows-[14px_repeat(7,minmax(0,1fr))] gap-[3px]">
              <span className="truncate text-[10px] leading-[14px] text-slate-500" aria-hidden>{months[column]}</span>
              {week.map((day, row) =>
                day ? (
                  <motion.button
                    key={day.date}
                    type="button"
                    aria-label={`${day.questions} ${unit}${day.questions === 1 ? "" : "s"} on ${parse(day.date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}`}
                    onPointerEnter={() => setHovered(day)}
                    onPointerLeave={() => setHovered(null)}
                    onFocus={() => setHovered(day)}
                    onBlur={() => setHovered(null)}
                    className="aspect-square w-full rounded-[3px] outline-none ring-white/60 transition hover:ring-1 focus-visible:ring-2"
                    style={{ background: LEVELS[level(day.questions, max)] }}
                    initial={reduce ? false : { opacity: 0, scale: 0.4 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: column * 0.025 + row * 0.01, duration: 0.3 }}
                  />
                ) : (
                  <span key={`pad-${row}`} aria-hidden />
                ),
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-[11px] text-slate-500">
        <span className="min-h-4 tabular-nums text-slate-300" aria-live="polite">
          {hovered
            ? `${hovered.questions} ${unit}${hovered.questions === 1 ? "" : "s"} · ${parse(hovered.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}`
            : `${activeDays} active day${activeDays === 1 ? "" : "s"} in 12 weeks`}
        </span>
        <span className="flex items-center gap-1" aria-hidden>
          Less
          {LEVELS.map((color) => <span key={color} className="h-2.5 w-2.5 rounded-[2px]" style={{ background: color }} />)}
          More
        </span>
      </div>
    </div>
  );
}
