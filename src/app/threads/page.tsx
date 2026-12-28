import type { Metadata } from 'next';
import Link from 'next/link';

import { HeroVisual } from '@/components/HeroVisual';
import { PageHero } from '@/components/PageHero';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import type { RelationType } from '@/content/articles';
import { RELATION_TYPES } from '@/content/articles';
import { getAllRelations, getSiteConfig } from '@/lib/db';
import { MONO_KICKER } from '@/lib/typography';

export const dynamic = 'force-dynamic';

const VERB: Record<RelationType, string> = {
  corroborates: 'corroborates',
  escalates: 'escalates',
  contradicts: 'contradicts',
  relates: 'relates to',
};

export async function generateMetadata(): Promise<Metadata> {
  const siteTitle = getSiteConfig().siteTitle;
  return { title: `Threads — ${siteTitle}` };
}

export default async function ThreadsPage() {
  const relations = getAllRelations();

  return (
    <div className="relative isolate flex min-h-screen flex-col bg-ink">
      <HeroVisual />
      <SiteHeader overlay />
      <main className="flex-1">
        <PageHero
          kicker="Connections"
          title="Threads"
          subtitle="Every relational link between articles — corroborations, escalations, contradictions."
        />

        <section className="px-6 py-4 sm:px-10">
          <div className="mx-auto max-w-5xl">
            {relations.length === 0 ? (
              <p className="font-mono text-xs text-muted">
                No relations yet. Link articles with the <code>relations</code> field via the content API.
              </p>
            ) : (
              RELATION_TYPES.map((type) => {
                const group = relations.filter((r) => r.type === type);
                if (group.length === 0) return null;
                return (
                  <section key={type} className="border-b border-rule py-8 last:border-b-0">
                    <h2 className={`${MONO_KICKER} text-signal`}>
                      {type} · {group.length}
                    </h2>
                    <ul className="mt-4 grid gap-3 md:grid-cols-2">
                      {group.map((relation) => (
                        <li
                          key={`${relation.fromSlug}-${relation.toSlug}-${relation.type}`}
                          className="rounded-lg border border-rule bg-surface px-4 py-3 text-sm leading-relaxed transition hover:border-signal/40"
                        >
                          <Link
                            href={`/articles/${relation.fromSlug}`}
                            className="focus-ring rounded-sm font-medium text-paper underline decoration-signal/30 underline-offset-4 transition hover:text-signal hover:decoration-signal"
                          >
                            {relation.fromTitle}
                          </Link>{' '}
                          <span className="font-mono text-xs text-muted">{VERB[relation.type]}</span>{' '}
                          <Link
                            href={`/articles/${relation.toSlug}`}
                            className="focus-ring rounded-sm font-medium text-paper underline decoration-signal/30 underline-offset-4 transition hover:text-signal hover:decoration-signal"
                          >
                            {relation.toTitle}
                          </Link>
                          {relation.note && <p className="mt-1.5 text-xs leading-relaxed text-muted">{relation.note}</p>}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
