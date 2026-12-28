'use client';

import { useMemo, useState } from 'react';
import { MONO_KICKER } from '@/lib/typography';

import { formatDayKey, formatMonthKey, monthRange } from '@/lib/dates';
import type { TimelinePoint } from '@/lib/insights';
import { packTimeline } from '@/lib/timeline-layout';

/* Canvas geometry. Width grows with the date span AND the zoom level, while
 * fonts stay fixed — so "zoom" spreads the time axis without scaling text (the
 * old uniform SVG scale could never relieve label overlap). */
const BASE_WIDTH = 960;
const PX_PER_DAY = 32;
const PAD_X = 40;
const AXIS_Y = 26;
const LANE_TOP = 48;
const ROW_HEIGHT = 22;
const DOT_R = 4;
const LABEL_GAP = 8;
const LANE_GAP = 14;
const LABEL_FONT_SIZE = 11;
const CHAR_WIDTH = 6.8;
const LABEL_MAX_CHARS = 30;

const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;

const STATUS_COLORS: Record<string, string> = {
  draft: '#fcd34d',
  published: 'var(--color-signal)',
  archived: '#7dd3fc',
};

const STATUS_LABELS: Record<string, string> = {
  draft: 'Draft',
  published: 'Published',
  archived: 'Archived',
};

function statusColor(status: string): string {
  return STATUS_COLORS[status] ?? 'var(--color-muted)';
}

/**
 * Article timeline: every dated article as a dot on a horizontal time axis,
 * colored by status. Each dot's title sits beside it in a "lane" chosen so
 * labels never overlap — the lane packer guarantees this for any dataset.
 * Zoom widens the time axis only (labels stay fixed size); scroll horizontally
 * to pan. On narrow screens the chart collapses to an overlap-free,
 * month-grouped vertical list.
 */
