import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  KICKER_TONE,
  MONO_KICKER,
  MONO_LABEL,
  MONO_PILL,
  PROSE_MEASURE,
} from '@/lib/typography';

/** Parse the `em` value out of a Tailwind arbitrary tracking class. */
function trackingEm(classes: string): number {
  const match = /tracking-\[([\d.]+)em\]/.exec(classes);
  return match ? Number(match[1]) : Number.NaN;
}

/** Parse the character count out of a `ch`-based max-width class. */
function measureCh(classes: string): number {
  const match = /^max-w-\[(\d+)ch\]$/.exec(classes);
  return match ? Number(match[1]) : Number.NaN;
}

test('PROSE_MEASURE caps prose on a ch measure in the audited band', () => {
  const ch = measureCh(PROSE_MEASURE);
  assert.ok(!Number.isNaN(ch), `expected a ch-based measure, got "${PROSE_MEASURE}"`);
  assert.ok(ch >= 50 && ch <= 60, `expected a 50-60ch cap, got ${ch}ch`);
});

test('mono labels share one size, weight and legible tracking', () => {
  for (const [name, classes] of Object.entries({ MONO_LABEL, MONO_KICKER, MONO_PILL })) {
    assert.match(classes, /(^|\s)font-mono(\s|$)/, `${name} must use the mono family`);
    assert.match(classes, /(^|\s)text-xs(\s|$)/, `${name} must pin the 12px size`);
    assert.match(classes, /(^|\s)font-medium(\s|$)/, `${name} must pin the label weight`);
    assert.doesNotMatch(classes, /text-\[0\.\d+rem\]/, `${name} must not use a bespoke size`);
  }
  assert.match(MONO_KICKER, /(^|\s)uppercase(\s|$)/, 'MONO_KICKER must be uppercase');
  assert.match(MONO_PILL, /(^|\s)rounded-full(\s|$)/, 'MONO_PILL must keep the pill shape');
});

test('kicker tracking is reduced to a value legible at 12px', () => {
  const em = trackingEm(MONO_KICKER);
  assert.ok(!Number.isNaN(em), `expected an em tracking value, got "${MONO_KICKER}"`);
  assert.ok(em >= 0.06 && em <= 0.15, `expected 0.06-0.15em tracking, got ${em}em`);
  assert.ok(em < 0.3, 'the audited 0.3em tracking must not return');
});

test('kicker tones resolve to theme colour tokens, not hex values', () => {
  for (const [tone, classes] of Object.entries(KICKER_TONE)) {
    assert.match(classes, /^text-(signal|muted)$/, `${tone} must be a theme colour token`);
  }
});

test('the audited surfaces consume the shared tokens instead of ad-hoc strings', () => {
  const surfaces = [
    'src/components/PageHero.tsx',
    'src/components/ArticleBody.tsx',
    'src/components/TagMenu.tsx',
  ];
  for (const relative of surfaces) {
    const source = readFileSync(path.join(process.cwd(), relative), 'utf8');
    assert.ok(
      source.includes("from '@/lib/typography'"),
      `${relative} must use the shared typography tokens`
    );
    assert.doesNotMatch(
      source,
      /tracking-\[0\.3em\]/,
      `${relative} still carries the audited 0.3em kicker tracking`
    );
  }
});
