'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MONO_KICKER } from '@/lib/typography';
import { useRouter } from 'next/navigation';

import {
  KIND_META,
  RADIUS,
  buildAdjacency,
  computeZoomTarget,
  groupNodesByKind,
  revealedLabel,
  searchNodes,
  type GraphData,
  type GraphNode,
  type GraphNodeKind,
} from '@/lib/graph-types';

const WIDTH = 960;
const HEIGHT = 640;
/** How long to keep a node's highlight after the mouse leaves, so you can
 * travel across an edge to a linked peer before the links fade out. */
const HOVER_LEAVE_DELAY_MS = 3000;
/** Touch hold that counts as a hover (mobile has no hover). */
const LONG_PRESS_MS = 450;
/** Two clicks closer than this count as a double-click (opens a node). */
const DOUBLE_CLICK_MS = 400;
/** Zoom animation length. */
const ZOOM_ANIM_MS = 450;
/** Pointer must be within this many screen px of a node to highlight it. */
const HIT_RADIUS = 24;
/** Pointer movement beyond this (screen px) between down and up is a drag/scroll, not a click. */
const DRAG_SLOP = 12;
/**
 * Font size (viewBox units) for the revealed active-node label. Only ever one
 * label is painted at a time, and it is drawn outside the zoom group (so it
 * never scales with the graph). The panel caps at `max-w-3xl` (768px) for a
 * 960-unit viewBox, so 14 units renders at ~11 CSS px — above the old 10-unit
 * fit-to-canvas mat — and it is painted on the solid panel, never over the
 * hero photo.
 */
const LABEL_FONT_SIZE = 14;
/** Approx. rendered width of one label character in viewBox units (mono). */
const LABEL_CHAR_W = 6.5;

/**
 * Hand-rolled force-directed layout: a fixed number of physics iterations run
 * once in a useMemo (no rAF, no layout jitter). Repulsion between every pair,
 * springs along edges, and a soft centering force keep small graphs readable
 * without any chart dependency.
 */
