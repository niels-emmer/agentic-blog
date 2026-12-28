import type { ReactNode } from 'react';

import { KICKER_TONE, MONO_KICKER } from '@/lib/typography';

/**
 * Compact hero banner for subpages: the page title overlaid on the page's
 * hero background. The background itself is rendered once at the page level
 * by HeroVisual; this component only lays out the title text.
 */
export function PageHero({
  kicker,
  title,
  subtitle,
  breadcrumb,
  meta,
  compact = false,
}: {
  kicker?: string;
  title: string;
  /** A single lead paragraph, or several (first larger, rest smaller). */
  subtitle?: string | string[];
  /** Optional back link / breadcrumb rendered above the kicker (detail pages). */
  breadcrumb?: ReactNode;
  /** Optional meta row under the title/dek (status, date, reading time). */
  meta?: ReactNode;
  /** Halve the bottom padding (article pages sit closer to their dateline). */
  compact?: boolean;
}) {
  const paragraphs = subtitle === undefined ? [] : Array.isArray(subtitle) ? subtitle : [subtitle];
  return (
    <section className={`px-6 pt-32 sm:px-10 sm:pt-40 ${compact ? 'pb-6' : 'pb-12'}`}>
      <div className="relative mx-auto max-w-3xl">
        {breadcrumb && <div className="mb-4">{breadcrumb}</div>}
        {kicker && (
          <p className={`${MONO_KICKER} ${KICKER_TONE.signal}`}>{kicker}</p>
        )}
        <h1 className="mt-4 font-display text-3xl font-medium text-balance sm:text-4xl">{title}</h1>
        {paragraphs.map((paragraph, index) => (
          <p
            key={index}
            className={
              index === 0
                ? 'mt-4 max-w-2xl text-lg text-muted'
                : 'mt-4 max-w-2xl text-sm text-muted'
            }
          >
            {paragraph}
          </p>
        ))}
        {meta && <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">{meta}</div>}
      </div>
    </section>
  );
}
