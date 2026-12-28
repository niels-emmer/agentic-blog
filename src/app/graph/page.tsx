import type { Metadata } from 'next';

import { HeroVisual } from '@/components/HeroVisual';
import { KnowledgeGraph } from '@/components/KnowledgeGraph';
import { PageHero } from '@/components/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { buildGraph } from '@/lib/graph';
import { getSiteConfig } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const siteTitle = getSiteConfig().siteTitle;
  return { title: `Knowledge graph — ${siteTitle}` };
}

export default async function GraphPage() {
  const graph = buildGraph();

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-ink">
      <HeroVisual />
      <SiteHeader overlay />
      <main className="flex-1">
        <PageHero
          kicker="Explore"
          title="Knowledge graph"
          subtitle={`${graph.nodes.length} nodes — articles and tags — and ${graph.edges.length} links.`}
        />
        <section className="py-6">
          <KnowledgeGraph graph={graph} />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
