/**
 * Lane-packed timeline layout.
 *
 * Pure geometry for the swimlane chart. Each dated article's dot is placed on
 * a horizontal time axis, then its text label is assigned to the first "lane"
 * (horizontal row) whose previous label it does not overlap. This makes label
 * collisions impossible by construction.
 *
 * A lane is tracked as a right-edge x; a new label may reuse a lane only if it
 * starts past that edge plus `laneGap`. Labels sit beside their dot — to the
 * right by default, flipped to the left near the right edge so nothing
 * overflows or straddles the axis edge.
 *
 * Text width is approximated from a fixed monospace advance (`charWidth`) so no
 * DOM measurement is required, keeping this unit-testable without a browser.
 */

export interface LayoutPoint {
  slug: string;
  title: string;
  /** ISO 'YYYY-MM-DD'. */
  date: string;
}

export interface LayoutOptions {
  /** Canvas width in px at the current zoom. */
  width: number;
  padX: number;
  /** y of the (top) date axis. */
  axisY: number;
  /** y of the first lane's centre. */
  laneTop: number;
  rowHeight: number;
  dotRadius: number;
  /** Gap between a dot and its label. */
  labelGap: number;
  /** Minimum gap between labels sharing a lane. */
  laneGap: number;
  /** Approximate monospace advance width in px (slightly overestimated). */
  charWidth: number;
  /** Labels are truncated to this many characters. */
  labelMaxChars: number;
}

export interface PlacedLabel {
  slug: string;
  /** Dot centre x. */
  x: number;
  /** Lane centre y. */
  y: number;
  lane: number;
  /** Truncated title as rendered. */
  label: string;
  /** Text anchor x. */
  labelX: number;
  labelAnchor: 'start' | 'end';
  /** Approximate rendered label width in px. */
  labelWidth: number;
}

export interface TimelineLayout {
  items: PlacedLabel[];
  laneCount: number;
  canvasWidth: number;
  canvasHeight: number;
  axisY: number;
  /** Map an ISO date to its x position on the same scale the dots use. */
  project: (date: string) => number;
}

/** Truncate a title to `maxChars`, appending an ellipsis when clipped. */
export function truncateLabel(title: string, maxChars: number): string {
  return title.length > maxChars ? `${title.slice(0, maxChars - 1)}…` : title;
}

interface Box {
  point: LayoutPoint;
  x: number;
  lane: number;
  label: string;
  labelWidth: number;
  labelX: number;
  anchor: 'start' | 'end';
  start: number;
  end: number;
}

export function packTimeline(points: LayoutPoint[], opts: LayoutOptions): TimelineLayout {
  const {
    width,
    padX,
    axisY,
    laneTop,
    rowHeight,
    dotRadius,
    labelGap,
    laneGap,
    charWidth,
    labelMaxChars,
  } = opts;

  const innerLeft = padX;
  const innerRight = width - padX;

  // Chronological order; slug tie-break keeps identical dates deterministic.
  const sorted = [...points].sort(
    (a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug),
  );

  const min = sorted[0]?.date;
  const max = sorted[sorted.length - 1]?.date;
  const span = min && max && min !== max ? Date.parse(max) - Date.parse(min) : 0;
  const project = (date: string): number => {
    if (!span) return (innerLeft + innerRight) / 2;
    return innerLeft + ((Date.parse(date) - Date.parse(min!)) / span) * (innerRight - innerLeft);
  };

  // Pass 1 — dot x and the label box (side-aware), so packing sees each interval.
  const boxes: Box[] = sorted.map((point) => {
    const x = project(point.date);
    const label = truncateLabel(point.title, labelMaxChars);
    const labelWidth = label.length * charWidth;

    const rightStart = x + dotRadius + labelGap;
    const rightFits = rightStart + labelWidth <= innerRight;
    const leftEnd = x - dotRadius - labelGap;
    const leftFits = leftEnd - labelWidth >= innerLeft;

    if (rightFits || !leftFits) {
      return {
        point,
        x,
        lane: 0,
        label,
        labelWidth,
        labelX: rightStart,
        anchor: 'start',
        start: x - dotRadius,
        end: rightStart + labelWidth,
      };
    }
    return {
      point,
      x,
      lane: 0,
      label,
      labelWidth,
      labelX: leftEnd,
      anchor: 'end',
      start: leftEnd - labelWidth,
      end: x + dotRadius,
    };
  });

  // Pass 2 — greedy interval packing, left-to-right by interval start.
  const order = [...boxes].sort(
    (a, b) => a.start - b.start || a.point.slug.localeCompare(b.point.slug),
  );
  const laneEnds: number[] = [];
  for (const box of order) {
    let lane = laneEnds.findIndex((end) => box.start >= end + laneGap);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(box.end);
    } else {
      laneEnds[lane] = box.end;
    }
    box.lane = lane;
  }

  const items: PlacedLabel[] = boxes.map((box) => ({
    slug: box.point.slug,
    x: box.x,
    y: laneTop + box.lane * rowHeight,
    lane: box.lane,
    label: box.label,
    labelX: box.labelX,
    labelAnchor: box.anchor,
    labelWidth: box.labelWidth,
  }));

  const laneCount = laneEnds.length;

  return {
    items,
    laneCount,
    canvasWidth: width,
    canvasHeight: laneTop + Math.max(laneCount, 1) * rowHeight + 16,
    axisY,
    project,
  };
}
