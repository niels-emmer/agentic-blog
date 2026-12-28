import { test } from 'node:test';
import assert from 'node:assert/strict';

import type { Article } from '@/content/articles';
import { buildHeatmap, buildTimeline, buildVelocity } from '@/lib/insights';

function cs(overrides: Partial<Article> & { slug: string }): Article {
  return {
    title: overrides.slug,
    dek: 'A dek',
    logged: '2026-09-16',
    status: 'published',
    tags: ['oversight'],
    sections: [{ heading: 'H', paragraphs: ['P'] }],
    ...overrides,
  };
}

test('buildTimeline sorts dated entries ascending and undated last', () => {
  const timeline = buildTimeline([
    cs({ slug: 'c', logged: '2026-09-16' }),
    cs({ slug: 'a', logged: '2026-03-01' }),
    cs({ slug: 'undated', logged: 'nonsense' }),
    cs({ slug: 'b', logged: '2026-06-10' }),
  ]);

  assert.deepEqual(
    timeline.map((p) => p.slug),
    ['a', 'b', 'c', 'undated'],
  );
  assert.equal(timeline[0].date, '2026-03-01');
  assert.equal(timeline[3].date, null);
});

test('buildTimeline falls back to eventDate when logged is unparseable', () => {
  const timeline = buildTimeline([
    cs({ slug: 'x', logged: 'nonsense', eventDate: 'May–Jun 2026 (incident)' }),
  ]);
  assert.equal(timeline[0].date, '2026-05-01');
});

test('buildTimeline carries tags', () => {
  const timeline = buildTimeline([
    cs({ slug: 'x', tags: ['reward hacking'] }),
  ]);
  assert.deepEqual(timeline[0].tags, ['reward hacking']);
});

test('buildHeatmap buckets tag × month counts', () => {
  const heatmap = buildHeatmap([
    cs({ slug: 'a', logged: '2026-09-04', tags: ['reward hacking', 'oversight'] }),
    cs({ slug: 'b', logged: '2026-09-16', tags: ['reward hacking'] }),
    cs({ slug: 'c', logged: '2026-10-02', tags: ['oversight'] }),
  ]);

  assert.deepEqual(heatmap.tags, ['oversight', 'reward hacking'], 'ordered alphabetically');
  assert.deepEqual(heatmap.months, ['2026-09', '2026-10'], 'contiguous months');

  const cell = (tag: string, month: string) =>
    heatmap.cells.find((c) => c.tag === tag && c.month === month);
  assert.equal(cell('reward hacking', '2026-09')?.count, 2);
  assert.equal(cell('oversight', '2026-09')?.count, 1);
  assert.equal(cell('oversight', '2026-10')?.count, 1);
  assert.equal(cell('reward hacking', '2026-10'), undefined, 'zero cells omitted');
});

test('buildHeatmap fills gaps in the month range', () => {
  const heatmap = buildHeatmap([
    cs({ slug: 'a', logged: '2026-01-10' }),
    cs({ slug: 'b', logged: '2026-04-10' }),
  ]);
  assert.deepEqual(heatmap.months, ['2026-01', '2026-02', '2026-03', '2026-04']);
});

test('buildHeatmap sorts rows alphabetically regardless of frequency', () => {
  const heatmap = buildHeatmap([
    cs({ slug: 'a', logged: '2026-09-01', tags: ['zebra'] }),
    cs({ slug: 'b', logged: '2026-09-01', tags: ['zebra'] }),
    cs({ slug: 'c', logged: '2026-09-01', tags: ['zebra'] }),
    cs({ slug: 'd', logged: '2026-09-01', tags: ['apple'] }),
  ]);
  assert.deepEqual(heatmap.tags, ['apple', 'zebra'], 'alphabetical, not by frequency');
});

test('buildHeatmap caps rows at the top 12 tags by frequency', () => {
  const entries = [];
  for (let i = 0; i < 15; i += 1) {
    entries.push(cs({ slug: `e${i}`, tags: [`tag-${i}`] }));
  }
  // Give tag-0 extra weight so the top-12 cut is deterministic.
  entries.push(cs({ slug: 'extra', tags: ['tag-0'] }));
  const heatmap = buildHeatmap(entries);
  assert.equal(heatmap.tags.length, 12);
  assert.equal(heatmap.tags[0], 'tag-0');
  // Tie-break is lexicographic, so the last count-1 tags alphabetically drop.
  assert.ok(!heatmap.tags.includes('tag-9'), 'lowest-frequency tags dropped');
});

test('buildHeatmap excludes undated entries', () => {
  const heatmap = buildHeatmap([
    cs({ slug: 'dated', logged: '2026-09-16' }),
    cs({ slug: 'undated', logged: 'nonsense' }),
  ]);
  assert.deepEqual(heatmap.months, ['2026-09']);
  assert.equal(heatmap.cells.length, 1);
});

test('buildVelocity computes first/last seen, count, and recentCount', () => {
  const velocity = buildVelocity([
    cs({ slug: 'a', logged: '2026-01-10', tags: ['reward hacking'] }),
    cs({ slug: 'b', logged: '2026-02-10', tags: ['reward hacking'] }),
    cs({ slug: 'c', logged: '2026-03-10', tags: ['reward hacking'] }),
    cs({ slug: 'd', logged: '2026-04-10', tags: ['reward hacking'] }),
    cs({ slug: 'e', logged: '2026-04-12', tags: ['oversight'] }),
  ]);

  const rh = velocity.find((v) => v.tag === 'reward hacking');
  assert.ok(rh);
  assert.equal(rh.firstSeen, '2026-01');
  assert.equal(rh.lastSeen, '2026-04');
  assert.equal(rh.count, 4);
  // Dataset max month is 2026-04; the last 3 months are 02, 03, 04.
  assert.equal(rh.recentCount, 3);

  const ov = velocity.find((v) => v.tag === 'oversight');
  assert.ok(ov);
  assert.equal(ov.firstSeen, '2026-04');
  assert.equal(ov.lastSeen, '2026-04');
  assert.equal(ov.count, 1);
  assert.equal(ov.recentCount, 1);
});

test('buildVelocity sorts by count descending', () => {
  const velocity = buildVelocity([
    cs({ slug: 'a', logged: '2026-01-10', tags: ['rare'] }),
    cs({ slug: 'b', logged: '2026-01-10', tags: ['common'] }),
    cs({ slug: 'c', logged: '2026-02-10', tags: ['common'] }),
  ]);
  assert.deepEqual(
    velocity.map((v) => v.tag),
    ['common', 'rare'],
  );
});

test('buildVelocity handles undated entries (counted, no months)', () => {
  const velocity = buildVelocity([
    cs({ slug: 'a', logged: 'nonsense', tags: ['ghost'] }),
  ]);
  const ghost = velocity.find((v) => v.tag === 'ghost');
  assert.ok(ghost);
  assert.equal(ghost.count, 1);
  assert.equal(ghost.firstSeen, null);
  assert.equal(ghost.lastSeen, null);
  assert.equal(ghost.recentCount, 0);
});