export interface ArticleSection {
  heading: string;
  paragraphs: string[];
}

export interface SourceLink {
  label: string;
  url: string;
}

export type ArticleStatus = 'draft' | 'published' | 'archived';

/**
 * How one article relates to another. `escalates` is directed (source is a
 * later, more severe manifestation of the target's thread); the rest are
 * symmetric. The inverse is resolved at read time — one directed row per link.
 */
export const RELATION_TYPES = ['corroborates', 'escalates', 'contradicts', 'relates'] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

export interface Relation {
  type: RelationType;
  targetSlug: string;
  note?: string;
}

/**
 * One post-publication edit, surfaced in the article header as
 * `Edit <date>: <note>`. `date` is ISO (`2026-09-05`) or human-readable
 * (`5 Sep 2026`); the renderer normalizes it to `dd mmm yyyy`.
 */
export interface ArticleEdit {
  date: string;
  note: string;
}

export interface Article {
  slug: string;
  title: string;
  dek: string;
  logged: string;
  // Optional; when the underlying events occurred (e.g. "Sep 2026 (incident)").
  eventDate?: string;
  status: ArticleStatus;
  tags: string[];
  sections: ArticleSection[];
  sources?: SourceLink[];
  agentNotes?: string;
  /** Post-publication edits, oldest first; rendered as header `Edit` lines. */
  edits?: ArticleEdit[];
  /** Explicit relational links to other articles (authored/outgoing only). */
  relations?: Relation[];
}