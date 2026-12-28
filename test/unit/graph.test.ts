import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { Article } from '@/content/articles';

const tempDir = mkdtempSync(path.join(tmpdir(), 'eal-graph-test-'));
process.env.DB_PATH = path.join(tempDir, 'test.db');
process.env.SEED_SAMPLE = '1';

const db = await import('@/lib/db');
const { buildGraph } = await import('@/lib/graph');
const { computeZoomTarget } = await import('@/lib/graph-types');

after(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

const sample: Omit<Article, 'slug'> = {
  title: 'Graph test entry',
  dek: 'A dek',
  logged: '2026-09-10',
  status: 'published',
  tags: ['oversight'],
  sections: [{ heading: 'H', paragraphs: ['P'] }],
};

test('buildGraph derives article/tag nodes and their edges', () => {
  db.createArticle({ ...sample, slug: 'graph-b', title: 'Graph B' });
  db.createArticle({
    ...sample,
    slug: 'graph-a',
    title: 'Graph A',
    relations: [{ type: 'corroborates', targetSlug: 'graph-b' }],
  });

  const graph = buildGraph();

  const kinds = new Set(graph.nodes.map((n) => n.kind));
  assert.ok(kinds.has('article'));
  assert.ok(kinds.has('tag'));
  assert.equal(kinds.size, 2);

  const articleNodes = graph.nodes.filter((n) => n.kind === 'article');
  assert.equal(articleNodes.length, 3, 'two fixtures + the seeded welcome entry');

  // Tag nodes use the display label, not the slugified id.
  const tag = graph.nodes.find((n) => n.kind === 'tag' && n.id === 'tag:oversight');
  assert.equal(tag?.label, 'oversight');

  // Article -> tag edge.
  assert.ok(graph.edges.some((e) => e.source === 'graph-a' && e.target === 'tag:oversight'));
  // Article -> article relation edge carries the relation type, authored direction only.
  assert.ok(
    graph.edges.some((e) => e.source === 'graph-a' && e.target === 'graph-b' && e.relation === 'corroborates'),
  );
  assert.ok(
    !graph.edges.some((e) => e.source === 'graph-b' && e.target === 'graph-a'),
    'the inverse relation must not be duplicated as a separate edge',
  );

  // Nodes carry the article slug for linking.
  const articleA = graph.nodes.find((n) => n.id === 'graph-a');
  assert.equal(articleA?.slug, 'graph-a');
  assert.equal(articleA?.status, 'published');

  db.deleteArticle('graph-a');
  db.deleteArticle('graph-b');
});

test('buildGraph emits no self-edges and no duplicate edges', () => {
  db.createArticle({
    ...sample,
    slug: 'graph-self',
    tags: ['oversight', 'oversight'], // deduped by the Set in buildGraph
  });
  const graph = buildGraph();
  assert.ok(
    graph.edges.every((e) => e.source !== e.target),
    'no self-edges',
  );
  const keys = new Set(graph.edges.map((e) => `${e.source}|${e.target}|${e.relation ?? ''}`));
  assert.equal(keys.size, graph.edges.length, 'no duplicate edges');
  db.deleteArticle('graph-self');
});

test('buildGraph reflects relation edges after update and cascade delete', () => {
  db.createArticle({ ...sample, slug: 'graph-c', title: 'C' });
  db.createArticle({
    ...sample,
    slug: 'graph-d',
    title: 'D',
    relations: [{ type: 'escalates', targetSlug: 'graph-c' }],
  });

  let graph = buildGraph();
  assert.ok(
    graph.edges.some((e) => e.source === 'graph-d' && e.target === 'graph-c' && e.relation === 'escalates'),
  );

  // Update replaces relations.
  db.updateArticle('graph-d', { ...sample, slug: 'graph-d', title: 'D v2', relations: [] });
  graph = buildGraph();
  assert.ok(
    !graph.edges.some((e) => e.source === 'graph-d' && e.relation),
    'relation edge must be gone after update',
  );

  // Deleting the target cascades the edge away.
  db.createArticle({
    ...sample,
    slug: 'graph-e',
    title: 'E',
    relations: [{ type: 'relates', targetSlug: 'graph-c' }],
  });
  db.deleteArticle('graph-c');
  graph = buildGraph();
  assert.ok(!graph.edges.some((e) => e.target === 'graph-c'), 'edge to deleted entry must not render');

  db.deleteArticle('graph-d');
  db.deleteArticle('graph-e');
});

test('computeZoomTarget picks a readable zoom level for the click-to-zoom toggle', () => {
  const pos = (x: number, y: number) => ({ x, y });
  const node = (id: string, label: string, kind: 'article' | 'tag' = 'article') => ({ id, kind, label });

  // Well-separated nodes need no zoom at all -> clamped to the 2x floor.
  const sparse = new Map([
    ['a', pos(100, 100)],
    ['b', pos(800, 500)],
  ]);
  assert.equal(computeZoomTarget(sparse, [node('a', 'A'), node('b', 'B')]), 2);

  // Two nodes whose labels overlap force a zoom above the floor.
  const tight = new Map([
    ['a', pos(100, 100)],
    ['b', pos(140, 100)], // 40px apart, labels ~60px wide each
  ]);
  const tightTarget = computeZoomTarget(tight, [node('a', 'A long label'), node('b', 'B long label')]);
  assert.ok(tightTarget > 2, `expected >2x for overlapping labels, got ${tightTarget}`);

  // Near-coincident nodes are capped so the zoom never becomes absurd.
  const coincident = new Map([
    ['a', pos(100, 100)],
    ['b', pos(101, 100)],
  ]);
  assert.equal(computeZoomTarget(coincident, [node('a', 'A'), node('b', 'B')]), 4);

  // Empty / single-node graphs fall back to the floor.
  assert.equal(computeZoomTarget(new Map(), []), 2);
  assert.equal(computeZoomTarget(new Map([['a', pos(100, 100)]]), [node('a', 'A')]), 2);
});