# Security Policy

`agentic-blog` is a self-hosted, single-owner blog framework. The public site is
meant to be world-readable; the content API and MCP server are private operator
surfaces. This document describes the threat model, the controls in place, and
the risks that are knowingly accepted.

## Reporting a vulnerability

Please report security vulnerabilities **privately** — do not open a public
issue. Use one of:

- [GitHub private vulnerability reporting](https://github.com/niels-emmer/agentic-blog/security/advisories/new)
- Email **github@nielsemmer.com** with the subject `[agentic-blog security]`.

Please include the affected version/commit, a description of the issue, and a
minimal reproduction if possible. You will receive an acknowledgement within a
few days; fixes are released on `main` and tagged when applicable.

## Threat model

| Asset | Exposure | Protection |
|---|---|---|
| Public pages (`/`, `/articles/*`, `/tags/*`, `/status/*`, `/threads`, `/insights`, `/graph`, `/feedback`) | Internet | Read-only; only `published` articles render; React-escaped text; rate-limited public search; CSP and security headers |
| Public search (`GET /api/search`) | Internet | Read-only, published articles only, sanitized FTS5 query, separate per-IP rate-limit bucket |
| Feedback form (`POST /api/feedback`) | Internet | The only unauthenticated write: honeypot, strict 5/10min/IP limit, exact JSON content-type gate, 64 KB streaming body cap, stored in SQLite and never rendered |
| Hero images (`GET /hero-images/{id}`) | Internet | Read-only; bytes are always sharp-produced webp; hardcoded `Content-Type: image/webp` |
| Content API (articles, site config, export/import, feedback inbox, hero-image management, graph, insights) | Internet/proxy | `Authorization: Bearer $CONTENT_API_TOKEN`; constant-time comparison; **503 when the token is unset**; auth checked before rate limiting; per-IP rate limit; streaming body caps |
| MCP server (`/mcp`) | LAN/loopback | `MCP_TOKEN` bearer gate (mandatory on non-loopback binds — fails closed); `Host`/`Origin` allow-list (`MCP_ALLOWED_HOSTS`); per-client rate limit; 1 MB body cap; request timeout |
| SQLite database / uploaded images | Container data volume | Gitignored, never served except the public image route; database file mode `0600`; parameterized queries only |
| `CONTENT_API_TOKEN`, `MCP_TOKEN`, `.env` | Host environment | `.env`/`.env*.local` gitignored; `.env.example` has placeholders only; tokens never logged or returned by the API |

The app assumes it runs behind a TLS-terminating reverse proxy (nginx, Caddy,
Cloudflare, etc.). It does not implement TLS itself; `Strict-Transport-Security`
is emitted but browsers ignore it over plain HTTP.

## Authentication & authorization

- **Bearer tokens** — content API and MCP tokens are compared in constant time
  over SHA-256 digests. The content API disables itself (503) when
  `CONTENT_API_TOKEN` is unset and never falls open.
- **Fail-closed MCP** — the MCP server refuses to start on a non-loopback bind
  without `MCP_TOKEN`, and validates incoming `Host` and `Origin` headers
  against `MCP_ALLOWED_HOSTS` (DNS-rebinding protection).
- **Single-owner model** — there are no user accounts or roles; one operator
  token grants management access. Token rotation is manual.
- **Rate limiting** — in-memory fixed-window limiter keyed by
  `(client, max, windowMs)` so strict buckets cannot be primed by laxer ones.
  `X-Forwarded-For` is trusted only when `TRUST_PROXY=1`, and then only the
  **last** hop (the proxy-appended address). Unauthenticated requests do not
  consume a token-gated handler's bucket.

## Input handling

- **Validation** — every write validates the `Article` shape: size caps, slug
  regex, http(s)-only source URLs, bounded tags/sections/sources/edits/relations,
  unique relation targets, no self-links, unknown-field rejection on config and
  feedback. MCP tool schemas mirror the API limits.
- **SQL** — all database access uses parameterized prepared statements. FTS5
  search input is tokenized, quoted, and prefix-starred so operators cannot be
  injected.
- **Hero images** — magic-byte validation (the `Content-Type` header is never
  trusted), resize to ≤1920px, re-encode to webp, metadata stripping via sharp,
  25 MP decompression-bomb cap. URL sources are SSRF-guarded: http(s) only,
  private/loopback/link-local/CGNAT/reserved ranges rejected (including
  IPv4-mapped/compatible IPv6, NAT64), connection pinned to the pre-validated
  IP, redirects followed manually with every hop re-validated, 10 MB streaming
  cap and timeout.
- **Bodies** — JSON and binary bodies are capped while streaming, not by
  trusting `Content-Length`.
- **Rendering** — content is rendered as React text; there is no
  `dangerouslySetInnerHTML` or user-controlled HTML. Theme font selection is an
  allow-list and theme colors are validated hex strings.

## HTTP hardening

- Security headers on every route: `Content-Security-Policy`,
  `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, `Permissions-Policy`, and
  `Strict-Transport-Security`.
- Same-origin by default (no permissive CORS headers). State-changing routes
  use bearer tokens, not cookies, so there is no ambient-credential CSRF path;
  the feedback form is write-only and rate-limited.
- Rates and limits apply to every public route: search (separate bucket),
  feedback submission (strict bucket), API/MCP (per client/IP).
- Dependency hygiene: no new dependencies unless needed; `npm audit
  --omit=dev --audit-level=high` runs in CI for the site and MCP server; CI
  gates typecheck, lint, unit and integration tests; Dependabot is configured
  for npm, Docker and GitHub Actions.

## Privacy

- `robotsIndex` defaults to false (noindex/nofollow); the RSS feed defaults
  off; public search, graph and insights expose only published articles.
- Feedback submissions are stored in SQLite and never rendered on the site;
  the rate limiter is in-memory only and no IP address is stored with feedback.
- Server logs never include tokens, keys, or request bodies.

## Deployment responsibilities

- Terminate TLS at a reverse proxy and set `TRUST_PROXY=1` only when the app is
  reachable exclusively through that proxy.
- Set strong, high-entropy `CONTENT_API_TOKEN` and `MCP_TOKEN` values; pass
  them via a host `.env` (not committed) and restrict `.env` permissions.
- Configure `MCP_ALLOWED_HOSTS` whenever the MCP server is bound beyond
  loopback; prefer loopback/LAN bindings over public exposure.
- Back up the SQLite volume (`/data`); the container runs as the unprivileged
  `node` user.

## Known accepted risks

- **CSP allows `'unsafe-inline'`** for scripts/styles because Next.js injects
  inline bootstrap/hydration scripts and Tailwind runtime styles. Page markup is
  React-escaped and no untrusted HTML is rendered; the trade-off is accepted for
  a self-hosted framework.
- **Remote images and runtime fonts** — the theme may point at an operator-
  configured remote `heroImageUrl` (`img-src https:`) and allow-listed Google
  Fonts. This is operator-controlled via the token-gated API; no SSRF occurs
  because the browser fetches the image, not the server.
- **In-memory rate limiter** — per-process and reset on restart, sufficient for
  the reference single-container deployment. Multi-instance deployments should
  rate-limit at the reverse proxy instead.
- **Single shared operator token, no MFA** — deliberate for a single-owner
  self-hosted tool; rotate tokens manually if exposed.
- **Feedback has no CAPTCHA** — the honeypot plus strict 5/10min/IP limit is the
  spam bar; determined abuse is an accepted tail risk.
- **Hard deletes are intentional** — `DELETE /api/articles/{slug}` permanently
  removes an article (`ON DELETE CASCADE` removes its relations/children).
  Operators should take backups (`GET /api/export`) and confirm before deleting.
- **HSTS over HTTP** — the header is ignored by browsers on plain-HTTP
  deployments; TLS is the operator's responsibility via a reverse proxy.

## Supported versions

The project is at 1.x. Only the latest commit on `main` is supported; security
fixes land there and are tagged as releases. Backports are considered only on
request.
