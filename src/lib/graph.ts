import { getAllArticles } from '@/lib/db';
import { slugifyTag } from '@/lib/slugify';
import type { GraphData, GraphNode } from '@/lib/graph-types';

/**
 * Knowledge-graph builder.
 *
 * Treats every published article and tag as a node; edges are tag membership
 * and the explicit relations authored on articles. Pure derivation over the
 * repository's read functions, so the /graph page and the /api/graph endpoint
 * render the same structure. Server-side only (imports the db) — client
 * components consume the types from `graph-types.ts`.
 */
export function buildGraph(): GraphData {
  const articles = getAllArticles().filter((article) => article.status === 'published');
  const publishedSlugs = new Set(articles.map((article) => article.slug));
  const nodes: GraphNode[] = [];
  const edges: GraphData['edges'] = [];
  const nodeIds = new Set<string>();
  const edgeKeys = new Set<string>();

  const addNode = (node: GraphNode): void => {
    if (nodeIds.has(node.id)) return;
    nodeIds.add(node.id);
    nodes.push(node);
  };

  const addEdge = (source: string, target: string, relation?: string): void => {
    if (source === target) return;
    const key = `${source}||${target}||${relation ?? ''}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ source, target, ...(relation ? { relation } : {}) });
  };

  const tagIds = new Set<string>();
  const tagSlugToLabel = new Map<string, string>();

  for (const article of articles) {
    addNode({
      id: article.slug,
      kind: 'article',
      label: article.title,
      slug: article.slug,
      logged: article.logged,
      status: article.status,
    });
    for (const tag of article.tags) {
      const slug = slugifyTag(tag);
      tagIds.add(slug);
      tagSlugToLabel.set(slug, tag);
    }
  }

  for (const id of tagIds) {
    addNode({ id: `tag:${id}`, kind: 'tag', label: tagSlugToLabel.get(id) ?? id });
  }

  for (const article of articles) {
    for (const tag of article.tags) addEdge(article.slug, `tag:${slugifyTag(tag)}`);
    for (const relation of article.relations ?? []) {
      // Only draw relation edges to publicly visible articles.
      if (publishedSlugs.has(relation.targetSlug)) {
        addEdge(article.slug, relation.targetSlug, relation.type);
      }
    }
  }

  return { nodes, edges };
}
