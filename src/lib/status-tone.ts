/**
 * Colour system for publication status labels, shared by the feed cards and
 * the article pages so the same label reads the same everywhere:
 *
 * - Draft / Published / Archived are the article lifecycle states.
 *
 * `dot` and `pill` are static Tailwind palette classes (not theme tokens): the
 * runtime theme only repaints the six base colours, and status has to stay
 * distinguishable under any of them. Statuses are paired with a text label, so
 * colour is never the only signal.
 */

import type { ArticleStatus } from '@/content/articles';

export type EntryStatusKey = ArticleStatus;

export interface StatusTone {
  label: string;
  dot: string;
  pill: string;
}

export const STATUS_TONES: Record<EntryStatusKey, StatusTone> = {
  draft: {
    label: 'Draft',
    dot: 'bg-amber-300',
    pill: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  },
  published: {
    label: 'Published',
    dot: 'bg-signal',
    pill: 'border-signal/30 bg-signal/10 text-signal',
  },
  archived: {
    label: 'Archived',
    dot: 'bg-sky-300',
    pill: 'border-sky-300/30 bg-sky-300/10 text-sky-200',
  },
};

export function statusTone(key: EntryStatusKey): StatusTone {
  return STATUS_TONES[key];
}
