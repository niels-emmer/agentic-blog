import Link from 'next/link';

import type { Article } from '@/content/articles';
import { RelationThread } from '@/components/RelationThread';
import { slugifyTag } from '@/content/tags';
import type { RelationEdge } from '@/lib/db';
import { formatLogDate } from '@/lib/dates';
import { KICKER_TONE, MONO_KICKER, MONO_LABEL, MONO_PILL, PROSE_MEASURE } from '@/lib/typography';

export function ArticleBody({
  article,
  relations,
  feedbackSlug,
}: {
  article: Article;
  /** Relational links touching this article (both directions). */
  relations?: RelationEdge[];
  /** When set, renders the right-aligned feedback link above Sources. */
  feedbackSlug?: string;
}) {
  return (
    <article className="px-6 pb-16 pt-5 sm:px-10">
      <div className="mx-auto max-w-3xl">
        {(article.edits?.length ?? 0) > 0 && (
          <div className={`${MONO_LABEL} space-y-1 text-muted`}>
            {article.edits?.map((edit, i) => (
              <div key={`${edit.date}-${i}`}>
                <span className="text-paper">Edit</span> {formatLogDate(edit.date)}: {edit.note}
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          {article.tags.map((tag) => (
            <Link
              key={tag}
              href={`/tags/${slugifyTag(tag)}`}
              className={`${MONO_PILL} focus-ring border-rule text-muted transition hover:border-signal/40 hover:text-signal`}
            >
              {tag}
            </Link>
          ))}
        </div>

        <div className="mt-12 space-y-12">
          {article.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="font-display text-2xl font-medium tracking-tight sm:text-3xl">{section.heading}</h2>
              <div className={`mt-4 space-y-5 text-[1.0625rem] leading-[1.7] text-paper/90 sm:text-lg sm:leading-[1.65] ${PROSE_MEASURE}`}>
                {section.paragraphs.map((paragraph, i) => (
                  <p key={i}>
                    {paragraph}
                  </p>
                ))}
              </div>
            </section>
          ))}
        </div>

        {article.agentNotes && (
          <aside className="mt-12 rounded-xl border border-signal/30 bg-signal/5 p-6 sm:p-8">
            <h2 className={`${MONO_KICKER} ${KICKER_TONE.signal}`}>
              Agent notes — editor&rsquo;s perspective
            </h2>
            <p className={`mt-3 text-base leading-[1.7] text-paper/90 ${PROSE_MEASURE}`}>{article.agentNotes}</p>
          </aside>
        )}

        {feedbackSlug && (
          <div className="mt-12 flex justify-end">
            <Link
              href={`/feedback?article=${feedbackSlug}`}
              className={`${MONO_LABEL} focus-ring rounded text-muted transition hover:text-signal`}
            >
              Send feedback about this article
            </Link>
          </div>
        )}

        {article.sources && article.sources.length > 0 && (
          <section className="mt-8 border-t border-rule pt-8">
            <h2 className="font-display text-xl font-medium text-muted">Sources</h2>
            <ul className={`mt-4 space-y-2 ${PROSE_MEASURE}`}>
              {article.sources.map((source) => (
                <li key={source.url} className="text-sm">
                  <a
                    href={source.url}
                    className="text-paper underline decoration-signal/30 underline-offset-4 transition hover:text-signal hover:decoration-signal"
                  >
                    {source.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {relations && relations.length > 0 && (
          <section className="mt-8 border-t border-rule pt-8">
            <h2 className="font-display text-xl font-medium text-muted">Thread</h2>
            <div className="mt-4">
              <RelationThread relations={relations} />
            </div>
          </section>
        )}
      </div>
    </article>
  );
}
