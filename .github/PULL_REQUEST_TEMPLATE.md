## What

<!-- A short description of the change. -->

## Why

<!-- The problem it solves. Link issues with "Closes #123". -->

## How

<!-- Notable implementation details or trade-offs. -->

## Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm test` passes
- [ ] `npm run test:integration` passes
- [ ] `npm run lint` passes
- [ ] `npm run build` passes
- [ ] `bash .github/scripts/check-readme.sh` passes
- [ ] `src/lib/openapi.ts` and `mcp-server/src/index.js` schemas updated if the API changed
- [ ] No secrets, personal data, or generated files included (no `.env`, no `.data/`)
- [ ] Docs updated if behaviour or configuration changed (`README.md`, `API.md`, `mcp-server/README.md`)
- [ ] `.env.example` updated if new environment variables were added