function layout(graph: GraphData): { positions: Map<string, { x: number; y: number }>; canvasHeight: number } {
  const positions = new Map<string, { x: number; y: number }>();
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (const node of graph.nodes) {
    positions.set(node.id, { x: rand() * WIDTH, y: rand() * HEIGHT });
  }

  const reps = 400;
  // Tuned for the current graph size (~90 nodes). The original constants
  // (repulsion 1.4M, centering 0.01, no containment) were set for ~30 nodes;
  // with more nodes the inverse-square repulsion dominated and shoved nodes
  // into the canvas corners. Weaker repulsion + stronger centering + a soft
  // containment force keep the layout compact and centered so the fit-to-
  // canvas step spreads it across the full space.
  const repulsion = 100_000;
  const springLength = 90;
  const springStrength = 0.02;
  const centering = 0.1;
  const containment = 0.1;
  const velocity = new Map<string, { x: number; y: number }>();
  for (const id of positions.keys()) velocity.set(id, { x: 0, y: 0 });

  for (let iter = 0; iter < reps; iter++) {
    for (const a of graph.nodes) {
      const pa = positions.get(a.id)!;
      let fx = 0;
      let fy = 0;
      // Repulsion from every other node.
      for (const b of graph.nodes) {
        if (a.id === b.id) continue;
        const pb = positions.get(b.id)!;
        const dx = pa.x - pb.x;
        const dy = pa.y - pb.y;
        const dist = Math.max(Math.hypot(dx, dy), 1);
        const f = repulsion / (dist * dist);
        fx += (dx / dist) * f;
        fy += (dy / dist) * f;
      }
      // Springs along edges.
      for (const edge of graph.edges) {
        const otherId = edge.source === a.id ? edge.target : edge.target === a.id ? edge.source : null;
        if (!otherId) continue;
        const pb = positions.get(otherId)!;
        const dx = pa.x - pb.x;
        const dy = pa.y - pb.y;
        const dist = Math.max(Math.hypot(dx, dy), 1);
        const f = (dist - springLength) * springStrength;
        fx += (dx / dist) * f;
        fy += (dy / dist) * f;
      }
      // Soft centering.
      fx += (WIDTH / 2 - pa.x) * centering;
      fy += (HEIGHT / 2 - pa.y) * centering;
      // Containment: push nodes that drift outside the canvas back in, so
      // they spread across the space instead of piling into the corners.
      const margin = 40;
      if (pa.x < margin) fx += (margin - pa.x) * containment;
      if (pa.x > WIDTH - margin) fx -= (pa.x - (WIDTH - margin)) * containment;
      if (pa.y < margin) fy += (margin - pa.y) * containment;
      if (pa.y > HEIGHT - margin) fy -= (pa.y - (HEIGHT - margin)) * containment;

      const v = velocity.get(a.id)!;
      v.x = v.x * 0.85 + fx;
      v.y = v.y * 0.85 + fy;
      pa.x += Math.max(-8, Math.min(8, v.x));
      pa.y += Math.max(-8, Math.min(8, v.y));
    }
  }

  // The physics naturally spreads the graph far beyond the canvas. Fit it to
  // fill the full canvas WIDTH (the user's complaint was dead space on the
  // left), and compute a dynamic canvas height so no node clips vertically.
  const PAD = 40;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of positions.values()) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  const bw = Math.max(maxX - minX, 1);
  const bh = Math.max(maxY - minY, 1);
  const scale = (WIDTH - 2 * PAD) / bw;
  const ox = PAD - minX * scale;
  const oy = PAD - minY * scale;
  for (const p of positions.values()) {
    p.x = p.x * scale + ox;
    p.y = p.y * scale + oy;
  }
  const canvasHeight = Math.max(bh * scale + 2 * PAD, HEIGHT);
  // Round to 4 decimals so the layout is bit-identical across JS engines.
  // Math.hypot/sqrt can differ in the last ULP between engines (V8 vs
  // JavaScriptCore), and over 400 iterations that compounds into a hydration
  // mismatch on every rendered coordinate — which breaks client interactivity
  // on phones (Safari). The divergence is ~1e-7, far below the 5e-5 rounding
  // threshold, so both engines converge on the same values.
  for (const p of positions.values()) {
    p.x = Math.round(p.x * 10000) / 10000;
    p.y = Math.round(p.y * 10000) / 10000;
  }
  return { positions, canvasHeight };
}

function nodeHref(node: GraphNode): string | null {
  if (node.kind === 'article' && node.slug) return `/articles/${node.slug}`;
  if (node.kind === 'tag') return `/tags/${node.id.slice('tag:'.length)}`;
  return null;
}

