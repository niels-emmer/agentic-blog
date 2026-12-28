import Link from 'next/link';

import { slugifyTag } from '@/lib/slugify';
import { MONO_LABEL, MONO_PILL } from '@/lib/typography';
import { statusTone, type EntryStatusKey } from '@/lib/status-tone';

/**
 * Shared feed card for article listings. A soft surface on the ink
 * background, a status pill as the one coloured accent, and a single primary
 * topic tag — the rest of the tag list is reduced to a "+N" count so the card
 * header stays readable. The lead card on the homepage passes `featured` for a
 * larger title and excerpt.
 *
 * Box treatment (see `.entry-card` in globals.css): a crisp edge lighter than
 * the panel, a hint of a diagonal gradient in the background, and a heavier
 * display-weight title.
 */
export function EntryCard({
  href,
  date,
  status,
  title,
  excerpt,
  tags,
  featured = false,
}: {
  href: string;
  date: string;
  status: EntryStatusKey;
  title: string;
  excerpt: string;
  tags: string[];
  featured?: boolean;
}) {
  const tone = statusTone(status);
  const [primaryTag, ...otherTags] = tags;

  return (
    <article
      className={`entry-card group relative flex h-full flex-col rounded-xl ${
        featured ? 'entry-card--featured p-6 sm:p-10' : 'p-5 sm:p-7'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className={`${MONO_LABEL} text-muted`}>{date}</span>
        <span className={`${MONO_PILL} inline-flex items-center gap-1.5 py-0.5 ${tone.pill}`}>
          <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
          {tone.label}
        </span>
      </div>

      <Link href={href} className="focus-ring mt-4 block rounded-sm">
        <h2
          className={`font-display font-bold leading-[1.2] tracking-[-0.03em] text-balance transition group-hover:text-signal ${
            featured ? 'text-3xl sm:text-4xl' : 'text-xl sm:text-2xl'
          }`}
        >
          {title}
        </h2>
        <p
          className={`mt-3 text-muted ${
            featured
              ? 'text-base leading-relaxed sm:text-lg'
              : 'line-clamp-4 text-[15px] leading-relaxed'
          }`}
        >
          {excerpt}
        </p>
      </Link>

      {primaryTag && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link
            href={`/tags/${slugifyTag(primaryTag)}`}
            className="focus-ring rounded-full border border-rule px-2.5 py-0.5 font-mono text-xs text-muted transition hover:border-signal/40 hover:text-signal"
          >
            {primaryTag}
          </Link>
          {otherTags.length > 0 && (
            <span className="font-mono text-xs text-muted-dim">+{otherTags.length}</span>
          )}
        </div>
      )}
    </article>
  );
}
