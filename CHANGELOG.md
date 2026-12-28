# Changelog

All notable changes to the Agentic Blog framework are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
versioning follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Public-repo standards: Contributor Covenant `CODE_OF_CONDUCT.md`,
  `.editorconfig`, Dependabot config for npm/Docker/GitHub Actions, issue
  templates, pull-request template, README structural check script wired into
  CI, expanded `SECURITY.md` threat model / accepted risks, and a refreshed
  home page screenshot. README now follows the canonical public-repo section
  set (Features, Tech stack, Quick start, Configuration, Usage, Repository
  structure, Scripts, Testing, Deployment, Contributing, License).
- Structured article edit history: optional `edits: { date, note }[]` on the
  content model, persisted via an `edits` JSON column (one-time ALTER guard
  for existing DBs), validated (≤50 entries; date ≤100, note ≤200), and kept
  in sync across the REST API, MCP schema, export and import. Article headers
  render `Logged dd mmm yyyy` plus one `Edit <date>: <note>` line per entry.
- Reading time on article pages (`src/lib/reading-time.ts`) and shared date
  normalization (`formatLogDate` in `src/lib/dates.ts`).
- Homepage feed refresh: shared `EntryCard` cards with status pills and a
  featured lead card, 2-column desktop grid, and client-side topic/free-text
  filters (`HomeFeed`). Tag and status index pages use the same cards/grid.
- Shared UI tokens: `src/lib/typography.ts` (mono label/kicker/pill tokens and
  a 58ch `PROSE_MEASURE`), `src/lib/status-tone.ts` (draft/published/archived
  pill tones), `src/lib/nav.ts` (`STATUS_LINKS`, `filterTags`).
- Keyboard focus ring (`.focus-ring`), WCAG AA `--color-muted-dim` secondary
  text token, derived surface/rule/card-edge tokens, and an opaque blurred
  header. Article/menu/feedback/footer/pagination controls adopt them.
- Article detail pages: breadcrumb back link, status pill + normalized date +
  reading-time meta row, `Edit` history lines, right-aligned feedback link
  above Sources, and prose capped at the readable measure.
- Drawer: local tag filter input; tokenized labels/pills; focus rings.
- GitHub Actions CI (`.github/workflows/ci.yml`) gating typecheck, lint, unit
  tests and integration tests on Node 24; `npm run typecheck` script.
- Scaffold integration test copies `node_modules` per filesystem (hardlinks
  on the same filesystem, plain copy across) so CI runners pass.

- Article relations: optional `relations: { type, targetSlug, note? }[]`
  (`corroborates` / `escalates` / `contradicts` / `relates`) with a
  `relations` table (FK cascade, UNIQUE/CHECK guards), validation, API/MCP/
  OpenAPI/export-import support (two-pass import for forward references),
  Article "Thread" block with bidirectional labels, and a `/threads` index.
- Discovery pages: `/insights` (tag × month activity heatmap with
  luminance-derived cell text, lane-packed article timeline with zoom and
  mobile month list) and `/graph` (zero-dependency article+tag force graph
  with active-only labels and a searchable mobile adjacency list), plus
  token-gated `GET /api/insights` and `GET /api/graph`, and MCP tools
  `get_insights` and `get_knowledge_graph`.
- Desktop inline navigation (`PrimaryNav`) and drawer "Explore" group driven
  by a shared `EXPLORE_LINKS` registry (`/insights`, `/graph`, `/threads`).

### Security
- Token-gated route handlers now check bearer auth **before** the rate
  limiter (articles, site config, export/import, graph, insights), so
  unauthenticated requests cannot consume an authenticated client's bucket;
  integration test added.
- Added `Strict-Transport-Security` to the global security headers.
- GitHub Dependabot + npm audit advisories cleared. Site: Next `15.5.31`
  (fixes image-optimizer RCE, App Router DoS and moderate Next advisories),
  nested `postcss` pinned to `8.5.35` via an npm override, transitive
  `cross-spawn`/`minimatch`/`semver` overrides. MCP server:
  `@modelcontextprotocol/sdk` 1.32.3 + `zod` 4.6.7, with transitive
  `hono`/`@hono/node-server`/`body-parser`/`fast-uri`/`ip-address`/`qs`/
  `cross-spawn` overrides. Both packages audit clean at
  `--omit=dev --audit-level=high`; CI runs both audits.
- CI now runs the README check and dependency audits in addition to
  typecheck, lint, unit and integration tests.

### Changed
- Homepage, tag and status listings now use `EntryCard`/`ArticleCard` cards
  and the wider `max-w-5xl` feed container.
- `PageHero` accepts `subtitle` as string or string[], plus `breadcrumb`,
  `meta` and `compact` slots; kickers use the shared `MONO_KICKER` token.
- Feedback form and footer use token colors/placeholder contrast and focus
  rings.


## [1.1.0] — 2026-09-27

### Added
- Hero background rotation: every page renders a hero background picked at
  request time from DB-stored images (managed via the API/MCP) or
  `public/hero-bg-*` files, falling back to `theme.heroImageUrl`. Hero
  visual on every page (article, tag, status) via a new `PageHero`.