export function KnowledgeGraph({ graph }: { graph: GraphData }) {
  const router = useRouter();
  const { positions, canvasHeight } = useMemo(() => layout(graph), [graph]);
  const [filtered, setFiltered] = useState<Set<GraphNodeKind>>(
    new Set(['article', 'tag']),
  );
  const [active, setActive] = useState<string | null>(null);
  const [zoomedIn, setZoomedIn] = useState(false);
  const [transform, setTransform] = useState({ scale: 1, tx: 0, ty: 0 });
  /** Narrow-screen explore list: free-text node search. */
  const [query, setQuery] = useState('');

  const svgRef = useRef<SVGSVGElement | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animRef = useRef<number | null>(null);
  const transformRef = useRef(transform);
  const zoomedInRef = useRef(false);
  const suppressClickRef = useRef(false);
  const pointerDownRef = useRef<{ x: number; y: number; type: string } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastClickRef = useRef<{ id: string | null; time: number }>({ id: null, time: 0 });
  const visibleRef = useRef<GraphNode[]>([]);

  const visible = graph.nodes.filter((n) => filtered.has(n.kind));
  const visibleIds = new Set(visible.map((n) => n.id));
  const visibleEdges = graph.edges.filter(
    (e) => visibleIds.has(e.source) && visibleIds.has(e.target),
  );
  const activeNode = active ? graph.nodes.find((n) => n.id === active) : null;
  const activePos = active ? positions.get(active) : undefined;

  // Narrow-screen explore list data: same GraphData filtered by the kind pills
  // and the free-text search, grouped by kind.
  const nodeById = useMemo(() => new Map(graph.nodes.map((n) => [n.id, n])), [graph.nodes]);
  const adjacency = useMemo(() => buildAdjacency(graph.edges), [graph.edges]);
  const exploreGroups = groupNodesByKind(searchNodes(visible, query));

  const zoomTarget = useMemo(() => {
    const vis = graph.nodes.filter((n) => filtered.has(n.kind));
    return computeZoomTarget(positions, vis);
  }, [positions, filtered, graph.nodes]);

  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);
  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);
  // Drop the highlight if its node is filtered out.
  useEffect(() => {
    if (!active) return;
    const node = graph.nodes.find((n) => n.id === active);
    if (node && !filtered.has(node.kind)) setActive(null);
  }, [active, filtered, graph.nodes]);
  useEffect(() => {
    return () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
      if (longPressTimer.current) clearTimeout(longPressTimer.current);
      if (clickTimer.current) clearTimeout(clickTimer.current);
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, []);

  const adjacent = useMemo(() => {
    if (!active) return new Set<string>();
    const set = new Set<string>([active]);
    for (const edge of graph.edges) {
      if (edge.source === active) set.add(edge.target);
      if (edge.target === active) set.add(edge.source);
    }
    return set;
  }, [active, graph.edges]);

  const enterNode = (id: string) => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setActive(id);
  };

  const scheduleLeave = () => {
    if (leaveTimer.current) clearTimeout(leaveTimer.current);
    leaveTimer.current = setTimeout(() => {
      setActive(null);
      leaveTimer.current = null;
    }, HOVER_LEAVE_DELAY_MS);
  };

  /** Nearest visible node to a client-space point, within HIT_RADIUS screen px. */
  const nearestNode = useCallback(
    (clientX: number, clientY: number): GraphNode | null => {
      const svg = svgRef.current;
      if (!svg) return null;
      const rect = svg.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const t = transformRef.current;
      const sx = ((clientX - rect.left) / rect.width) * WIDTH;
      const sy = ((clientY - rect.top) / rect.height) * canvasHeight;
      let best: GraphNode | null = null;
      let bestDist = Infinity;
      for (const node of visibleRef.current) {
        const p = positions.get(node.id);
        if (!p) continue;
        const dx = p.x * t.scale + t.tx - sx;
        const dy = p.y * t.scale + t.ty - sy;
        const d = dx * dx + dy * dy;
        if (d < bestDist) {
          bestDist = d;
          best = node;
        }
      }
      const threshold = HIT_RADIUS * (WIDTH / rect.width);
      return bestDist <= threshold * threshold ? best : null;
    },
    [positions, canvasHeight],
  );

  const animateZoom = (to: { scale: number; tx: number; ty: number }) => {
    if (animRef.current) cancelAnimationFrame(animRef.current);
    const from = transformRef.current;
    const start = performance.now();
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now: number) => {
      const t = Math.min((now - start) / ZOOM_ANIM_MS, 1);
      const k = ease(t);
      const next = {
        scale: from.scale + (to.scale - from.scale) * k,
        tx: from.tx + (to.tx - from.tx) * k,
        ty: from.ty + (to.ty - from.ty) * k,
      };
      transformRef.current = next;
      setTransform(next);
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(step);
  };

  const setZoomedInBoth = (v: boolean) => {
    zoomedInRef.current = v;
    setZoomedIn(v);
  };

  /** Toggle between the fit-to-canvas overview and the no-overlap zoom level,
   * keeping the clicked graph point fixed on screen while zooming in. */
  const toggleZoom = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    if (zoomedInRef.current) {
      setZoomedInBoth(false);
      animateZoom({ scale: 1, tx: 0, ty: 0 });
    } else {
      const gx = ((clientX - rect.left) / rect.width) * WIDTH;
      const gy = ((clientY - rect.top) / rect.height) * canvasHeight;
      const cur = transformRef.current;
      const s = zoomTarget;
      animateZoom({
        scale: s,
        tx: gx * (cur.scale - s) + cur.tx,
        ty: gy * (cur.scale - s) + cur.ty,
      });
      setZoomedInBoth(true);
    }
  };

  const resetView = () => {
    setZoomedInBoth(false);
    // A filter change invalidates any pending single-click zoom.
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    lastClickRef.current = { id: null, time: 0 };
    animateZoom({ scale: 1, tx: 0, ty: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse') {
      const node = nearestNode(e.clientX, e.clientY);
      if (node) enterNode(node.id);
      else scheduleLeave();
    } else if (e.pointerType === 'touch') {
      // Finger moved enough that this is a scroll, not a hold.
      const start = touchStartRef.current;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12) {
        if (longPressTimer.current) {
          clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    pointerDownRef.current = { x: e.clientX, y: e.clientY, type: e.pointerType };
    if (e.pointerType !== 'touch') return;
    touchStartRef.current = { x: e.clientX, y: e.clientY };
    // A fresh touch interaction dismisses a stale highlight.
    if (active) setActive(null);
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      longPressTimer.current = null;
      const start = touchStartRef.current;
      if (!start) return;
      const node = nearestNode(start.x, start.y);
      if (node) {
        enterNode(node.id);
        // The click that follows a long-press must not also toggle zoom.
        suppressClickRef.current = true;
      }
    }, LONG_PRESS_MS);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'touch' && longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handlePointerCancel = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    pointerDownRef.current = null;
    suppressClickRef.current = false;
  };

  const handlePointerLeave = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse') scheduleLeave();
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const { clientX, clientY } = e;
    // A drag/scroll (finger or mouse moved between down and up) is not a click.
    const down = pointerDownRef.current;
    if (down && Math.hypot(clientX - down.x, clientY - down.y) > DRAG_SLOP) {
      pointerDownRef.current = null;
      suppressClickRef.current = false;
      // A touch drag after a long-press should dismiss the stale highlight.
      if (down.type === 'touch' && active) setActive(null);
      return;
    }
    pointerDownRef.current = null;

    const suppressed = suppressClickRef.current;
    suppressClickRef.current = false;

    const node = nearestNode(clientX, clientY);
    const targetId = node?.id ?? null;
    const now = Date.now();
    const last = lastClickRef.current;

    if (node && last.id === targetId && now - last.time <= DOUBLE_CLICK_MS) {
      const href = nodeHref(node);
      if (href) {
        // Double-click on a node: open it.
        if (clickTimer.current) {
          clearTimeout(clickTimer.current);
          clickTimer.current = null;
        }
        lastClickRef.current = { id: null, time: 0 };
        router.push(href);
        return;
      }
    }

    if (!node) {
      // Background click: no double-click action, so toggle zoom right away
      // (rapid background clicks zoom in then out instead of cancelling out).
      lastClickRef.current = { id: null, time: 0 };
      if (clickTimer.current) {
        clearTimeout(clickTimer.current);
        clickTimer.current = null;
      }
      if (!suppressed) toggleZoom(clientX, clientY);
      return;
    }

    // Node click: wait briefly in case a second click makes it a double-click.
    lastClickRef.current = { id: targetId, time: now };
    if (clickTimer.current) clearTimeout(clickTimer.current);
    clickTimer.current = setTimeout(() => {
      clickTimer.current = null;
      lastClickRef.current = { id: null, time: 0 };
      // A click that followed a long-press already did its job (highlight).
      if (!suppressed) toggleZoom(clientX, clientY);
    }, DOUBLE_CLICK_MS);
  };

  const allOn = filtered.size === Object.keys(KIND_META).length;
  const setAll = () => {
    setFiltered(allOn ? new Set() : new Set(Object.keys(KIND_META) as GraphNodeKind[]));
    resetView();
  };

  const toggle = (kind: GraphNodeKind) => {
    setFiltered((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
    resetView();
  };

  /** Lines for the highlight card: title, type, tags (case nodes), links to. */
  const cardData = useMemo(() => {
    if (!activeNode) return null;
    const adjNodes = graph.nodes.filter((n) => adjacent.has(n.id) && n.id !== activeNode.id);
    const tagNodes = activeNode.kind === 'article' ? adjNodes.filter((n) => n.kind === 'tag') : [];
    const linkNodes = adjNodes.filter((n) => n.kind !== 'tag');
    const fmt = (list: GraphNode[], max = 4) => {
      const shown = list.slice(0, max).map((n) => n.label);
      const extra = list.length - max;
      return extra > 0 ? `${shown.join(', ')}, +${extra} more` : shown.join(', ');
    };
    const lines: string[] = [activeNode.label];
    lines.push(`Type: ${KIND_META[activeNode.kind].label}`);
    if (tagNodes.length) lines.push(`Tags: ${fmt(tagNodes)}`);
    if (linkNodes.length) lines.push(`Links to: ${fmt(linkNodes)}`);
    return lines;
  }, [activeNode, adjacent, graph.nodes]);

  return (
    <div className="px-6 sm:px-10">
      <style>{`line, circle, text { transition: opacity 1000ms ease, stroke 1000ms ease; }`}</style>
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={setAll}
            aria-pressed={allOn}
            className={`focus-ring rounded-full border px-3 py-1 font-mono text-xs transition ${
              allOn
                ? 'border-signal bg-signal text-ink'
                : 'border-white/10 text-muted hover:border-white/20 hover:text-paper'
            }`}
          >
            All
          </button>
          {(Object.keys(KIND_META) as GraphNodeKind[]).map((kind) => {
            const on = filtered.has(kind);
            return (
              <button
                key={kind}
                type="button"
                onClick={() => toggle(kind)}
                aria-pressed={on}
                className={`focus-ring rounded-full border px-3 py-1 font-mono text-xs transition ${
                  on
                    ? 'border-signal/40 text-signal'
                    : 'border-white/10 text-muted hover:border-white/20 hover:text-paper'
                }`}
              >
                {KIND_META[kind].label}
              </button>
            );
          })}
        </div>

        {/* Wide screens: the force graph, on a near-solid panel so the hero
            photo never sits behind labels or edges. */}
        <div className="mt-4 hidden overflow-hidden rounded-lg border border-white/10 bg-ink/95 md:block">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${WIDTH} ${canvasHeight}`}
            width={WIDTH}
            height={canvasHeight}
            className="h-auto w-full select-none"
            role="img"
            aria-label="Knowledge graph of the site"
            style={{ touchAction: 'manipulation', cursor: zoomedIn ? 'zoom-out' : 'zoom-in' }}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onPointerLeave={handlePointerLeave}
            onClick={handleClick}
            onContextMenu={(e) => e.preventDefault()}
          >
            <g transform={`translate(${transform.tx} ${transform.ty}) scale(${transform.scale})`}>
              {visibleEdges.map((edge) => {
                const a = positions.get(edge.source);
                const b = positions.get(edge.target);
                if (!a || !b) return null;
                const highlighted = !!active && (edge.source === active || edge.target === active);
                return (
                  <line
                    key={`${edge.source}|${edge.target}|${edge.relation ?? ''}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    style={{ stroke: highlighted ? 'var(--color-signal)' : 'var(--color-line)' }}
                    strokeWidth={highlighted ? 2 : 1}
                    opacity={active && !highlighted ? 0.15 : 0.6}
                  />
                );
              })}

              {visible.map((node) => {
                const p = positions.get(node.id);
                if (!p) return null;
                const isActive = active === node.id;
                const dimmed = !!active && !adjacent.has(node.id);
                const radius = RADIUS[node.kind];
                return (
                  <g key={node.id}>
                    {isActive && (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={radius + 7}
                        fill="none"
                        style={{ stroke: 'var(--color-signal)' }}
                        strokeWidth={1.5}
                        opacity={0.9}
                      />
                    )}
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={radius}
                      style={{ fill: KIND_META[node.kind].color }}
                      opacity={dimmed ? 0.15 : 0.9}
                    />
                  </g>
                );
              })}
            </g>

            {activeNode && activePos && (() => {
              // Revealed label: only the active node's, painted outside the
              // zoom group at a fixed size, so it is legible at every zoom
              // level and never scales up into the graph. It is haloed with
              // the panel ink so contrast never depends on what is behind it.
              const label = revealedLabel(activeNode, active);
              if (!label) return null;
              const sx = activePos.x * transform.scale + transform.tx;
              const sy = activePos.y * transform.scale + transform.ty;
              const r = RADIUS[activeNode.kind] * transform.scale;
              const w = label.length * LABEL_CHAR_W;
              const toRight = sx + r + 6 + w <= WIDTH - 6;
              return (
                <text
                  x={toRight ? sx + r + 6 : sx - r - 6}
                  y={sy + LABEL_FONT_SIZE * 0.35}
                  fontSize={LABEL_FONT_SIZE}
                  textAnchor={toRight ? 'start' : 'end'}
                  pointerEvents="none"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontWeight: 600,
                    fill: 'var(--color-paper)',
                    stroke: 'var(--color-ink)',
                    strokeWidth: 3,
                    paintOrder: 'stroke',
                    strokeLinejoin: 'round',
                  }}
                >
                  {label}
                </text>
              );
            })()}

            {activeNode && activePos && cardData && (() => {
              // Card lives in viewBox space (not zoomed with the graph) so it
              // stays on screen; its font scales with the zoom so it stays
              // readable on small screens when zoomed in.
              const u = Math.min(14 * transform.scale, 32);
              const charW = 0.6 * u;
              const lineH = 1.4 * u;
              const pad = 0.8 * u;
              const maxChars = Math.max(8, Math.floor((WIDTH - 16) / charW) - 2);
              const maxLen = Math.max(...cardData.map((l) => l.length));
              const cardW = Math.min(maxLen, maxChars) * charW + pad * 2;
              const cardH = cardData.length * lineH + pad * 2;
              const sx = activePos.x * transform.scale + transform.tx;
              const sy = activePos.y * transform.scale + transform.ty;
              let cx = sx - cardW / 2;
              cx = Math.max(4, Math.min(cx, WIDTH - cardW - 4));
              let cy = sy - cardH - 0.9 * u - 8;
              if (cy < 4) cy = sy + RADIUS[activeNode.kind] + 0.6 * u + 8;
              cy = Math.max(4, Math.min(cy, canvasHeight - cardH - 4));
              return (
                <g pointerEvents="none">
                  <rect
                    x={cx}
                    y={cy}
                    width={cardW}
                    height={cardH}
                    rx={0.5 * u}
                    style={{ fill: 'var(--color-ink)', stroke: 'var(--color-signal)' }}
                    strokeWidth={1}
                    opacity={0.96}
                  />
                  {cardData.map((line, i) => (
                    <text
                      key={i}
                      x={cx + pad}
                      y={cy + pad + 0.9 * u + i * lineH}
                      fontSize={u}
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fill: i === 0 ? 'var(--color-signal)' : 'var(--color-paper)',
                      }}
                    >
                      {line.length > maxChars ? `${line.slice(0, maxChars - 1)}…` : line}
                    </text>
                  ))}
                </g>
              );
            })()}
          </svg>
        </div>

        {/* Narrow screens: a searchable, touch-first adjacency list built from
            the same GraphData — nothing dense to read or pinch-zoom. Same
            near-solid panel as the wide-screen graph. */}
        <div className="mt-4 rounded-lg border border-white/10 bg-ink/95 p-3 md:hidden">
          <label className="block">
            <span className="sr-only">Search the knowledge graph</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search nodes…"
              className="focus-ring w-full rounded-md border border-white/10 bg-ink/70 px-3 py-2 font-mono text-sm text-paper placeholder:text-muted-dim focus:border-signal/50 focus:outline-none"
            />
          </label>

          {exploreGroups.length === 0 && (
            <p className="mt-4 font-mono text-xs text-muted">No nodes match your search.</p>
          )}

          {exploreGroups.map(({ kind, nodes }) => (
            <div key={kind} className="mt-4">
              <p className={`${MONO_KICKER} text-muted`}>
                {KIND_META[kind].label} ({nodes.length})
              </p>
              <ul className="mt-2 space-y-1.5">
                {nodes.map((node) => {
                  const isActive = active === node.id;
                  const href = nodeHref(node);
                  const neighbours = (adjacency.get(node.id) ?? [])
                    .map((id) => nodeById.get(id))
                    .filter((n): n is GraphNode => !!n && filtered.has(n.kind));
                  return (
                    <li key={node.id} className="overflow-hidden rounded-md border border-white/10">
                      <div className="flex items-stretch">
                        <button
                          type="button"
                          onClick={() => setActive(isActive ? null : node.id)}
                          aria-expanded={isActive}
                          className="focus-ring flex flex-1 items-center gap-2 px-3 py-2 text-left"
                        >
                          <span
                            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: KIND_META[node.kind].color }}
                          />
                          <span className="font-mono text-sm text-paper">{node.label}</span>
                          <span className="ml-auto shrink-0 font-mono text-xs text-muted">
                            {neighbours.length}
                          </span>
                        </button>
                        {href && (
                          <a
                            href={href}
                            className="focus-ring flex shrink-0 items-center border-l border-white/10 px-3 font-mono text-xs text-signal"
                          >
                            Open
                          </a>
                        )}
                      </div>
                      {isActive && (
                        <div className="border-t border-white/10 px-3 py-2">
                          {neighbours.length > 0 ? (
                            <ul className="space-y-1">
                              {neighbours.map((n) => {
                                const nhref = nodeHref(n);
                                return (
                                  <li key={n.id} className="flex items-baseline gap-2">
                                    <span
                                      className="mt-1 inline-block h-1.5 w-1.5 shrink-0 rounded-full"
                                      style={{ backgroundColor: KIND_META[n.kind].color }}
                                    />
                                    <span className="shrink-0 font-mono text-xs text-muted">
                                      {KIND_META[n.kind].label}
                                    </span>
                                    {nhref ? (
                                      <a
                                        href={nhref}
                                        className="focus-ring rounded font-mono text-xs text-paper transition hover:text-signal"
                                      >
                                        {n.label}
                                      </a>
                                    ) : (
                                      <span className="font-mono text-xs text-paper">{n.label}</span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <p className="font-mono text-xs text-muted">No connections.</p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <p className="mt-2 text-xs text-muted">
          <span className="md:hidden">
            Search the map, then tap a node to see what it connects to. Use Open to read a linked
            article.
          </span>
          <span className="hidden md:inline">
            Hover (or long-press on touch) to reveal a node&apos;s label and highlight it; click
            anywhere to zoom in and out; double-click a highlighted node to open it.
          </span>
        </p>
      </div>
    </div>
  );
}