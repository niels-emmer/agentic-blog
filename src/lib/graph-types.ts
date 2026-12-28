/**
 * Knowledge-graph shared types and node metadata — deliberately free of any
 * `db` import so client components can consume it without pulling in
 * `node:sqlite`. The builder lives in `src/lib/graph.ts`.
 */

export type GraphNodeKind = 'article' | 'tag';

export interface GraphNode {
  id: string;
  kind: GraphNodeKind;
  label: string;
  /** Set for article nodes — links to the article page. */
  slug?: string;
  logged?: string;
  status?: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  /** Relation type when the edge is an explicit link between articles. */
  relation?: string;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export const KIND_META: Record<GraphNodeKind, { label: string; color: string }> = {
  article: { label: 'Articles', color: 'var(--color-signal)' },
  tag: { label: 'Tags', color: 'var(--color-muted)' },
};

/** Node circle radius in layout units, per kind. */
export const RADIUS: Record<GraphNodeKind, number> = { article: 7, tag: 5 };

/** Approx. rendered width of one label character (mono 10px ≈ 6px/char). */
const CHAR_W = 6;
export const MAX_LABEL_CHARS = 34;

/** Clip a node label to `maxChars`, ending with an ellipsis when clipped. */
export function truncateLabel(label: string, maxChars: number = MAX_LABEL_CHARS): string {
  return label.length > maxChars ? `${label.slice(0, maxChars - 1)}…` : label;
}

/**
 * The label to paint beside a node: only the currently active node's label is
 * revealed, and only while it is active (hover, keyboard focus or touch
 * long-press). At the fit-to-canvas overview zoom every label would otherwise
 * collide into an unreadable mat, so nothing is shown until a node is active.
 */
export function revealedLabel(node: GraphNode, activeId: string | null): string | null {
  return node.id === activeId ? truncateLabel(node.label) : null;
}

/**
 * Undirected adjacency over the graph's edges: `node id -> sorted, unique
 * neighbour ids` (self-edges skipped). Powers the narrow-screen explore list.
 */
export function buildAdjacency(edges: GraphEdge[]): Map<string, string[]> {
  const sets = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === b) return;
    let set = sets.get(a);
    if (!set) {
      set = new Set<string>();
      sets.set(a, set);
    }
    set.add(b);
  };
  for (const edge of edges) {
    link(edge.source, edge.target);
    link(edge.target, edge.source);
  }
  const out = new Map<string, string[]>();
  for (const [id, set] of sets) out.set(id, [...set].sort());
  return out;
}

/**
 * Group nodes by kind in `KIND_META` order, each group sorted by label and
 * empty groups dropped.
 */
export function groupNodesByKind(nodes: GraphNode[]): { kind: GraphNodeKind; nodes: GraphNode[] }[] {
  return (Object.keys(KIND_META) as GraphNodeKind[])
    .map((kind) => ({
      kind,
      nodes: nodes
        .filter((node) => node.kind === kind)
        .sort((a, b) => a.label.localeCompare(b.label)),
    }))
    .filter((group) => group.nodes.length > 0);
}

/**
 * Case-insensitive label search. An empty/whitespace query returns the input
 * unchanged, so the explore list shows everything until the reader types.
 */
export function searchNodes(nodes: GraphNode[], query: string): GraphNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;
  return nodes.filter((node) => node.label.toLowerCase().includes(q));
}

/**
 * Smallest zoom scale at which ~99% of node pairs no longer overlap (labels
 * included), clamped to a sane range.
 */
export function computeZoomTarget(
  positions: Map<string, { x: number; y: number }>,
  nodes: GraphNode[],
): number {
  const scales: number[] = [];
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      const pa = positions.get(a.id);
      const pb = positions.get(b.id);
      if (!pa || !pb) continue;
      const lwA = Math.min(a.label.length, MAX_LABEL_CHARS) * CHAR_W;
      const lwB = Math.min(b.label.length, MAX_LABEL_CHARS) * CHAR_W;
      const halfW = RADIUS[a.kind] + (5 + lwA) / 2 + RADIUS[b.kind] + (5 + lwB) / 2;
      const halfH = RADIUS[a.kind] + RADIUS[b.kind];
      const dx = Math.abs(pa.x - pb.x);
      const dy = Math.abs(pa.y - pb.y);
      if (dx < 1e-6 && dy < 1e-6) continue;
      scales.push(Math.min(halfW / Math.max(dx, 1e-6), halfH / Math.max(dy, 1e-6)));
    }
  }
  if (scales.length === 0) return 2;
  scales.sort((a, b) => a - b);
  const p99 = scales[Math.min(scales.length - 1, Math.floor(0.99 * (scales.length - 1)))];
  return Math.max(2, Math.min(4, p99));
}
