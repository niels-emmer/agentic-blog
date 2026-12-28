# AGENTS.md

A self-hostable **agentic blog framework**: a Next.js site whose content lives
in SQLite, published through a token-gated REST API and an MCP server — both
agent-discoverable. See [CLAUDE.md](CLAUDE.md) for full architecture.

## Commands

Requires Node 22.5+ (`node:sqlite`); Node 24 recommended (native TS stripping).

```bash
npm install
npm run dev          # local dev on :3000
npm run build        # production build — also the type-check gate
npm run lint         # eslint . (next/core-web-vitals + next/typescript)
npm run typecheck    # tsc --noEmit
npm test             # unit tests (node:test, zero deps)
npm run test:integration  # build + start server, exercise the HTTP API via fetch
```

Run `npm run typecheck` + `npm test` + `npm run test:integration` +
`npm run lint` + `npm run build` before committing (CI runs the same gate). Tests use `test/alias-loader.mjs` (resolves `@/` → `src/`
and `next/server` for plain Node); integration tests build and start the
server against a throwaway DB (`DB_PATH` env) and hit the API with `fetch`.

MCP server (local dev):

```bash
cd mcp-server && npm install
CONTENT_API_URL=http://localhost:3000 CONTENT_API_TOKEN=<token> MCP_TOKEN=<token> node src/index.js
# smoke test: node test-client.js http://127.0.0.1:3456/mcp <MCP_TOKEN>
```

## Content model — SQLite, not git

Content lives in a **SQLite database**, not source files. The site renders
dynamically from it, so publishing is immediate — **no git push, no rebuild**
for content changes. Publish/edit/delete via the content API or the MCP server
(preferred for agents); never edit source files to change live content.

- **Agent discoverability** — the framework is built to be found by agents:
  OpenAPI spec at `/openapi.json` (source `src/lib/openapi.ts` — **keep in
  sync when the API changes**), `API.md`, and MCP `tools/list` (no manual tool
  registration).
- **API** → `API.md`. All routes require `Authorization: Bearer
  $CONTENT_API_TOKEN`; the API returns 503 when the token is unset and never
  falls open.
- **MCP server** (`mcp-server/`) → thin HTTP client over the content API:
  `publish_article`, `update_article`, `delete_article`, `list_articles`,
  `get_article`, `search_articles`, `get_site_config`, `update_site_config`,
  `export_content`, `import_content`, `list_feedback`,
  `update_feedback_status`, `add_hero_image`, `list_hero_images`,
  `delete_hero_image`, `get_knowledge_graph`, `get_insights`. See
  `mcp-server/README.md`.
- **Article shape** → `src/content/articles.ts` (types only). `status` is
  `draft` | `published` | `archived`; only `published` articles render on the
  public site (homepage, article pages, tag pages, status pages, RSS feed) —
  the API is the management surface and returns every status. Optional
  `edits` (`{ date, note }[]`, oldest first) renders as `Edit` lines in the
  article header; `logged` and edit dates normalize to `dd mmm yyyy`.
  `relations` (`{ type, targetSlug, note? }[]`, authored/outgoing only)
  links articles; dangling targets are rejected (400) and import resolves
  forward references in a second pass.
- **Discovery** → `/threads` indexes every relation; `/insights` and
  `/graph` render published-article heatmaps/timelines and the article+tag
  graph. Token-gated endpoints: `GET /api/insights`, `GET /api/graph`.
  Nav destinations live in `src/lib/nav.ts` (`EXPLORE_LINKS`) and drive both
  `PrimaryNav` and the drawer.
- **Presentation helpers** → `src/lib/typography.ts` (shared mono tokens +
  `PROSE_MEASURE` 58ch), `src/lib/status-tone.ts`, `src/lib/reading-time.ts`,
  `src/lib/dates.ts`, `src/lib/nav.ts`. `HomeFeed` filters the current page's
  entries client-side by topic/free text.
- **Status index pages** → `/status/[status]` (draft | published | archived)
  lists articles by status, reachable from the menu drawer's "Show only"
  section. Only `published` renders publicly, so draft/archived pages are
  empty; the API is the management surface for those statuses.
- **Site config** → single `site_config` row drives chrome (title, hero,
  footer, robots toggle, homepage cap, feed toggle) + runtime theme (colors,
  fonts, `heroImageUrl`). Update via `PATCH /api/site-config` or
  `update_site_config`. `robotsIndex` defaults false (private posture);
  `feedEnabled` defaults off (`/feed.xml` 404s).
- **Hero background rotation** → every page renders a hero background picked
  at request time from two sources, in order: **DB-stored images** (managed
  via the token-gated `POST/GET/DELETE /api/hero-images` or the MCP tools
  `add_hero_image` / `list_hero_images` / `delete_hero_image`; stored in
  SQLite so they survive container rebuilds, served publicly at
  `/hero-images/{id}`) and **`public/hero-bg-*` files** (dropping a new file
  into `public/` makes it a candidate — no code change). Falls back to
  `theme.heroImageUrl` when neither source has candidates (empty by default →
  gradient overlays only). Uploads are magic-byte validated, resized to
  ≤1920px, re-encoded to webp, and stripped of metadata; URL sources are
  SSRF-guarded. See `src/lib/hero-image.ts` and `src/lib/image-upload.ts`.
- **Export/import** → `GET /api/export` / `POST /api/import` (merge-by-slug
  upsert, transactional, never deletes unless `deleteMissing: true`).
- **Feedback** → public `/feedback` page + `POST /api/feedback` (the only
  unauthenticated write; honeypot + strict 5/10min/IP rate limit, 415 on
  non-JSON, 64 KB body cap). `GET /api/feedback` and
  `PATCH /api/feedback/{id}` are token-gated; feedback is stored in SQLite
  and never rendered on the site. Read it via the MCP tools
  `list_feedback` / `update_feedback_status`.
- **Fresh DB starts empty**; `SEED_SAMPLE=1` seeds one generic sample entry.
  Site identity seeds from `SITE_TITLE` / `SITE_URL` / `SITE_DESCRIPTION` env
  vars on first boot (`seedSiteConfigIfEmpty` in `src/lib/db.ts`).
- **Local DB** → `.data/agentic-blog.db` (gitignored); `DB_PATH` env
  overrides. Docker runs it on the `/data` volume.

## Scaffolding a new site

`node create-blog.mjs <target-dir> [--name ...] [--url ...] [--description ...] [--sample]`
copies the framework minus content/history/secrets into a new dir, writes a
fresh `.env.local` with a generated token, and prints next steps. Wrapped as
`.opencode/skills/create-blog/SKILL.md`. The scaffolded site is a full
framework copy (config, theme, RSS, export/import, tests all work).

## Deploying a site (agent-operable)

`node deploy.mjs [target-dir] [--name ...] [--url ...] [--description ...] [--port 3000] [--mcp-port 3456] [--skip-install] [--sample] [--foreground]`
scaffolds (or reuses) a site, installs deps, builds, starts the site + MCP
server, and prints a machine-parseable connection card (site URL, API token,
MCP endpoint + token, server PIDs, log paths). All arguments are optional:
identity resolves from `SITE_TITLE`/`SITE_URL`/`SITE_DESCRIPTION` env vars
(or generic defaults), and the target dir defaults to `./agentic-blog-site`.
By default deploy **exits after printing the card** — the servers keep
running in the background (stop with the printed `kill` command); pass
`--foreground` to keep them attached (Ctrl+C stops both). This is the
one-command path for an agent that receives the repo URL and must stand up a
connected blog.