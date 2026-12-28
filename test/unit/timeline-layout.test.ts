import { test } from 'node:test';
import assert from 'node:assert/strict';

import { packTimeline, truncateLabel, type LayoutOptions, type PlacedLabel } from '@/lib/timeline-layout';

const OPTS: LayoutOptions = {
  width: 960,
  padX: 40,
  axisY: 26,
  laneTop: 48,
  rowHeight: 22,
  dotRadius: 4,
  labelGap: 8,
  laneGap: 14,
  charWidth: 6.8,
  labelMaxChars: 30,
};

/** The horizontal footprint a label occupies: dot edge to text edge. */
function footprint(item: PlacedLabel): [number, number] {
  return item.labelAnchor === 'start'
    ? [item.x, item.labelX + item.labelWidth]
    : [item.labelX - item.labelWidth, item.x];
}

test('truncateLabel clips with an ellipsis', () => {
  assert.equal(truncateLabel('short', 30), 'short');
  const out = truncateLabel('x'.repeat(40), 30);
  assert.equal(out.length, 30);
  assert.ok(out.endsWith('…'));
});

test('packTimeline places every point exactly once', () => {
  const points = [
    { slug: 'a', title: 'Alpha', date: '2026-09-20' },
    { slug: 'b', title: 'Beta', date: '2026-09-20' },
    { slug: 'c', title: 'Gamma', date: '2026-09-27' },
  ];
  const layout = packTimeline(points, OPTS);
  assert.equal(layout.items.length, points.length);
  assert.deepEqual(
    [...layout.items.map((i) => i.slug)].sort(),
    ['a', 'b', 'c'],
  );
});

test('a single point is centered on the axis', () => {
  const layout = packTimeline([{ slug: 'a', title: 'Alpha', date: '2026-09-20' }], OPTS);
  assert.equal(layout.items[0].x, (OPTS.padX + (OPTS.width - OPTS.padX)) / 2);
  assert.equal(layout.laneCount, 1);
});

test('entries sharing a date occupy distinct lanes', () => {
  const layout = packTimeline(
    [
      { slug: 'a', title: 'Alpha', date: '2026-09-20' },
      { slug: 'b', title: 'Beta', date: '2026-09-20' },
      { slug: 'c', title: 'Gamma', date: '2026-09-20' },
    ],
    OPTS,
  );
  assert.equal(new Set(layout.items.map((i) => i.lane)).size, 3);
});

test('labels near the right edge flip to the left of their dot', () => {
  const layout = packTimeline(
    [
      { slug: 'a', title: 'early entry', date: '2026-01-01' },
      { slug: 'z', title: 'a final entry with a fairly long title', date: '2026-12-31' },
    ],
    OPTS,
  );
  const last = layout.items.find((i) => i.slug === 'z');
  assert.ok(last);
  assert.equal(last.labelAnchor, 'end');
});

test('labels never overlap within a lane (dense cluster)', () => {
  const dates = [
    '2026-09-20',
    '2026-09-22',
    '2026-09-23',
    '2026-09-24',
    '2026-09-25',
    '2026-09-26',
    '2026-09-27',
    '2026-09-28',
  ];
  const points: { slug: string; title: string; date: string }[] = [];
  let n = 0;
  for (const date of dates) {
    for (let i = 0; i < 6; i += 1) {
      n += 1;
      points.push({ slug: `s${n}`, title: `A fairly long entry title number ${n}`, date });
    }
  }

  const layout = packTimeline(points, OPTS);

  const lanes = new Map<number, [number, number][]>();
  for (const item of layout.items) {
    const arr = lanes.get(item.lane) ?? [];
    arr.push(footprint(item));
    lanes.set(item.lane, arr);
  }
  for (const [lane, footprints] of lanes) {
    footprints.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < footprints.length; i += 1) {
      assert.ok(
        footprints[i][0] >= footprints[i - 1][1],
        `lane ${lane}: [${footprints[i - 1]}] overlaps [${footprints[i]}]`,
      );
    }
  }
});

test('project maps the earliest and latest dates onto the axis ends', () => {
  const layout = packTimeline(
    [
      { slug: 'a', title: 'Alpha', date: '2026-01-01' },
      { slug: 'b', title: 'Beta', date: '2026-12-31' },
    ],
    OPTS,
  );
  assert.equal(layout.project('2026-01-01'), OPTS.padX);
  assert.equal(layout.project('2026-12-31'), OPTS.width - OPTS.padX);
});
