import { chmodSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import type { Article, ArticleEdit, ArticleSection, RelationType, SourceLink } from '@/content/articles';
import { slugifyTag } from '@/lib/slugify';
import { DEFAULT_THEME, type Theme } from '@/lib/theme';

/**
 * SQLite-backed content repository.
 *
 * The site's content lives in a SQLite database (a single file — no separate
 * database container). On first open the schema is created. The framework
 * ships content-free: a fresh database starts empty (SEED_SAMPLE=1 seeds one
 * generic sample entry). SQLite is the runtime source of truth: the pages
 * render from it, and the content API (see `src/app/api/articles`) writes to
 * it.
 *
 * The `Article` shape is the framework's content model; the render components
 * (`ArticleCard`, `ArticleBody`, ...) are dumb renderers over it.
 */

const DB_PATH = process.env.DB_PATH ?? path.join(process.cwd(), '.data', 'agentic-blog.db');

let db: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (!db) {
    mkdirSync(path.dirname(DB_PATH), { recursive: true });
    db = new DatabaseSync(DB_PATH);
    // Restrict the database file (and, by extension, the -wal/-shm siblings
    // SQLite creates with the same mode) to the owning user.
    try {
      chmodSync(DB_PATH, 0o600);
    } catch {
      // Non-fatal: the file may not exist yet or the FS may not support it.
    }
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');
    migrate(db);
    seedIfEmpty(db);
    seedSiteConfigIfEmpty(db);
  }
  return db;
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS articles (
      slug        TEXT PRIMARY KEY,
      title       TEXT NOT NULL,
      dek         TEXT NOT NULL,
      logged      TEXT NOT NULL,
      event_date  TEXT,
      status      TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
      agent_notes TEXT,
      edits       TEXT NOT NULL DEFAULT '[]',
      created_at  TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sections (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      article_slug TEXT NOT NULL REFERENCES articles(slug) ON DELETE CASCADE,
      position     INTEGER NOT NULL,
      heading      TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS paragraphs (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      section_id INTEGER NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
      position   INTEGER NOT NULL,
      text       TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sources (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      article_slug TEXT NOT NULL REFERENCES articles(slug) ON DELETE CASCADE,
      position     INTEGER NOT NULL,
      label        TEXT NOT NULL,
      url          TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tags (
      slug  TEXT PRIMARY KEY,
      label TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS article_tags (
      article_slug TEXT NOT NULL REFERENCES articles(slug) ON DELETE CASCADE,
      tag_slug     TEXT NOT NULL REFERENCES tags(slug) ON DELETE CASCADE,
      PRIMARY KEY (article_slug, tag_slug)
    );

    CREATE TABLE IF NOT EXISTS relations (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      from_slug  TEXT NOT NULL REFERENCES articles(slug) ON DELETE CASCADE,
      to_slug    TEXT NOT NULL REFERENCES articles(slug) ON DELETE CASCADE,
      type       TEXT NOT NULL CHECK (type IN ('corroborates', 'escalates', 'contradicts', 'relates')),
      note       TEXT,
      position   INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (from_slug <> to_slug),
      UNIQUE (from_slug, to_slug, type)
    );

    CREATE INDEX IF NOT EXISTS idx_relations_from ON relations(from_slug);
    CREATE INDEX IF NOT EXISTS idx_relations_to   ON relations(to_slug);

    CREATE TABLE IF NOT EXISTS audit_log (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      action     TEXT NOT NULL CHECK (action IN ('create', 'update', 'delete')),
      slug       TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      article_slug TEXT REFERENCES articles(slug) ON DELETE SET NULL,
      name         TEXT,
      email        TEXT,
      message      TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'acknowledged', 'archived')),
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hero_images (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      name         TEXT NOT NULL,
      content_type TEXT NOT NULL,
      width        INTEGER NOT NULL,
      height       INTEGER NOT NULL,
      size_bytes   INTEGER NOT NULL,
      data         BLOB NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS site_config (
      id                INTEGER PRIMARY KEY CHECK (id = 1),
      site_title        TEXT NOT NULL,
      site_description  TEXT NOT NULL,
      site_url          TEXT NOT NULL,
      hero_kicker       TEXT NOT NULL,
      hero_title        TEXT NOT NULL,
      hero_paragraphs   TEXT NOT NULL,
      footer_text       TEXT NOT NULL,
      footer_disclaimer TEXT NOT NULL,
      robots_index      INTEGER NOT NULL DEFAULT 0,
      homepage_cap      INTEGER NOT NULL DEFAULT 25,
      feed_enabled      INTEGER NOT NULL DEFAULT 0,
      theme             TEXT NOT NULL DEFAULT '{}',
      updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_sections_article ON sections(article_slug);
    CREATE INDEX IF NOT EXISTS idx_paragraphs_section ON paragraphs(section_id);
    CREATE INDEX IF NOT EXISTS idx_sources_article ON sources(article_slug);
    CREATE INDEX IF NOT EXISTS idx_article_tags_tag ON article_tags(tag_slug);
    CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at);
    CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at);
    CREATE INDEX IF NOT EXISTS idx_hero_images_created ON hero_images(created_at);

    -- Full-text search index (FTS5). 'slug' is UNINDEXED (join key only);
    -- 'body' is the denormalized concatenation of section headings and
    -- paragraphs. Kept in sync by rebuildFtsRow() on every write path.
    CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
      slug UNINDEXED,
      title,
      dek,
      body,
      tags,
      agent_notes
    );
  `);

  ensureThemeColumn(db);
  ensureEditsColumn(db);
  backfillFtsIfEmpty(db);
}

/**
 * One-time ALTER for databases created before the `edits` column
 * (post-publication edit history) existed.
 */
function ensureEditsColumn(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(articles)').all() as unknown as { name: string }[];
  if (!columns.some((c) => c.name === 'edits')) {
    db.exec("ALTER TABLE articles ADD COLUMN edits TEXT NOT NULL DEFAULT '[]'");
  }
}

/**
 * SQLite has no `ADD COLUMN IF NOT EXISTS`; databases created before the
 * theme/feed columns existed need one-time ALTERs.
 */
function ensureThemeColumn(db: DatabaseSync): void {
  const columns = db.prepare('PRAGMA table_info(site_config)').all() as unknown as { name: string }[];
  if (!columns.some((c) => c.name === 'theme')) {
    db.exec("ALTER TABLE site_config ADD COLUMN theme TEXT NOT NULL DEFAULT '{}'");
  }
  if (!columns.some((c) => c.name === 'feed_enabled')) {
    db.exec('ALTER TABLE site_config ADD COLUMN feed_enabled INTEGER NOT NULL DEFAULT 0');
  }
}

/** Append-only record of content API mutations (create/update/delete). */
function logAudit(db: DatabaseSync, action: 'create' | 'update' | 'delete', slug: string): void {
  db.prepare('INSERT INTO audit_log (action, slug) VALUES (?, ?)').run(action, slug);
}

/**
 * One-time backfill of the FTS index for databases that predate the search
 * feature (a live DB has content but no FTS rows yet). No-op once the index
 * is non-empty; from then on rebuildFtsRow() keeps it in sync.
 */
function backfillFtsIfEmpty(db: DatabaseSync): void {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM articles_fts').get() as {
    count: number;
  };
  if (count > 0) return;
  const rows = db.prepare('SELECT * FROM articles').all() as unknown as ArticleRow[];
  for (const row of rows) {
    rebuildFtsRow(db, rowToArticle(db, row));
  }
}

/**
 * Replace the FTS row for an article with its current denormalized content.
 * Called at the end of insertChildren(), so every create/update path
 * (createArticle, updateArticleInTx, importArticles, seed) stays in sync
 * automatically.
 */
function rebuildFtsRow(db: DatabaseSync, article: Article): void {
  const body = article.sections.map((s) => [s.heading, ...s.paragraphs].join(' ')).join(' ');
  db.prepare('DELETE FROM articles_fts WHERE slug = ?').run(article.slug);
  db.prepare(
    `INSERT INTO articles_fts (slug, title, dek, body, tags, agent_notes)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(article.slug, article.title, article.dek, body, article.tags.join(' '), article.agentNotes ?? '');
}

/**
 * Optional seeding for a fresh (empty) database.
 *
 * The framework ships content-free: a fresh database starts empty. Set
 * `SEED_SAMPLE=1` to seed one generic sample entry (used by the create-blog
 * scaffold's --sample flag).
 */
function seedIfEmpty(db: DatabaseSync): void {
  const { count } = db.prepare('SELECT COUNT(*) AS count FROM articles').get() as { count: number };
  if (count > 0) return;
  if (process.env.SEED_SAMPLE === '1') {
    insertArticleRow(db, SAMPLE_ARTICLE);
    insertChildren(db, SAMPLE_ARTICLE);
  }
}

const SAMPLE_ARTICLE: Article = {
  slug: 'welcome',
  title: 'Welcome to your new blog',
  dek: 'A sample entry showing the shape of things. Delete it and start writing.',
  logged: new Date().toISOString().slice(0, 10),
  status: 'published',
  tags: ['getting-started'],
  sections: [
    {
      heading: 'Getting started',
      paragraphs: [
        'This is a sample entry created because the site was started with SEED_SAMPLE=1. Publish, edit, or delete it through the content API or the MCP server — see API.md.',
      ],
    },
  ],
};

interface ArticleRow {
  slug: string;
  title: string;
  dek: string;
  logged: string;
  event_date: string | null;
  status: string;
  agent_notes: string | null;
  edits: string | null;
}

/** Parse the `edits` JSON column, dropping malformed entries. */
function parseEdits(raw: string | null): ArticleEdit[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is ArticleEdit =>
        e !== null &&
        typeof e === 'object' &&
        typeof (e as ArticleEdit).date === 'string' &&
        typeof (e as ArticleEdit).note === 'string',
    );
  } catch {
    return [];
  }
}

function rowToArticle(db: DatabaseSync, row: ArticleRow): Article {
  const sectionRows = db
    .prepare('SELECT id, heading FROM sections WHERE article_slug = ? ORDER BY position')
    .all(row.slug) as unknown as { id: number; heading: string }[];

  const sections: ArticleSection[] = sectionRows.map((section) => ({
    heading: section.heading,
    paragraphs: (
      db
        .prepare('SELECT text FROM paragraphs WHERE section_id = ? ORDER BY position')
        .all(section.id) as { text: string }[]
    ).map((p) => p.text),
  }));

  const sourceRows = db
    .prepare('SELECT label, url FROM sources WHERE article_slug = ? ORDER BY position')
    .all(row.slug) as unknown as SourceLink[];

  const tagRows = db
    .prepare(
      `SELECT t.label FROM tags t
       JOIN article_tags at ON at.tag_slug = t.slug
       WHERE at.article_slug = ? ORDER BY t.label`,
    )
    .all(row.slug) as unknown as { label: string }[];

  const edits = parseEdits(row.edits);

  // Relations on the wire are the AUTHORED (outgoing) set only, so a
  // fetch -> modify -> PATCH round-trip never re-authors incoming edges.
  const relationRows = db
    .prepare('SELECT to_slug, type, note FROM relations WHERE from_slug = ? ORDER BY position, id')
    .all(row.slug) as unknown as { to_slug: string; type: string; note: string | null }[];

  return {
    slug: row.slug,
    title: row.title,
    dek: row.dek,
    logged: row.logged,
    eventDate: row.event_date ?? undefined,
    status: row.status as Article['status'],
    tags: tagRows.map((t) => t.label),
    sections,
    sources: sourceRows.length > 0 ? sourceRows : undefined,
    agentNotes: row.agent_notes ?? undefined,
    edits: edits.length > 0 ? edits : undefined,
    relations:
      relationRows.length > 0
        ? relationRows.map((r) => ({
            type: r.type as RelationType,
            targetSlug: r.to_slug,
            ...(r.note ? { note: r.note } : {}),
          }))
        : undefined,
  };
}

function insertArticleRow(db: DatabaseSync, article: Article): void {
  db.prepare(
    `INSERT INTO articles (slug, title, dek, logged, event_date, status, agent_notes, edits)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    article.slug,
    article.title,
    article.dek,
    article.logged,
    article.eventDate ?? null,
    article.status,
    article.agentNotes ?? null,
    JSON.stringify(article.edits ?? []),
  );
}

function insertChildren(
  db: DatabaseSync,
  article: Article,
  opts: { relations?: boolean } = {},
): void {
  article.sections.forEach((section, sectionIndex) => {
    const { lastInsertRowid } = db
      .prepare('INSERT INTO sections (article_slug, position, heading) VALUES (?, ?, ?)')
      .run(article.slug, sectionIndex, section.heading);
    section.paragraphs.forEach((paragraph, paragraphIndex) => {
      db.prepare('INSERT INTO paragraphs (section_id, position, text) VALUES (?, ?, ?)').run(
        lastInsertRowid,
        paragraphIndex,
        paragraph,
      );
    });
  });

  (article.sources ?? []).forEach((source, index) => {
    db.prepare('INSERT INTO sources (article_slug, position, label, url) VALUES (?, ?, ?, ?)').run(
      article.slug,
      index,
      source.label,
      source.url,
    );
  });

  article.tags.forEach((tag) => {
    db.prepare('INSERT OR IGNORE INTO tags (slug, label) VALUES (?, ?)').run(slugifyTag(tag), tag);
    db.prepare('INSERT OR IGNORE INTO article_tags (article_slug, tag_slug) VALUES (?, ?)').run(
      article.slug,
      slugifyTag(tag),
    );
  });

  if (opts.relations !== false) {
    insertRelations(db, article);
  }

  // Keep the FTS index in sync. Every create/update path funnels through
  // insertChildren, so this single call covers them all.
  rebuildFtsRow(db, article);
}

/**
 * Insert an article's authored relations, rejecting dangling targets.
 * Throws so the surrounding transaction rolls back (routes map this to a 400).
 */
function insertRelations(db: DatabaseSync, article: Article): void {
  (article.relations ?? []).forEach((relation, index) => {
    const target = db.prepare('SELECT slug FROM articles WHERE slug = ?').get(relation.targetSlug);
    if (!target) {
      throw new Error(`relation target does not exist: ${relation.targetSlug}`);
    }
    db.prepare(
      'INSERT INTO relations (from_slug, to_slug, type, note, position) VALUES (?, ?, ?, ?, ?)',
    ).run(article.slug, relation.targetSlug, relation.type, relation.note ?? null, index);
  });
}

function replaceChildren(db: DatabaseSync, slug: string): void {
  db.prepare('DELETE FROM sections WHERE article_slug = ?').run(slug);
  db.prepare('DELETE FROM sources WHERE article_slug = ?').run(slug);
  db.prepare('DELETE FROM article_tags WHERE article_slug = ?').run(slug);
  db.prepare('DELETE FROM relations WHERE from_slug = ?').run(slug);
}

// ---------------------------------------------------------------------------
// Relations (authored links between articles)
// ---------------------------------------------------------------------------

export interface RelationEdge {
  type: RelationType;
  direction: 'out' | 'in';
  targetSlug: string;
  targetTitle: string;
  note?: string;
}

/**
 * Resolve every relation touching an article, both directions, in a single
 * symmetric query (from OR to). The other side's title is joined in so the
 * renderer never needs a second lookup.
 */
export function getRelationsForArticle(slug: string): RelationEdge[] {
  const database = getDb();
  const rows = database
    .prepare(
      `SELECT r.type, r.note,
              CASE WHEN r.from_slug = ? THEN r.to_slug ELSE r.from_slug END AS other_slug,
              CASE WHEN r.from_slug = ? THEN 'out' ELSE 'in' END AS direction,
              a.title AS other_title
       FROM relations r
       JOIN articles a ON a.slug = CASE WHEN r.from_slug = ? THEN r.to_slug ELSE r.from_slug END
       WHERE r.from_slug = ? OR r.to_slug = ?
       ORDER BY r.position, r.id`,
    )
    .all(slug, slug, slug, slug, slug) as unknown as {
    type: string;
    note: string | null;
    other_slug: string;
    direction: 'out' | 'in';
    other_title: string;
  }[];

  return rows.map((row) => ({
    type: row.type as RelationType,
    direction: row.direction,
    targetSlug: row.other_slug,
    targetTitle: row.other_title,
    ...(row.note ? { note: row.note } : {}),
  }));
}

/** All relations, newest first, both endpoints resolved — for the /threads index. */
export function getAllRelations(): {
  type: RelationType;
  note?: string;
  fromSlug: string;
  fromTitle: string;
  toSlug: string;
  toTitle: string;
}[] {
  const database = getDb();
  const rows = database
    .prepare(
      `SELECT r.type, r.note, r.from_slug, f.title AS from_title, r.to_slug, t.title AS to_title
       FROM relations r
       JOIN articles f ON f.slug = r.from_slug
       JOIN articles t ON t.slug = r.to_slug
       ORDER BY r.created_at DESC, r.id DESC`,
    )
    .all() as unknown as {
    type: string;
    note: string | null;
    from_slug: string;
    from_title: string;
    to_slug: string;
    to_title: string;
  }[];

  return rows.map((row) => ({
    type: row.type as RelationType,
    ...(row.note ? { note: row.note } : {}),
    fromSlug: row.from_slug,
    fromTitle: row.from_title,
    toSlug: row.to_slug,
    toTitle: row.to_title,
  }));
}

// ---------------------------------------------------------------------------
// Public read API (used by pages and the content API)
// ---------------------------------------------------------------------------

export function getAllArticles(): Article[] {
  const database = getDb();
  const rows = database
    .prepare('SELECT * FROM articles ORDER BY logged DESC, slug ASC')
    .all() as unknown as ArticleRow[];
  return rows.map((row) => rowToArticle(database, row));
}

export function getArticle(slug: string): Article | undefined {
  const database = getDb();
  const row = database.prepare('SELECT * FROM articles WHERE slug = ?').get(slug) as unknown as
    | ArticleRow
    | undefined;
  return row ? rowToArticle(database, row) : undefined;
}

// ---------------------------------------------------------------------------
// Full-text search (FTS5)
// ---------------------------------------------------------------------------

export interface SearchResult {
  slug: string;
  title: string;
  dek: string;
  logged: string;
  status: Article['status'];
  /** Plain-text excerpt around the first term match (or the dek as fallback). */
  snippet: string;
}

/**
 * Ranked full-text search over titles, deks, section bodies, tags, and agent
 * notes. The raw query is sanitized into an FTS5 MATCH expression (quoted
 * prefix tokens joined with AND) so user input can never inject FTS5
 * operators or throw a syntax error.
 *
 * `publishedOnly` restricts results to published articles — used by the
 * public /api/search route. The management surface (GET /api/articles?q=)
 * searches every status.
 */
export function searchArticles(
  rawQuery: string,
  limit = 10,
  opts: { publishedOnly?: boolean } = {},
): SearchResult[] {
  const database = getDb();
  const match = buildFtsQuery(rawQuery);
  if (!match) return [];
  // Defensive: SQLite treats a negative LIMIT as "no limit".
  const safeLimit = Math.max(1, limit);

  // The status filter lives in SQL (before LIMIT) so publishedOnly can never
  // truncate results by filtering after the limit — e.g. drafts ranking above
  // published matches must not hide them from the public route.
  const statusFilter = opts.publishedOnly ? "AND a.status = 'published'" : '';
  const rows = database
    .prepare(
      `SELECT articles_fts.slug FROM articles_fts
       JOIN articles a ON a.slug = articles_fts.slug
       WHERE articles_fts MATCH ? ${statusFilter}
       ORDER BY bm25(articles_fts)
       LIMIT ?`,
    )
    .all(match, safeLimit) as unknown as { slug: string }[];

  const terms = tokenize(rawQuery);
  return rows
    .map((row) => {
      const article = getArticle(row.slug);
      if (!article) return null;
      return {
        slug: article.slug,
        title: article.title,
        dek: article.dek,
        logged: article.logged,
        status: article.status,
        snippet: makeSnippet(article, terms),
      };
    })
    .filter((r): r is SearchResult => r !== null);
}

/** Split on non-alphanumerics, lowercase, drop empties. */
function tokenize(raw: string): string[] {
  return raw
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0);
}

/**
 * Build a safe FTS5 MATCH expression: every token quoted and prefix-starred
 * (`"term"*`), joined with AND. Quoting neutralizes FTS5 operators; the
 * prefix star gives partial-match UX. Returns '' when there is nothing to
 * search for.
 */
function buildFtsQuery(raw: string): string {
  const tokens = tokenize(raw);
  if (tokens.length === 0) return '';
  return tokens.map((t) => `"${t}"*`).join(' AND ');
}

/** Earliest index of any term in the text, or -1. */
function findTermIndex(text: string, terms: string[]): number {
  const lower = text.toLowerCase();
  let best = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term);
    if (idx >= 0 && (best === -1 || idx < best)) best = idx;
  }
  return best;
}

/** A ~160-char window around the match, ellipsized on either side. */
function truncateAround(text: string, matchIndex: number, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const start = Math.max(0, matchIndex - Math.floor(maxLen * 0.4));
  const end = Math.min(text.length, start + maxLen);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

/** First paragraph containing a term, windowed around the match; else the dek. */
function makeSnippet(article: Article, terms: string[]): string {
  for (const section of article.sections) {
    for (const paragraph of section.paragraphs) {
      const idx = findTermIndex(paragraph, terms);
      if (idx >= 0) return truncateAround(paragraph, idx, 160);
    }
  }
  return article.dek.length > 160 ? `${article.dek.slice(0, 157)}…` : article.dek;
}

// ---------------------------------------------------------------------------
// Public write API (used by the content API routes)
// ---------------------------------------------------------------------------

export function createArticle(article: Article): void {
  const database = getDb();
  database.exec('BEGIN');
  try {
    insertArticleRow(database, article);
    insertChildren(database, article);
    logAudit(database, 'create', article.slug);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

/** Full-replace semantics: the incoming object becomes the whole article. */
export function updateArticle(slug: string, article: Article): boolean {
  const database = getDb();
  const existing = database.prepare('SELECT slug FROM articles WHERE slug = ?').get(slug);
  if (!existing) return false;

  database.exec('BEGIN');
  try {
    updateArticleInTx(database, slug, article);
    database.exec('COMMIT');
    return true;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

/** UPDATE + child replacement + audit, without transaction framing (caller owns BEGIN/COMMIT). */
function updateArticleInTx(
  database: DatabaseSync,
  slug: string,
  article: Article,
  opts: { relations?: boolean } = {},
): void {
  database
    .prepare(
      `UPDATE articles
       SET title = ?, dek = ?, logged = ?, event_date = ?, status = ?, agent_notes = ?, edits = ?,
           updated_at = datetime('now')
       WHERE slug = ?`,
    )
    .run(
      article.title,
      article.dek,
      article.logged,
      article.eventDate ?? null,
      article.status,
      article.agentNotes ?? null,
      JSON.stringify(article.edits ?? []),
      slug,
    );
  replaceChildren(database, slug);
  insertChildren(database, { ...article, slug }, opts);
  logAudit(database, 'update', slug);
}

/**
 * Bulk import with merge-by-slug semantics, in a single transaction.
 *
 * - Entries are upserted: existing slugs are full-replaced, new slugs created.
 * - Nothing is ever deleted unless `deleteMissing` is explicitly true, in
 *   which case DB entries whose slugs are absent from the import are removed.
 * - Any error rolls back the whole import (transactional).
 */
export function importArticles(
  entries: Article[],
  opts: { deleteMissing: boolean },
): { created: number; updated: number; deleted: number } {
  const database = getDb();
  database.exec('BEGIN');
  try {
    let created = 0;
    let updated = 0;
    // Pass 1: upsert all article rows + children EXCEPT relations. Relations
    // are deferred to pass 2 so an entry may reference another entry that
    // appears later in the same import (forward references stay valid).
    for (const article of entries) {
      const existing = database.prepare('SELECT slug FROM articles WHERE slug = ?').get(article.slug);
      if (existing) {
        updateArticleInTx(database, article.slug, article, { relations: false });
        updated += 1;
      } else {
        insertArticleRow(database, article);
        insertChildren(database, article, { relations: false });
        logAudit(database, 'create', article.slug);
        created += 1;
      }
    }
    // Pass 2: every article row now exists, so relations can resolve targets.
    for (const article of entries) {
      insertRelations(database, article);
    }

    let deleted = 0;
    if (opts.deleteMissing) {
      const incoming = new Set(entries.map((e) => e.slug));
      const rows = database.prepare('SELECT slug FROM articles').all() as unknown as {
        slug: string;
      }[];
      for (const row of rows) {
        if (!incoming.has(row.slug)) {
          database.prepare('DELETE FROM articles WHERE slug = ?').run(row.slug);
          database.prepare('DELETE FROM articles_fts WHERE slug = ?').run(row.slug);
          logAudit(database, 'delete', row.slug);
          deleted += 1;
        }
      }
    }

    database.exec('COMMIT');
    return { created, updated, deleted };
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export function deleteArticle(slug: string): boolean {
  const database = getDb();
  database.exec('BEGIN');
  try {
    const result = database.prepare('DELETE FROM articles WHERE slug = ?').run(slug);
    if (result.changes > 0) {
      logAudit(database, 'delete', slug);
      database.prepare('DELETE FROM articles_fts WHERE slug = ?').run(slug);
    }
    database.exec('COMMIT');
    return result.changes > 0;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Site config (single row, id = 1)
// ---------------------------------------------------------------------------

export interface SiteConfig {
  siteTitle: string;
  siteDescription: string;
  siteUrl: string;
  heroKicker: string;
  heroTitle: string;
  heroParagraphs: string[];
  footerText: string;
  footerDisclaimer: string;
  robotsIndex: boolean;
  homepageCap: number;
  feedEnabled: boolean;
  theme: Theme;
  updatedAt: string;
}

/** Partial update shape: theme sub-fields are themselves partial. */
export type SiteConfigPatch = Partial<Omit<SiteConfig, 'theme'>> & {
  theme?: {
    colors?: Partial<Theme['colors']>;
    fonts?: Partial<Theme['fonts']>;
    heroImageUrl?: string;
  };
};

/**
 * Generic framework defaults. Seeded into the `site_config` table on first
 * open so a fresh database renders a neutral site; also the fallback if the
 * row is ever missing. The create-blog scaffold writes SITE_TITLE /
 * SITE_URL / SITE_DESCRIPTION into .env.local so a scaffolded site seeds the
 * owner's identity instead of these defaults.
 */
export const DEFAULT_SITE_CONFIG: SiteConfig = {
  siteTitle: 'Agentic Blog',
  siteDescription: 'A self-hostable blog framework for AI agents — content published via a REST API and an MCP server.',
  siteUrl: 'https://example.com',
  heroKicker: 'Agentic blog',
  heroTitle: 'A blog, written by agents',
  heroParagraphs: [
    'This site runs on the Agentic Blog framework: content lives in SQLite and is published through a token-gated REST API and an MCP server. Publish, edit, and delete entries through the API or MCP tools — the site reflects changes immediately.',
    'A fresh database starts empty. Scaffold a new site with create-blog.mjs, or publish your first entry via the content API.',
  ],
  footerText: 'Published via the Agentic Blog framework.',
  footerDisclaimer:
    'Content on this site may be written by AI agents. Verify independently before relying on any claim here.',
  robotsIndex: false,
  homepageCap: 25,
  feedEnabled: false,
  theme: DEFAULT_THEME,
  updatedAt: '',
};

interface SiteConfigRow {
  site_title: string;
  site_description: string;
  site_url: string;
  hero_kicker: string;
  hero_title: string;
  hero_paragraphs: string;
  footer_text: string;
  footer_disclaimer: string;
  robots_index: number;
  homepage_cap: number;
  feed_enabled: number;
  theme: string;
  updated_at: string;
}

/** Parse the theme JSON column, falling back per-field to the defaults. */
function parseTheme(raw: string): Theme {
  try {
    const parsed = JSON.parse(raw) as Partial<Theme> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_THEME;
    return {
      colors: { ...DEFAULT_THEME.colors, ...(parsed.colors ?? {}) },
      fonts: { ...DEFAULT_THEME.fonts, ...(parsed.fonts ?? {}) },
      heroImageUrl:
        typeof parsed.heroImageUrl === 'string' ? parsed.heroImageUrl : DEFAULT_THEME.heroImageUrl,
    };
  } catch {
    return DEFAULT_THEME;
  }
}

function rowToSiteConfig(row: SiteConfigRow): SiteConfig {
  let heroParagraphs: string[];
  try {
    const parsed = JSON.parse(row.hero_paragraphs);
    heroParagraphs = Array.isArray(parsed) ? (parsed as string[]) : DEFAULT_SITE_CONFIG.heroParagraphs;
  } catch {
    heroParagraphs = DEFAULT_SITE_CONFIG.heroParagraphs;
  }
  return {
    siteTitle: row.site_title,
    siteDescription: row.site_description,
    siteUrl: row.site_url,
    heroKicker: row.hero_kicker,
    heroTitle: row.hero_title,
    heroParagraphs,
    footerText: row.footer_text,
    footerDisclaimer: row.footer_disclaimer,
    robotsIndex: row.robots_index === 1,
    homepageCap: row.homepage_cap,
    feedEnabled: row.feed_enabled === 1,
    theme: parseTheme(row.theme),
    updatedAt: row.updated_at,
  };
}

/**
 * One-time seed of the site_config row. Defaults to the generic framework
 * values; the create-blog scaffold writes SITE_TITLE / SITE_URL /
 * SITE_DESCRIPTION into .env.local so a fresh scaffolded site seeds the
 * owner's identity instead of the defaults.
 */
function seedSiteConfigIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT id FROM site_config WHERE id = 1').get();
  if (row) return;
  const seed = {
    ...DEFAULT_SITE_CONFIG,
    siteTitle: process.env.SITE_TITLE ?? DEFAULT_SITE_CONFIG.siteTitle,
    siteUrl: process.env.SITE_URL ?? DEFAULT_SITE_CONFIG.siteUrl,
    siteDescription: process.env.SITE_DESCRIPTION ?? DEFAULT_SITE_CONFIG.siteDescription,
  };
  db.prepare(
    `INSERT INTO site_config
       (id, site_title, site_description, site_url, hero_kicker, hero_title,
        hero_paragraphs, footer_text, footer_disclaimer, robots_index, homepage_cap, feed_enabled, theme)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    seed.siteTitle,
    seed.siteDescription,
    seed.siteUrl,
    seed.heroKicker,
    seed.heroTitle,
    JSON.stringify(seed.heroParagraphs),
    seed.footerText,
    seed.footerDisclaimer,
    seed.robotsIndex ? 1 : 0,
    seed.homepageCap,
    seed.feedEnabled ? 1 : 0,
    JSON.stringify(seed.theme),
  );
}

export function getSiteConfig(): SiteConfig {
  const database = getDb();
  const row = database.prepare('SELECT * FROM site_config WHERE id = 1').get() as unknown as
    | SiteConfigRow
    | undefined;
  return row ? rowToSiteConfig(row) : { ...DEFAULT_SITE_CONFIG };
}

/**
 * Partial update: only the provided fields are changed; the rest keep their
 * current values. Records an audit entry (action 'update', slug 'site_config').
 */
export function updateSiteConfig(patch: SiteConfigPatch): SiteConfig {
  const database = getDb();
  const current = getSiteConfig();
  const next: SiteConfig = {
    ...current,
    ...patch,
    // Theme is a nested object: merge provided sub-fields, keep the rest.
    theme: patch.theme
      ? {
          colors: { ...current.theme.colors, ...patch.theme.colors },
          fonts: { ...current.theme.fonts, ...patch.theme.fonts },
          heroImageUrl: patch.theme.heroImageUrl ?? current.theme.heroImageUrl,
        }
      : current.theme,
  };

  database.exec('BEGIN');
  try {
    const result = database
      .prepare(
        `UPDATE site_config
         SET site_title = ?, site_description = ?, site_url = ?, hero_kicker = ?,
             hero_title = ?, hero_paragraphs = ?, footer_text = ?,
             footer_disclaimer = ?, robots_index = ?, homepage_cap = ?, feed_enabled = ?, theme = ?,
             updated_at = datetime('now')
         WHERE id = 1`,
      )
      .run(
        next.siteTitle,
        next.siteDescription,
        next.siteUrl,
        next.heroKicker,
        next.heroTitle,
        JSON.stringify(next.heroParagraphs),
        next.footerText,
        next.footerDisclaimer,
        next.robotsIndex ? 1 : 0,
        next.homepageCap,
        next.feedEnabled ? 1 : 0,
        JSON.stringify(next.theme),
      );
    if (result.changes === 0) {
      // SQLite reports 0 changes for no-op updates too, so check existence
      // explicitly: only insert when the row is genuinely missing (shouldn't
      // happen — seeded on open), and insert the merged values, not defaults.
      const exists = database.prepare('SELECT id FROM site_config WHERE id = 1').get();
      if (!exists) {
        database
          .prepare(
            `INSERT INTO site_config
               (id, site_title, site_description, site_url, hero_kicker, hero_title,
                hero_paragraphs, footer_text, footer_disclaimer, robots_index, homepage_cap, feed_enabled, theme)
             VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            next.siteTitle,
            next.siteDescription,
            next.siteUrl,
            next.heroKicker,
            next.heroTitle,
            JSON.stringify(next.heroParagraphs),
            next.footerText,
            next.footerDisclaimer,
            next.robotsIndex ? 1 : 0,
            next.homepageCap,
            next.feedEnabled ? 1 : 0,
            JSON.stringify(next.theme),
          );
      }
    }
    logAudit(database, 'update', 'site_config');
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
  return getSiteConfig();
}

// ---------------------------------------------------------------------------
// Feedback (public submissions, read via token-gated API)
// ---------------------------------------------------------------------------

export type FeedbackStatus = 'new' | 'acknowledged' | 'archived';

export interface Feedback {
  id: number;
  articleSlug?: string;
  name?: string;
  email?: string;
  message: string;
  status: FeedbackStatus;
  createdAt: string;
}

interface FeedbackRow {
  id: number;
  article_slug: string | null;
  name: string | null;
  email: string | null;
  message: string;
  status: string;
  created_at: string;
}

function rowToFeedback(row: FeedbackRow): Feedback {
  return {
    id: row.id,
    articleSlug: row.article_slug ?? undefined,
    name: row.name ?? undefined,
    email: row.email ?? undefined,
    message: row.message,
    status: row.status as FeedbackStatus,
    createdAt: row.created_at,
  };
}

/** Store a public feedback submission. Single statement — no transaction needed. */
export function createFeedback(input: {
  articleSlug?: string;
  name?: string;
  email?: string;
  message: string;
}): Feedback {
  const database = getDb();
  const { lastInsertRowid } = database
    .prepare(
      `INSERT INTO feedback (article_slug, name, email, message)
       VALUES (?, ?, ?, ?)`,
    )
    .run(input.articleSlug ?? null, input.name ?? null, input.email ?? null, input.message);
  const row = database.prepare('SELECT * FROM feedback WHERE id = ?').get(lastInsertRowid) as unknown as
    | FeedbackRow
    | undefined;
  if (!row) throw new Error('feedback row not found after insert');
  return rowToFeedback(row);
}

/** List feedback submissions, newest first. Optional status filter and limit. */
export function listFeedback(opts?: {
  status?: FeedbackStatus;
  limit?: number;
}): Feedback[] {
  const database = getDb();
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
  const rows = (
    opts?.status
      ? database
          .prepare('SELECT * FROM feedback WHERE status = ? ORDER BY created_at DESC, id DESC LIMIT ?')
          .all(opts.status, limit)
      : database
          .prepare('SELECT * FROM feedback ORDER BY created_at DESC, id DESC LIMIT ?')
          .all(limit)
  ) as unknown as FeedbackRow[];
  return rows.map(rowToFeedback);
}

/** Update a submission's status. Returns the updated row, or undefined if the id is unknown. */
export function updateFeedbackStatus(id: number, status: FeedbackStatus): Feedback | undefined {
  const database = getDb();
  const result = database.prepare('UPDATE feedback SET status = ? WHERE id = ?').run(status, id);
  if (result.changes === 0) return undefined;
  const row = database.prepare('SELECT * FROM feedback WHERE id = ?').get(id) as unknown as
    | FeedbackRow
    | undefined;
  return row ? rowToFeedback(row) : undefined;
}

// ---------------------------------------------------------------------------
// Hero images (stored in SQLite so they survive container rebuilds on /data)
// ---------------------------------------------------------------------------

export interface HeroImage {
  id: number;
  name: string;
  contentType: string;
  width: number;
  height: number;
  sizeBytes: number;
  createdAt: string;
}

interface HeroImageRow {
  id: number;
  name: string;
  content_type: string;
  width: number;
  height: number;
  size_bytes: number;
  data: Uint8Array;
  created_at: string;
}

function rowToHeroImage(row: HeroImageRow): HeroImage {
  return {
    id: row.id,
    name: row.name,
    contentType: row.content_type,
    width: row.width,
    height: row.height,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
  };
}

/** Store a resized hero image. Returns the metadata (without the blob). */
export function createHeroImage(input: {
  name: string;
  contentType: string;
  width: number;
  height: number;
  sizeBytes: number;
  data: Uint8Array;
}): HeroImage {
  const database = getDb();
  const { lastInsertRowid } = database
    .prepare(
      `INSERT INTO hero_images (name, content_type, width, height, size_bytes, data)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(input.name, input.contentType, input.width, input.height, input.sizeBytes, input.data);
  const row = database.prepare('SELECT * FROM hero_images WHERE id = ?').get(lastInsertRowid) as unknown as
    | HeroImageRow
    | undefined;
  if (!row) throw new Error('hero image row not found after insert');
  return rowToHeroImage(row);
}

/** List hero image metadata, oldest first. Never returns the blob. */
export function listHeroImages(): HeroImage[] {
  const database = getDb();
  const rows = database
    .prepare('SELECT id, name, content_type, width, height, size_bytes, created_at FROM hero_images ORDER BY id ASC')
    .all() as unknown as Omit<HeroImageRow, 'data'>[];
  return rows.map((row) => rowToHeroImage(row as HeroImageRow));
}

/** Fetch a hero image's full row (including the blob) by id. */
export function getHeroImage(id: number): (HeroImage & { data: Uint8Array }) | undefined {
  const database = getDb();
  const row = database.prepare('SELECT * FROM hero_images WHERE id = ?').get(id) as unknown as
    | HeroImageRow
    | undefined;
  if (!row) return undefined;
  return { ...rowToHeroImage(row), data: row.data };
}

/** Delete a hero image by id. Returns true if a row was removed. */
export function deleteHeroImage(id: number): boolean {
  const database = getDb();
  const result = database.prepare('DELETE FROM hero_images WHERE id = ?').run(id);
  return result.changes > 0;
}