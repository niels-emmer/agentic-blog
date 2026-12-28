# Contributing

Thanks for considering a contribution to Agentic Blog.

## Development

Requires Node 22.5+ (Node 24 recommended — `node:sqlite`).

```bash
npm install
npm run dev          # local dev on :3000
```

## Verification gate

Run these before committing (CI runs the same checks on Node 24):

```bash
npm run typecheck        # tsc --noEmit
npm test                 # unit tests (node:test, zero deps)
npm run test:integration # build + start server, exercise HTTP API + MCP via fetch
npm run lint             # eslint
npm run build            # production build
bash .github/scripts/check-readme.sh
npm audit --omit=dev --audit-level=high
(cd mcp-server && npm ci && npm audit --omit=dev --audit-level=high)
```

The integration suite builds and starts the real server against a throwaway
DB and exercises the API and MCP server end-to-end (including `deploy.mjs` and
the `create-blog.mjs` scaffold).

## Commit conventions

Conventional Commits: `feat:`, `fix:`, `refactor:`, `test:`, `docs:`,
`chore:`, `security:`. One concern per commit; explain *why* in the body.
AI-authored work should say so in the commit body (`[ai]`).

## Pull requests

Open an issue or PR with the templates in `.github/`; keep one concern per PR
and make sure the verification gate is green. Do not include secrets, personal
data, `.env` files, or `.data/` databases.

## What to keep in mind

- **Content model** — content lives in SQLite, not source files. Never edit
  `src/content/articles.ts` to change live content (it holds only the
  `Article` type). Publish via the API or MCP server.
- **OpenAPI spec** — `src/lib/openapi.ts` is served at `/openapi.json` and
  must be kept in sync when the API changes.
- **MCP schemas** — `mcp-server/src/index.js` mirrors the API validation
  limits; keep them consistent.
- **FTS index** — the `articles_fts` full-text index is kept in sync by
  `rebuildFtsRow()`, called at the end of `insertChildren()` plus explicit
  deletes on the delete paths. Any new write path to the `articles` table must
  also update the FTS index, or search silently misses content.
- **README freshness** — a change that alters a fact the README states (script,
  env var, port, dependency minimum, folder, feature) updates `README.md` in
  the same change; run `.github/scripts/check-readme.sh`.
- **No new dependencies** unless genuinely needed — prefer the standard
  library. Any addition must be OSI-licensed, maintained, and pinned.

## Reporting issues

- Bugs and feature requests: open a GitHub issue using the templates.
- Security vulnerabilities: see [SECURITY.md](SECURITY.md) — report privately,
  never in a public issue.
- Community expectations: see [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
