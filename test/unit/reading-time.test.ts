import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readingTimeMinutes } from '@/lib/reading-time';

test('readingTimeMinutes rounds to the nearest minute at ~200 wpm', () => {
  const words = (n: number) => Array.from({ length: n }, () => 'word').join(' ');
  assert.equal(readingTimeMinutes([{ paragraphs: [words(200)] }]), 1);
  assert.equal(readingTimeMinutes([{ paragraphs: [words(401)] }]), 2);
  assert.equal(
    readingTimeMinutes([
      { paragraphs: [words(100), words(100)] },
      { paragraphs: [words(200)] },
    ]),
    2,
  );
});

test('readingTimeMinutes is at least one minute and ignores blank text', () => {
  assert.equal(readingTimeMinutes([]), 1);
  assert.equal(readingTimeMinutes([{ paragraphs: [''] }]), 1);
});