export function ArticleTimeline({ timeline }: { timeline: TimelinePoint[] }) {
  const dated = useMemo(() => timeline.filter((p) => p.date !== null), [timeline]);
  const undated = useMemo(() => timeline.filter((p) => p.date === null), [timeline]);

  const [active, setActive] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const visible = dated;

  const layout = useMemo(() => {
    const dates = visible.map((p) => p.date as string).sort();
    const min = dates[0];
    const max = dates[dates.length - 1];
    const spanDays = min && max ? (Date.parse(max) - Date.parse(min)) / 86_400_000 : 0;
    const width = Math.max(BASE_WIDTH, spanDays * PX_PER_DAY) * zoom;
    return packTimeline(
      visible.map((p) => ({ slug: p.slug, title: p.title, date: p.date as string })),
      {
        width,
        padX: PAD_X,
        axisY: AXIS_Y,
        laneTop: LANE_TOP,
        rowHeight: ROW_HEIGHT,
        dotRadius: DOT_R,
        labelGap: LABEL_GAP,
        laneGap: LANE_GAP,
        charWidth: CHAR_WIDTH,
        labelMaxChars: LABEL_MAX_CHARS,
      },
    );
  }, [visible, zoom]);

  // Axis ticks: day ticks for short spans (≤45 days), month ticks otherwise.
  const ticks = useMemo(() => {
    const dates = visible.map((p) => p.date as string).sort();
    const min = dates[0];
    const max = dates[dates.length - 1];
    if (!min || !max) return [];
    const clamp = (x: number) => Math.min(Math.max(x, PAD_X), layout.canvasWidth - PAD_X);
    const spanDays = (Date.parse(max) - Date.parse(min)) / 86_400_000;
    const out: { key: string; x: number; label: string | null }[] = [];
    if (spanDays > 0 && spanDays <= 45) {
      const start = Date.parse(min);
      const end = Date.parse(max);
      const labelEvery = Math.max(1, Math.ceil(spanDays / 18));
      let i = 0;
      for (let t = start; t <= end; t += 86_400_000, i += 1) {
        const iso = new Date(t).toISOString().slice(0, 10);
        out.push({
          key: iso,
          x: clamp(layout.project(iso)),
          label: i % labelEvery === 0 ? formatDayKey(iso) : null,
        });
      }
    } else {
      for (const key of monthRange(min.slice(0, 7), max.slice(0, 7))) {
        out.push({ key, x: clamp(layout.project(`${key}-01`)), label: formatMonthKey(key) });
      }
    }
    return out;
  }, [visible, layout]);

  const bySlug = useMemo(() => new Map(visible.map((p) => [p.slug, p])), [visible]);
  const activeItem = active ? layout.items.find((i) => i.slug === active) : undefined;
  const activePoint = active ? bySlug.get(active) : undefined;

  // Month groups for the narrow-screen vertical list.
  const groups = useMemo(() => {
    const map = new Map<string, TimelinePoint[]>();
    for (const p of visible) {
      const key = (p.date as string).slice(0, 7);
      const arr = map.get(key) ?? [];
      arr.push(p);
      map.set(key, arr);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [visible]);

  return (
    <div className="px-6 sm:px-10">
      <div className="mx-auto max-w-5xl">
        <h2 className={`${MONO_KICKER} mt-10 text-signal`}>
          Article timeline
        </h2>
        <p className="mt-2 text-sm text-muted">
          Dated articles along the site&apos;s timeline, colored by status — every label is placed
          on its own row so nothing overlaps.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
          {Object.entries(STATUS_LABELS)
            .filter(([key]) => dated.some((p) => p.status === key))
            .map(([key, label]) => (
              <span key={key} className="inline-flex items-center gap-1.5 font-mono text-xs text-muted">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: statusColor(key) }}
                />
                {label}
              </span>
            ))}
        </div>

        <div className="mt-4 hidden items-center gap-2 md:flex">
          <span className="font-mono text-xs text-muted">Zoom</span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
            disabled={zoom <= ZOOM_MIN}
            aria-label="Zoom out"
            className="focus-ring rounded-full border border-white/10 px-3 py-1 font-mono text-xs text-muted transition hover:border-signal/40 hover:text-signal disabled:cursor-not-allowed disabled:opacity-40"
          >
            −
          </button>
          <span className="w-12 text-center font-mono text-xs text-muted">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
            disabled={zoom >= ZOOM_MAX}
            aria-label="Zoom in"
            className="focus-ring rounded-full border border-white/10 px-3 py-1 font-mono text-xs text-muted transition hover:border-signal/40 hover:text-signal disabled:cursor-not-allowed disabled:opacity-40"
          >
            +
          </button>
        </div>

        {visible.length === 0 ? (
          <p className="mt-4 font-mono text-xs text-muted">
            No dated articles yet.
          </p>
        ) : (
          <>
            {/* Wide screens: lane-packed swimlane chart. */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <svg
                viewBox={`0 0 ${layout.canvasWidth} ${layout.canvasHeight}`}
                width={layout.canvasWidth}
                height={layout.canvasHeight}
                className="block"
                role="img"
                aria-label="Timeline of articles"
              >
                {ticks.map(({ key, x: tickX, label }) => (
                  <g key={key}>
                    <line
                      x1={tickX}
                      y1={layout.axisY}
                      x2={tickX}
                      y2={layout.canvasHeight - 8}
                      style={{ stroke: 'var(--color-line)' }}
                      strokeWidth={1}
                      opacity={0.5}
                    />
                    <text
                      x={tickX}
                      y={layout.axisY - 8}
                      fontSize={10}
                      textAnchor="middle"
                      style={{ fontFamily: 'var(--font-mono)', fill: 'var(--color-muted)' }}
                    >
                      {label}
                    </text>
                  </g>
                ))}
                {/* Date axis */}
                <line
                  x1={PAD_X}
                  y1={layout.axisY}
                  x2={layout.canvasWidth - PAD_X}
                  y2={layout.axisY}
                  style={{ stroke: 'var(--color-muted)' }}
                  strokeWidth={1}
                  opacity={0.6}
                />

                {layout.items.map((item) => {
                  const point = bySlug.get(item.slug);
                  if (!point) return null;
                  const isActive = active === item.slug;
                  return (
                    <g
                      key={item.slug}
                      onMouseEnter={() => setActive(item.slug)}
                      onMouseLeave={() => setActive(null)}
                      onFocus={() => setActive(item.slug)}
                      onBlur={() => setActive(null)}
                      style={{ cursor: 'pointer' }}
                    >
                      {/* Leader from dot to its label */}
                      <line
                        x1={Math.min(item.x, item.labelX)}
                        y1={item.y}
                        x2={Math.max(item.x, item.labelX)}
                        y2={item.y}
                        style={{ stroke: 'var(--color-muted)' }}
                        strokeWidth={1}
                        opacity={0.25}
                      />
                      {isActive && (
                        <circle
                          cx={item.x}
                          cy={item.y}
                          r={8}
                          fill="none"
                          style={{ stroke: 'var(--color-signal)' }}
                          strokeWidth={1.5}
                          opacity={0.9}
                        />
                      )}
                      <a href={`/articles/${item.slug}`} aria-label={point.title}>
                        <circle
                          cx={item.x}
                          cy={item.y}
                          r={DOT_R}
                          style={{ fill: statusColor(point.status) }}
                          opacity={0.9}
                        />
                        <text
                          x={item.labelX}
                          y={item.y}
                          fontSize={LABEL_FONT_SIZE}
                          textAnchor={item.labelAnchor}
                          dominantBaseline="central"
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fill: isActive ? 'var(--color-signal)' : 'var(--color-muted)',
                          }}
                        >
                          {item.label}
                        </text>
                      </a>
                    </g>
                  );
                })}

                {activeItem && activePoint && (
                  <g pointerEvents="none">
                    <rect
                      x={Math.min(Math.max(activeItem.x, 120), layout.canvasWidth - 120) - 120}
                      y={Math.max(activeItem.y - 46, 4)}
                      width={240}
                      height={32}
                      rx={4}
                      style={{ fill: 'var(--color-ink)', stroke: 'var(--color-signal)' }}
                      strokeWidth={1}
                      opacity={0.95}
                    />
                    <text
                      x={Math.min(Math.max(activeItem.x, 120), layout.canvasWidth - 120)}
                      y={Math.max(activeItem.y - 30, 18)}
                      fontSize={10}
                      textAnchor="middle"
                      style={{ fontFamily: 'var(--font-mono)', fill: 'var(--color-signal)' }}
                    >
                      {activePoint.title.length > 38
                        ? `${activePoint.title.slice(0, 37)}…`
                        : activePoint.title}
                    </text>
                    <text
                      x={Math.min(Math.max(activeItem.x, 120), layout.canvasWidth - 120)}
                      y={Math.max(activeItem.y - 18, 30)}
                      fontSize={9}
                      textAnchor="middle"
                      style={{ fontFamily: 'var(--font-mono)', fill: 'var(--color-muted)' }}
                    >
                      {formatDayKey(activePoint.date as string)} ·{' '}
                      {STATUS_LABELS[activePoint.status] ?? activePoint.status}
                    </text>
                  </g>
                )}
              </svg>
            </div>

            {/* Narrow screens: overlap-free month-grouped list. */}
            <div className="mt-4 md:hidden">
              {groups.map(([month, points]) => (
                <div key={month} className="mt-4 first:mt-0">
                  <p className={`${MONO_KICKER} text-muted`}>
                    {formatMonthKey(month)}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {points.map((point) => (
                      <li key={point.slug} className="flex items-baseline gap-2">
                        <span
                          className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: statusColor(point.status) }}
                        />
                        <span className="shrink-0 font-mono text-xs text-muted">
                          {formatDayKey(point.date as string)}
                        </span>
                        <a
                          href={`/articles/${point.slug}`}
                          className="focus-ring rounded font-mono text-xs text-paper transition hover:text-signal"
                        >
                          {point.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </>
        )}

        {undated.length > 0 && (
          <div className="mt-6">
            <p className={`${MONO_KICKER} text-muted`}>
              Undated ({undated.length})
            </p>
            <ul className="mt-2 space-y-1">
              {undated.map((point) => (
                <li key={point.slug} className="font-mono text-xs text-muted">
                  <a href={`/articles/${point.slug}`} className="focus-ring rounded transition hover:text-signal">
                    {point.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-4 text-xs text-muted">
          <span className="md:hidden">
            Articles grouped by month. Tap to open an article.
          </span>
          <span className="hidden md:inline">
            Hover a dot for details; click to open the article. Scroll horizontally to pan; use
            the zoom controls to widen the time axis. Articles without a parseable date are listed
            below.
          </span>
        </p>
      </div>
    </div>
  );
}
