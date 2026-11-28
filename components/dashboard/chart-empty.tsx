import type { ReactNode } from "react";

import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";

// What a dashboard chart shows before there is anything to chart: a small
// drawing of the chart that will be there, a title, and one line saying what
// fills it. It takes the same height as the chart, so the card does not change
// shape after the first send.

export function ChartEmpty({
  art,
  title,
  description,
  className,
}: {
  art: ReactNode;
  title: string;
  description: string;
  className?: string;
}) {
  return (
    <Empty className={cn("h-56 gap-0 border-0 p-6", className)}>
      <EmptyHeader className="gap-1.5">
        <EmptyMedia className="mb-3">{art}</EmptyMedia>
        <EmptyTitle className="text-base">{title}</EmptyTitle>
        <EmptyDescription className="max-w-xs">{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

/** A small area chart: a grid, and the delivered and opened lines, dashed. */
export function AreaChartArt() {
  const delivered = "M6 46 C 20 46, 26 16, 40 18 S 62 40, 76 30 S 100 8, 122 12";
  const opened = "M6 52 C 20 52, 28 32, 42 34 S 64 48, 78 42 S 102 26, 122 28";
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 128 64"
      // The gradient below takes the svg's own colour, so set it here.
      className="h-16 w-32 overflow-visible text-sky-600 dark:text-sky-400"
      fill="none"
    >
      <defs>
        <linearGradient id="chart-empty-area" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="text-muted-foreground" stroke="currentColor" strokeOpacity="0.18">
        {[14, 30, 46].map((y) => (
          <line key={y} x1="2" x2="126" y1={y} y2={y} strokeWidth="0.75" />
        ))}
        <line x1="2" x2="126" y1="60" y2="60" strokeWidth="0.75" strokeOpacity="0.32" />
      </g>
      <g className="text-sky-600 dark:text-sky-400">
        <path d={`${delivered} L122 60 L6 60 Z`} fill="url(#chart-empty-area)" />
        <path
          d={delivered}
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="3 3"
          strokeLinecap="round"
        />
      </g>
      <path
        d={opened}
        className="text-emerald-600 dark:text-emerald-400"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeDasharray="3 3"
        strokeLinecap="round"
      />
    </svg>
  );
}

// Corner `i` of a hexagon of radius `r` around (0, 0), starting at the top.
function corner(i: number, r: number) {
  const angle = ((-90 + i * 60) * Math.PI) / 180;
  return `${(Math.cos(angle) * r).toFixed(2)},${(Math.sin(angle) * r).toFixed(2)}`;
}

function hexagon(radii: number[]) {
  return radii.map((r, i) => corner(i, r)).join(" ");
}

/** A small radar chart: the web, and one example polygon, dashed. */
export function RadarChartArt() {
  return (
    <svg
      aria-hidden="true"
      viewBox="-32 -32 64 64"
      className="size-16 overflow-visible"
      fill="none"
    >
      <g className="text-muted-foreground" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.75">
        {[30, 20, 10].map((r) => (
          <polygon key={r} points={hexagon(Array(6).fill(r))} />
        ))}
        {Array.from({ length: 6 }, (_, i) => {
          const [x, y] = corner(i, 30).split(",");
          return <line key={i} x1="0" y1="0" x2={x} y2={y} />;
        })}
      </g>
      <polygon
        points={hexagon([24, 16, 27, 13, 21, 17])}
        className="text-violet-600 dark:text-violet-400"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeDasharray="3 2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}
