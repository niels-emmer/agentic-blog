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
}