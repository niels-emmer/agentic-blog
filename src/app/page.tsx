import type { Metadata } from 'next';

import { HeroVisual } from '@/components/HeroVisual';
import { HomeFeed, type HomeEntry } from '@/components/HomeFeed';
import { Pagination } from '@/components/Pagination';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { formatLogDate } from '@/lib/dates';
import { getAllArticles, getSiteConfig } from '@/lib/db';
import { KICKER_TONE, MONO_KICKER } from '@/lib/typography';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}): Promise<Metadata> {
  const { page } = await searchParams;
  const n = Number.parseInt(page ?? '1', 10);
  // Paginated pages are slices of the same content — point search engines at page 1.
  return Number.isFinite(n) && n > 1 ? { alternates: { canonical: '/' } } : {};
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const config = getSiteConfig();
  const all = getAllArticles()
    .filter((article) => article.status === 'published')
    .sort((a, b) => (Date.parse(b.logged) - Date.parse(a.logged)) || a.slug.localeCompare(b.slug));
  const pageSize = config.homepageCap;
  const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
  const requested = Number.parseInt(pageParam ?? '1', 10);
  const currentPage = Number.isFinite(requested) && requested >= 1 ? Math.min(requested, totalPages) : 1;
  const entries: HomeEntry[] = all
    .slice((currentPage - 1) * pageSize, currentPage * pageSize)
    .map((article) => ({
      key: `article-${article.slug}`,
      href: `/articles/${article.slug}`,
      date: formatLogDate(article.logged),
      status: article.status,
      title: article.title,
      excerpt: article.dek,
      tags: article.tags,
    }));

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-ink">
      <HeroVisual />
      <SiteHeader overlay />
      <main className="flex-1">
        <section className="px-6 pb-0 pt-40 sm:px-10 sm:pt-56">
          <div className="relative mx-auto max-w-5xl">
            <p className={`${MONO_KICKER} ${KICKER_TONE.signal}`}>{config.heroKicker}</p>
            <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              {config.heroTitle}
            </h1>
            {config.heroParagraphs.map((paragraph, index) => (
              <p
                key={index}
                className={
                  index === 0
                    ? 'mt-6 text-lg text-muted'
                    : 'mt-4 text-sm text-muted'
                }
              >
                {paragraph}
              </p>
            ))}
          </div>
        </section>

        <section className="px-6 pb-4 sm:px-10">
          <div className="mx-auto max-w-5xl">
            <div className="mt-2">
              <HomeFeed entries={entries} />
            </div>
            <Pagination currentPage={currentPage} totalPages={totalPages} />
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
