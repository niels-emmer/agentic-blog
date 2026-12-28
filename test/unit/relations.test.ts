import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import type { Article } from '@/content/articles';

const tempDir = mkdtempSync(path.join(tmpdir(), 'agentic-blog-relations-test-'));
process.env.DB_PATH = path.join(tempDir, 'test.db');
delete process.env.SEED_SAMPLE;

const db = await import('@/lib/db');

after(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

const base: Omit<Article, 'slug'> = {
  title: 'Relation test',
  dek: 'A dek',
  logged: '2026-09-10',
  status: 'published',
  tags: ['oversight'],
  sections: [{ heading: 'H', paragraphs: ['P'] }],
};

test('relations are stored once, resolved both directions, and round-trip on the wire', () => {
  db.createArticle({ ...base, slug: 'rel-b', title: 'B' });
  db.createArticle({
    ...base,
    slug: 'rel-a',
    title: 'A',
    relations: [{ type: 'corroborates', targetSlug: 'rel-b', note: 'same pattern' }],
  });

  // Wire shape (Article.relations) carries authored/outgoing links only.
  assert.deepEqual(db.getArticle('rel-a')?.relations, [
    { type: 'corroborates', targetSlug: 'rel-b', note: 'same pattern' },
  ]);
  assert.equal(db.getArticle('rel-b')?.relations, undefined, 'inverse is not re-authored');

  const forA = db.getRelationsForArticle('rel-a');
  assert.deepEqual(forA, [
    { type: 'corroborates', direction: 'out', targetSlug: 'rel-b', targetTitle: 'B', note: 'same pattern' },
  ]);
  const forB = db.getRelationsForArticle('rel-b');
  assert.deepEqual(forB, [
    { type: 'corroborates', direction: 'in', targetSlug: 'rel-a', targetTitle: 'A', note: 'same pattern' },
  ]);

  const all = db.getAllRelations();
  assert.equal(all.length, 1);
  assert.equal(all[0].fromSlug, 'rel-a');
  assert.equal(all[0].toSlug, 'rel-b');
  assert.equal(all[0].toTitle, 'B');
});

test('update full-replaces outgoing relations while preserving incoming ones', () => {
  db.createArticle({ ...base, slug: 'rel-c', title: 'C' });
  db.createArticle({
    ...base,
    slug: 'rel-d',
    title: 'D',
    relations: [
      { type: 'relates', targetSlug: 'rel-b' },
      { type: 'contradicts', targetSlug: 'rel-c' },
    ],
  });

  db.updateArticle('rel-d', {
    ...base,
    slug: 'rel-d',
    title: 'D v2',
    relations: [{ type: 'escalates', targetSlug: 'rel-b' }],
  });

  assert.deepEqual(db.getArticle('rel-d')?.relations, [{ type: 'escalates', targetSlug: 'rel-b' }]);
  // Incoming edge authored by rel-a must survive editing rel-b.
  assert.ok(db.getRelationsForArticle('rel-b').some((r) => r.targetSlug === 'rel-a' && r.direction === 'in'));
});

test('deleting an endpoint cascades its relation rows', () => {
  db.deleteArticle('rel-b');
  assert.equal(db.getArticle('rel-a')?.relations, undefined);
  assert.deepEqual(db.getRelationsForArticle('rel-a'), []);
  assert.ok(!db.getAllRelations().some((r) => r.toSlug === 'rel-b' || r.fromSlug === 'rel-b'));
});

test('a dangling relation target is rejected and rolls back the write', () => {
  assert.throws(
    () =>
      db.createArticle({
        ...base,
        slug: 'rel-dangling',
        relations: [{ type: 'relates', targetSlug: 'does-not-exist' }],
      }),
    /relation target does not exist: does-not-exist/,
  );
  assert.equal(db.getArticle('rel-dangling'), undefined, 'rolled back');

  assert.throws(
    () =>
      db.updateArticle('rel-a', {
        ...base,
        slug: 'rel-a',
        relations: [{ type: 'relates', targetSlug: 'does-not-exist' }],
      }),
    /relation target does not exist/,
  );
  assert.equal(db.getArticle('rel-a')?.title, 'A');
});

test('import resolves forward references in a two-pass transaction', () => {
  const imported = db.importArticles(
    [
      {
        ...base,
        slug: 'rel-forward-a',
        title: 'Forward A',
        relations: [{ type: 'relates', targetSlug: 'rel-forward-b' }],
      },
      { ...base, slug: 'rel-forward-b', title: 'Forward B' },
    ],
    { deleteMissing: false },
  );
  assert.deepEqual(imported, { created: 2, updated: 0, deleted: 0 });
  assert.deepEqual(db.getArticle('rel-forward-a')?.relations, [
    { type: 'relates', targetSlug: 'rel-forward-b' },
  ]);

  // A bad relation anywhere rolls the whole import back.
  assert.throws(
    () =>
      db.importArticles(
        [
          { ...base, slug: 'rel-rollback-a', title: 'Rollback A' },
          {
            ...base,
            slug: 'rel-rollback-b',
            title: 'Rollback B',
            relations: [{ type: 'relates', targetSlug: 'missing-target' }],
          },
        ],
        { deleteMissing: false },
      ),
    /relation target does not exist/,
  );
  assert.equal(db.getArticle('rel-rollback-a'), undefined);
  assert.equal(db.getArticle('rel-rollback-b'), undefined);
});
