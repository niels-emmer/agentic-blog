import type { Metadata } from 'next';

import { ArticleTimeline } from '@/components/ArticleTimeline';
import { HeroVisual } from '@/components/HeroVisual';
import { PageHero } from '@/components/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { TagHeatmap } from '@/components/TagHeatmap';
import { getSiteConfig } from '@/lib/db';
import { buildInsights } from '@/lib/insights';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const siteTitle = getSiteConfig().siteTitle;
  return { title: `Insights — ${siteTitle}` };
}

export default async function InsightsPage() {
  const insights = buildInsights();
  const dated = insights.timeline.filter((p) => p.date !== null).length;

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-ink">
      <HeroVisual />
      <SiteHeader overlay />
      <main className="flex-1">
        <PageHero
          kicker="Explore"
          title="Insights"
          subtitle={`${dated} dated articles across ${insights.heatmap.months.length} months — the activity heatmap and the article timeline.`}
        />
        <section className="py-6">
          <TagHeatmap heatmap={insights.heatmap} />
          <ArticleTimeline timeline={insights.timeline} />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
