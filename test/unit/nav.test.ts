import { test } from 'node:test';
import assert from 'node:assert/strict';

import { EXPLORE_LINKS, STATUS_LINKS, filterTags } from '@/lib/nav';

test('STATUS_LINKS points at the published status route', () => {
  assert.deepEqual(
    STATUS_LINKS.map((link) => link.href),
    ['/status/published'],
  );
});

test('filterTags matches a case-insensitive substring and ignores surrounding whitespace', () => {
  const tags = [
    { slug: 'oversight', label: 'Oversight' },
    { slug: 'reward-hacking', label: 'Reward Hacking' },
    { slug: 'multi-agent', label: 'Multi-agent coordination' },
  ];
  assert.deepEqual(filterTags(tags, 'hack').map((t) => t.slug), ['reward-hacking']);
  assert.deepEqual(filterTags(tags, 'REWARD').map((t) => t.slug), ['reward-hacking']);
  assert.deepEqual(filterTags(tags, '  agent  ').map((t) => t.slug), ['multi-agent']);
});

test('filterTags returns the full list for a blank query and an empty list for no match', () => {
  const tags = [{ slug: 'a', label: 'Alpha' }, { slug: 'b', label: 'Beta' }];
  assert.deepEqual(filterTags(tags, ''), tags);
  assert.deepEqual(filterTags(tags, '   '), tags);
  assert.deepEqual(filterTags(tags, 'zeta'), []);
});

test('EXPLORE_LINKS lists the discovery destinations', () => {
  assert.deepEqual(
    EXPLORE_LINKS.map((link) => link.href),
    ['/insights', '/graph', '/threads'],
  );
  assert.deepEqual(
    EXPLORE_LINKS.map((link) => link.label),
    ['Insights', 'Graph', 'Threads'],
  );
});
