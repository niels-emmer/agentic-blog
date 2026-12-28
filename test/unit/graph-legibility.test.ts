import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_LABEL_CHARS,
  buildAdjacency,
  groupNodesByKind,
  revealedLabel,
  searchNodes,
  truncateLabel,
} from '@/lib/graph-types';
import type { GraphNode, GraphNodeKind } from '@/lib/graph-types';

/**
 * Pure logic behind the graph legibility fix: labels are revealed only for the
 * active node (so the fit-to-canvas overview is not a mat of colliding text),
 * and the narrow-screen explore list is built from the same GraphData.
 */

const node = (id: string, kind: GraphNodeKind, label: string): GraphNode => ({ id, kind, label });

test('revealedLabel reveals a label only for the active node', () => {
  const a = node('a', 'article', 'Alpha entry');
  const b = node('b', 'tag', 'oversight');
  assert.equal(revealedLabel(a, null), null, 'nothing to reveal without an active node');
  assert.equal(revealedLabel(a, 'a'), 'Alpha entry');
  assert.equal(revealedLabel(b, 'a'), null, 'a non-active node shows no label');
});

test('revealedLabel clips very long labels', () => {
  const long = node('a', 'article', 'x'.repeat(80));
  const out = revealedLabel(long, 'a');
  assert.ok(out, 'the active node still gets a label');
  assert.equal(out.length, MAX_LABEL_CHARS);
  assert.ok(out.endsWith('…'));
});

test('truncateLabel leaves short labels intact and clips long ones', () => {
  assert.equal(truncateLabel('short'), 'short');
  assert.equal(truncateLabel('x'.repeat(40)), `${'x'.repeat(33)}…`);
  assert.equal(truncateLabel('abcdef', 4), 'abc…');
});

test('buildAdjacency is undirected, deduped, sorted, and skips self-edges', () => {
  const adjacency = buildAdjacency([
    { source: 'a', target: 'b', relation: 'corroborates' },
    { source: 'b', target: 'a' }, // same link, authored the other way
    { source: 'a', target: 'c' },
    { source: 'a', target: 'a' }, // self-edge is ignored
  ]);
  assert.deepEqual(adjacency.get('a'), ['b', 'c']);
  assert.deepEqual(adjacency.get('b'), ['a']);
  assert.deepEqual(adjacency.get('c'), ['a']);
  assert.equal(adjacency.has('z'), false, 'unreferenced nodes have no entry');
});

test('groupNodesByKind follows KIND_META order and sorts each group by label', () => {
  const groups = groupNodesByKind([
    node('t1', 'tag', 'beta'),
    node('c1', 'article', 'Alpha'),
    node('c2', 'article', 'Beta'),
    node('t2', 'tag', 'alpha'),
  ]);
  assert.deepEqual(
    groups.map((g) => g.kind),
    ['article', 'tag'],
  );
  assert.deepEqual(
    groups[0].nodes.map((n) => n.label),
    ['Alpha', 'Beta'],
  );
  assert.deepEqual(
    groups[1].nodes.map((n) => n.label),
    ['alpha', 'beta'],
  );
});

test('searchNodes matches case-insensitively on a trimmed query', () => {
  const nodes = [node('a', 'article', 'Reward Hacking'), node('b', 'tag', 'oversight')];
  assert.deepEqual(searchNodes(nodes, ''), nodes, 'empty query shows everything');
  assert.deepEqual(searchNodes(nodes, '   '), nodes, 'whitespace-only query shows everything');
  assert.deepEqual(searchNodes(nodes, 'reward'), [nodes[0]]);
  assert.deepEqual(searchNodes(nodes, '  SIGHT  '), [nodes[1]]);
  assert.deepEqual(searchNodes(nodes, 'no-match-here'), []);
});
