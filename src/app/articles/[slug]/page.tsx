import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ArticleBody } from '@/components/ArticleBody';
import { HeroVisual } from '@/components/HeroVisual';
import { PageBreadcrumb } from '@/components/PageBreadcrumb';
import { PageHero } from '@/components/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { getArticle, getRelationsForArticle, getSiteConfig } from '@/lib/db';
import { formatLogDate } from '@/lib/dates';
import { readingTimeMinutes } from '@/lib/reading-time';
import { statusTone } from '@/lib/status-tone';
import { MONO_LABEL, MONO_PILL } from '@/lib/typography';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticle(slug);
  const siteTitle = getSiteConfig().siteTitle;
  return {
    title: article ? `${article.title} — ${siteTitle}` : `Not found — ${siteTitle}`,
    description: article?.dek,
  };
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getArticle(slug);

  // Drafts and archived entries are not public: only published articles render.
  if (!article || article.status !== 'published') {
    notFound();
  }

  const tone = statusTone(article.status);
  const minutes = readingTimeMinutes(article.sections);

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-ink">
      <HeroVisual />
      <SiteHeader overlay />
      <main className="flex-1">
        <PageHero
          kicker="Article"
          title={article.title}
          subtitle={article.dek}
          breadcrumb={<PageBreadcrumb href="/" label="Home" />}
          meta={
            <>
              <span className={`${MONO_PILL} inline-flex items-center gap-1.5 py-0.5 ${tone.pill}`}>
                <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                {tone.label}
              </span>
              <span className={`${MONO_LABEL} text-muted`}>Logged {formatLogDate(article.logged)}</span>
              <span className={`${MONO_LABEL} text-muted`}>{minutes} min read</span>
            </>
          }
          compact
        />
        <ArticleBody
          article={article}
          relations={getRelationsForArticle(slug)}
          feedbackSlug={article.slug}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