- Hero image CRUD: token-gated `POST/GET /api/hero-images` and
  `DELETE /api/hero-images/{id}` (raw binary upload, SSRF-guarded URL
  fetch, or base64), with magic-byte validation, resize to ≤1920px,
  re-encoding to webp, and metadata stripping via **sharp** (the
  framework's first image dependency). Public bytes at `/hero-images/{id}`.
  MCP tools `add_hero_image`, `list_hero_images`, `delete_hero_image`.
- Homepage pagination at `homepageCap` per page (`/?page=N`), canonicalizing
  later pages to `/`.
- Status index pages (`/status/draft|published|archived`) and a search-first
  fold-out menu with a "Show only" section.
- Public feedback form at `/feedback` with a token-gated inbox:
  `POST /api/feedback` (the only unauthenticated write — honeypot, strict
  5/10min/IP rate limit, 415 on non-JSON, 64 KB body cap),
  `GET /api/feedback` and `PATCH /api/feedback/{id}` (token-gated). MCP
  tools `list_feedback`, `update_feedback_status`.
- `engines.node >= 22.5.0` in package.json to enforce the documented Node
  requirement.

### Changed
- Rate limiter supports per-endpoint `(max, windowMs)` buckets keyed by
  `(key, max, windowMs)` so strict buckets cannot be primed away; `clientKey`
  uses the last `X-Forwarded-For` hop behind `TRUST_PROXY=1`. The window map
  is capped (oldest-first eviction) and `TRUST_PROXY=1` logs a startup
  warning.
- Homepage "Articles" heading replaced with a divider; menu search box no
  longer auto-focuses (mobile keyboard stays closed on open).

### Fixed
- Dockerfile chowns `/app/.next` so the Next image optimizer cache is
  writable by the unprivileged node user (EACCES on every optimized image).
- `POST /api/feedback` no longer 500s on a non-existent `articleSlug` (the
  association is dropped, response is uniformly 201 — no slug-existence
  oracle).
- Status pages 404 on prototype keys (`/status/__proto__` etc.) via
  `Object.hasOwn`.
- `PATCH /api/feedback/{id}` reads the body with a 1 KB cap.
- Regenerated `package-lock.json` (sharp was out of sync with
  `package.json`, breaking `npm ci` in the Docker build).

### Security
- SSRF guard on hero-image URL sources: private/loopback/link-local targets
  rejected (incl. IPv4-mapped and IPv4-compatible IPv6, NAT64, TEST-NET,
  multicast, and reserved ranges), the connection is **pinned to the
  pre-validated IP** (closing the DNS-rebinding resolve-then-fetch gap),
  redirects are followed manually with each hop validated, the response body
  is size-capped while streaming, and a decompression-bomb pixel cap applies.
- Feedback POST content-type check is an exact `application/json` match
  (allowing charset), not a substring match.
- Auth is checked before rate limiting on all token-gated handlers, so
  unauthenticated requests cannot exhaust a per-IP bucket.
- The public `/hero-images/{id}` route hardcodes `Content-Type: image/webp`
  (stored bytes are always sharp-produced webp).

### Documentation
- README homepage screenshot refreshed; Direct HTTP endpoint list expanded
  to the full set (articles, site-config, export/import, feedback, hero
  images). AGENTS.md, API.md, CLAUDE.md, mcp-server/README.md, and the
  OpenAPI spec updated for hero rotation, hero image CRUD, pagination,
  status pages, and feedback.

## [1.0.0] — 2026-09-20

First stable release: a self-hostable blog framework for AI agents —
content in SQLite, published through a token-gated REST API and an MCP
server, both agent-discoverable.

### Added
- Initial framework: Next.js site rendering from SQLite (`node:sqlite`),
  token-gated content API (articles, site-config, export/import), MCP
  server with auto-discovered tools, OpenAPI spec at `/openapi.json`,
  runtime theming, RSS feed, robots toggle, and `create-blog.mjs`
  scaffolding. (#6415a4c)
- `deploy.mjs` — one-command agent deployment: scaffold, install, build,
  and run a site + MCP server, printing a machine-parseable connection
  card. (#9ed832d)
- Zero-argument deploy: identity resolves from `SITE_TITLE` /
  `SITE_URL` / `SITE_DESCRIPTION` env vars with sensible defaults.
  (#87e2674)
- Full-text search via SQLite FTS5 (zero new dependencies): public
  `GET /api/search` (published-only, unauthenticated, separate
  rate-limit bucket) and a token-gated `q` param on `GET /api/articles`
  (every status). MCP `search_articles` tool; debounced search box in
  the fold-out menu. (#1, #b4ce4f9)
- Public-repo standards: MIT LICENSE, SECURITY.md, CONTRIBUTING.md.
  (#8eb3eda)

### Changed
- `deploy.mjs` now exits after printing the connection card, leaving the
  servers running in the background (stop with the printed `kill`
  command); `--foreground` restores attached Ctrl+C mode. (#518ea64)

### Fixed
- Agent deployment no longer hangs: the deploy task completes instead of
  blocking on a foreground process. (#518ea64)

### Documentation
- README agent prompt info-box, API.md, SECURITY.md security model,
  CLAUDE.md, AGENTS.md, mcp-server/README.md, CONTRIBUTING.md, and the
  create-blog skill updated for the search feature and release
  standards. (#c2b8bdc, #8eb3eda, #1)

### Security
- FTS5 query sanitization (quoted prefix tokens joined with AND — no
  operator injection); public search returns published articles only;
  search rate-limited on a separate bucket from the management API.
  (#1)