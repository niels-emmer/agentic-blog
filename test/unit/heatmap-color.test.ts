import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import {
  INTENSITY_SPAN,
  MIN_INTENSITY,
  contrastRatio,
  heatmapCellAppearance,
  mixHex,
  parseHex,
  relativeLuminance,
} from '@/lib/heatmap-color';
import { DEFAULT_THEME } from '@/lib/theme';

const globalsCss = readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');

/** Read a `--color-*` hex token out of `globals.css`. */
function token(name: string): string {
  const match = globalsCss.match(new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{3,6})`));
  assert.ok(match, `expected --color-${name} in globals.css`);
  return match[1];
}

test('parseHex reads 3- and 6-digit hex', () => {
  assert.deepEqual(parseHex('#fff'), { r: 255, g: 255, b: 255 });
  assert.deepEqual(parseHex('#0a0c0f'), { r: 10, g: 12, b: 15 });
  assert.deepEqual(parseHex('838f92'), { r: 131, g: 143, b: 146 });
});

test('relativeLuminance anchors at black and white', () => {
  assert.equal(relativeLuminance('#000000'), 0);
  assert.equal(relativeLuminance('#ffffff'), 1);
});

test('contrastRatio is symmetric and maxes at 21:1', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 1e-9);
  assert.equal(contrastRatio('#123456', '#abcdef'), contrastRatio('#abcdef', '#123456'));
});

test('mixHex interpolates in sRGB', () => {
  assert.equal(mixHex('#ffffff', '#000000', 0.5), '#808080');
  assert.equal(mixHex('#ffffff', '#000000', 0), '#000000');
  assert.equal(mixHex('#ffffff', '#000000', 1), '#ffffff');
});

test('heatmapCellAppearance: empty cells are unshaded, the max cell is full intensity', () => {
  assert.deepEqual(heatmapCellAppearance(0, 5), { intensity: 0, textRole: 'paper' });
  assert.deepEqual(heatmapCellAppearance(5, 5), { intensity: MIN_INTENSITY + INTENSITY_SPAN, textRole: 'ink' });
});

test('heatmapCellAppearance picks the higher-contrast text across the whole ramp', () => {
  const { ink, paper, signal } = DEFAULT_THEME.colors;
  const maxCount = 9;
  let worst = Infinity;
  let prevIntensity = -1;
  for (let count = 1; count <= maxCount; count += 1) {
    const { intensity, textRole } = heatmapCellAppearance(count, maxCount);
    // Intensity grows with count and stays inside the ramp.
    assert.ok(intensity > prevIntensity, `intensity not monotonic at count ${count}`);
    prevIntensity = intensity;
    assert.ok(intensity >= MIN_INTENSITY && intensity <= MIN_INTENSITY + INTENSITY_SPAN);

    const background = mixHex(signal, ink, intensity / 100);
    const chosen = contrastRatio(background, textRole === 'ink' ? ink : paper);
    const other = contrastRatio(background, textRole === 'ink' ? paper : ink);
    assert.ok(chosen >= other, `count ${count}: chose ${textRole} (${chosen}) over ${other}`);
    worst = Math.min(worst, chosen);
  }
  // The fixed 0.45 threshold this replaces produced ~3.8:1; max-contrast
  // selection never falls below the teal-on-ink dead-zone floor (~4.15:1).
  assert.ok(worst > 4.1, `worst chosen contrast was ${worst}`);
});

test('muted-dim clears AA (4.5:1) on ink and stays dimmer than muted', () => {
  const ink = token('ink');
  const muted = token('muted');
  const mutedDim = token('muted-dim');

  assert.ok(contrastRatio(mutedDim, ink) >= 4.5, `muted-dim vs ink: ${contrastRatio(mutedDim, ink)}`);
  assert.ok(contrastRatio(muted, ink) >= 4.5);
  // Still reads as a dimmed grey rather than a second full-strength muted.
  assert.ok(relativeLuminance(mutedDim) < relativeLuminance(muted));
});

test('the fixed-contrast components no longer use sub-AA muted opacities', () => {
  const files = [
    'src/components/Pagination.tsx',
    'src/components/SiteFooter.tsx',
    'src/components/FeedbackForm.tsx',
    'src/components/TagMenu.tsx',
    'src/components/HomeFeed.tsx',
  ];
  for (const file of files) {
    const source = readFileSync(path.join(process.cwd(), file), 'utf8');
    const offender = source.match(/text-muted\/(40|50|60|70)\b/);
    assert.equal(offender, null, `${file} still uses ${offender?.[0]}`);
  }
});
