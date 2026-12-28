import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

// Simulate a database created before the `edits` column existed, then open it
// through the repository to verify the one-time ALTER migration runs and old
// rows still load.
const tempDir = mkdtempSync(path.join(tmpdir(), 'agentic-blog-edits-migration-'));
process.env.DB_PATH = path.join(tempDir, 'legacy.db');
delete process.env.SEED_SAMPLE;

const raw = new DatabaseSync(process.env.DB_PATH);
raw.exec(`
  CREATE TABLE articles (
    slug        TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    dek         TEXT NOT NULL,
    logged      TEXT NOT NULL,
    event_date  TEXT,
    status      TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
    agent_notes TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
  );
  INSERT INTO articles (slug, title, dek, logged, status)
  VALUES ('legacy-entry', 'Legacy entry', 'An old row', '2026-01-01', 'published');
`);
raw.close();

const db = await import('@/lib/db');

after(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

test('legacy databases gain the edits column without losing rows', () => {
  const legacy = db.getArticle('legacy-entry');
  assert.ok(legacy, 'legacy row must still load');
  assert.equal(legacy.title, 'Legacy entry');
  assert.equal(legacy.edits, undefined);

  const updated = {
    ...legacy,
    edits: [{ date: '2026-02-01', note: 'Fixed a typo' }],
  };
  assert.equal(db.updateArticle('legacy-entry', updated), true);
  assert.deepEqual(db.getArticle('legacy-entry')?.edits, [
    { date: '2026-02-01', note: 'Fixed a typo' },
  ]);
});
