import Link from 'next/link';

import type { RelationType } from '@/content/articles';
import type { RelationEdge } from '@/lib/db';
import { MONO_KICKER } from '@/lib/typography';

const OUT_LABELS: Record<RelationType, string> = {
  corroborates: 'Corroborates',
  escalates: 'Escalates',
  contradicts: 'Contradicts',
  relates: 'Relates to',
};

const IN_LABELS: Record<RelationType, string> = {
  corroborates: 'Corroborated by',
  escalates: 'Escalated by',
  contradicts: 'Contradicted by',
  relates: 'Related to',
};

function labelFor(relation: RelationEdge): string {
  return relation.direction === 'out' ? OUT_LABELS[relation.type] : IN_LABELS[relation.type];
}

/**
 * The thread items on an article page: every relational link touching the
 * article, both directions, with human-readable labels ("Corroborates: X",
 * "Corroborated by: Y", ...). Hidden when empty.
 */
export function RelationThread({ relations }: { relations: RelationEdge[] }) {
  if (relations.length === 0) return null;

  return (
    <ul className="space-y-3">
      {relations.map((relation) => (
        <li
          key={`${relation.direction}-${relation.targetSlug}-${relation.type}`}
          className="rounded-lg border border-rule bg-surface px-4 py-3.5 transition hover:border-signal/40"
        >
          <span className={`${MONO_KICKER} text-signal`}>{labelFor(relation)}</span>
          <Link
            href={`/articles/${relation.targetSlug}`}
            className="focus-ring mt-1 block rounded-sm font-display text-base font-medium text-paper underline decoration-signal/30 underline-offset-4 transition hover:text-signal hover:decoration-signal"
          >
            {relation.targetTitle}
          </Link>
          {relation.note && (
            <p className="mt-1.5 text-sm leading-relaxed text-muted">{relation.note}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
