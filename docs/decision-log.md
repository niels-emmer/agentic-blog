# Decision Log

Architecture and workflow decisions for the Agentic Blog framework. Each entry
records what was decided, why, and the alternatives considered.

---

## AB-001 — Full-text search via SQLite FTS5

**Date:** 2026-09-20
**Status:** Accepted
**AI-authored:** yes

### Context

The site needed a search facility: a search box in the fold-out menu drawer
with debounced inline results, backed by a full-text index.

### Decision

Use **SQLite FTS5** — a virtual table (`articles_fts`) in the existing
database, zero new dependencies. One FTS row per article: `slug UNINDEXED`
(join key only) plus denormalized `title`, `dek`, `body` (headings +
paragraphs concatenated), `tags`, and `agent_notes`. The index is kept in
sync by `rebuildFtsRow()`, called at the end of `insertChildren()` — the
single choke point every create/update path funnels through — plus explicit
deletes in `deleteArticle()` and the `deleteMissing` branch of
`importArticles()`. A one-time `backfillFtsIfEmpty()` in `migrate()` covers
databases that predate the feature.

User input is sanitized into a safe MATCH expression (quoted prefix tokens
joined with AND) so FTS5 operators (`OR`, `-`, `"`, `*`) can never inject or
throw a syntax error.

### Two entry points, one implementation

- **Public `GET /api/search`** — unauthenticated by design (serves site
  readers), rate-limited like the content API, and restricted to
  **published** articles only. Drafts and archived entries are never
  returned, matching the public pages' visibility rules.
- **Token-gated `q` param on `GET /api/articles`** — the management surface;
  searches **every status** (drafts and archived included). This is what the
  MCP `search_articles` tool calls, so agents can find content to manage.

### Alternatives considered

| Option | Verdict |
|---|---|
| SQLite FTS5 (chosen) | Real full-text search (bm25 ranking, prefix matching, case-insensitive), zero deps, lives in the existing DB |
| `LIKE`-based SQL | Substring-only, no ranking — fallback only |
| Client-side search | Ships full content to every visitor, needs a public dump endpoint |
| External service (Algolia/Meilisearch) | Overkill for a small blog, new dependency + data egress |

### Security disposition

The public route returns only published articles with fields the public pages
already render — no new exposure. Query sanitization prevents FTS5 injection.
The management search stays behind the existing bearer-token gate.

---

## AB-002 — Port Phase A from emergent-agent-log: UI/a11y refresh, edit history, CI

**Date:** 2026-12-28
**Status:** Accepted
**AI-authored:** yes

### Context

The specialized Emergent Agent Log (EAL) on the homeserver had moved well
ahead of this generalized framework (GitHub `main` `1366e84` plus uncommitted
Dec 18–28 polish). Agreement was to port the generalizable UI/editorial work
(Phase A) now, defer relations/insights/graph (Phase B), and leave the
semantic-embedding and BYOK-chat layers (Phases C/D) out until needed.

### Decisions

- **Port presentation, not domain content.** EAL's design refresh
  (`EntryCard`, `HomeFeed`, `status-tone`, `reading-time`, typography/a11y
  tokens, design CSS) maps to `Article` and this repo's publication statuses
  (`draft`/`published`/`archived`), not EAL's case-study question states.
  EAL-only surfaces (Dispatches, Syntheses, AI research nav, Notes grouping,
  model/papers, chat launcher) are omitted; desktop `PrimaryNav` waits for
  Phase B destinations.
- **HomeFeed filters topic + free text, no status chips.** Only `published`
  articles are public, so a status filter would be meaningless; card pills
  still show each article's status.
- **Edit history is structured, not derived.** `edits?: { date, note }[]`
  lives on `Article`, stored as a JSON column with an `ensureEditsColumn()`
  ALTER guard and parsed defensively. Validation bounds mirror EAL (≤50
  entries, date ≤100, note ≤200); API/MCP/OpenAPI/export-import all carry it.
  `logged` and edit dates normalize with `formatLogDate` at render time only.
- **Reading measure and mono scale are shared tokens.** `PROSE_MEASURE` is
  `58ch` (≈70 chars/line at 16px Inter, unchanged on mobile);
  `MONO_LABEL/KICKER/PILL` pin 12px mono family/size/weight and legible
  tracking. Contrast moves to `--color-muted-dim`; focus is one `.focus-ring`
  utility outside Tailwind layers so it wins over `focus:outline-none`.
- **Article header meta split.** `PageHero` carries breadcrumb + status pill,
  `Logged dd mmm yyyy`, reading time and compact spacing; `ArticleBody`
  renders the `Edit` lines and moves the feedback link above Sources, with
  prose/agent notes/sources capped at `PROSE_MEASURE`.
- **CI is part of done.** Added `.github/workflows/ci.yml` (Node 24,
  read-only, concurrency-cancelled) plus `npm run typecheck`; repaired
  pre-existing test type errors and ported EAL's filesystem-aware
  `node_modules` copy in the scaffold integration test.

### Impact

- New: `src/lib/typography.ts`, `status-tone.ts`, `reading-time.ts`,
  `dates.ts`, `nav.ts`; `src/components/EntryCard.tsx`, `HomeFeed.tsx`,
  `PageBreadcrumb.tsx`; `.github/workflows/ci.yml`; unit tests for typography,
  dates, reading time, status tone, nav/filterTags, edits migration; edits
  tests in validation/db/API integration.
- Changed: `globals.css`, `Article` shape, `db.ts` schema + migration +
  reads/writes, `validation.ts`, `openapi.ts`, MCP `articleSchema`,
  `ArticleCard`/`ArticleBody`/`PageHero`/`SiteHeader`/`TagMenu`/`SiteFooter`/
  `Pagination`/`FeedbackForm`, homepage/tag/status/article pages.
- Verified: `npm run typecheck`, `npm run lint`, `npm test` (123 pass),
  `npm run test:integration` (all pass), `npm run build`.
- No new dependencies. Phase B/C/D and EAL meta-synthesis/dispatches untouched.

