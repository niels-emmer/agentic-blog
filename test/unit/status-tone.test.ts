import { test } from 'node:test';
import assert from 'node:assert/strict';

import { STATUS_TONES, statusTone } from '@/lib/status-tone';

test('every publication status has a label, dot and pill tone', () => {
  for (const key of ['draft', 'published', 'archived']) {
    const tone = statusTone(key as keyof typeof STATUS_TONES);
    assert.ok(tone.label.length > 0);
    assert.match(tone.dot, /^bg-/);
    assert.match(tone.pill, /border-/);
  }
});

test('status tones are distinguishable across statuses', () => {
  const dots = Object.values(STATUS_TONES).map((tone) => tone.dot);
  assert.equal(new Set(dots).size, dots.length);
});
