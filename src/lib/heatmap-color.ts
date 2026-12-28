/**
 * Colour maths for the activity heatmap.
 *
 * Each non-empty heatmap cell is shaded with `--color-signal` mixed over
 * `--color-ink` by intensity. Choosing the cell's text colour from a fixed
 * intensity threshold puts light text on mid-teal (below WCAG AA). Instead we
 * compute the *actual* luminance of the mixed background and pick whichever
 * of the two theme text tokens (`--color-ink` / `--color-paper`) gives the
 * higher contrast ratio.
 *
 * The module is pure and dependency-free (aside from the default-palette
 * constants) so it is unit-testable. The component renders the chosen tokens
 * as CSS variables, so a runtime theme still applies; only the *decision* is
 * computed against the default palette's luminance.
 */

import { DEFAULT_THEME } from '@/lib/theme';

/** Which text token (`--color-ink` / `--color-paper`) a cell should use. */
export type HeatmapTextRole = 'ink' | 'paper';

export interface HeatmapCellAppearance {
  /** Percentage (0–100) of `--color-signal` mixed over `--color-ink`. */
  intensity: number;
  /** Text token with the best contrast against the resulting background. */
  textRole: HeatmapTextRole;
}

export interface HeatmapPalette {
  ink: string;
  paper: string;
  signal: string;
}

/** Lowest signal percentage a non-empty cell can take. */
export const MIN_INTENSITY = 8;
/** Signal percentage span added across the full count range. */
export const INTENSITY_SPAN = 92;

const DEFAULT_PALETTE: HeatmapPalette = {
  ink: DEFAULT_THEME.colors.ink,
  paper: DEFAULT_THEME.colors.paper,
  signal: DEFAULT_THEME.colors.signal,
};

/** Parse `#rgb` / `#rrggbb` into 0–255 channels. */
export function parseHex(hex: string): { r: number; g: number; b: number } {
  let value = hex.trim().replace(/^#/, '');
  if (value.length === 3) {
    value = value
      .split('')
      .map((c) => c + c)
      .join('');
  }
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
}

/** sRGB channel (0–255) → linear-light value used by WCAG luminance. */
function channelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance of an sRGB colour. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  return 0.2126 * channelToLinear(r) + 0.7152 * channelToLinear(g) + 0.0722 * channelToLinear(b);
}

/** WCAG contrast ratio (1–21) between two colours. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * sRGB mix of `ratio` parts `fg` over the remainder `bg` — matches CSS
 * `color-mix(in srgb, fg P%, bg)` for opaque colours.
 */
export function mixHex(fg: string, bg: string, ratio: number): string {
  const a = parseHex(fg);
  const b = parseHex(bg);
  const t = Math.min(1, Math.max(0, ratio));
  const channel = (x: number, y: number) => Math.round(x * t + y * (1 - t));
  return `#${[channel(a.r, b.r), channel(a.g, b.g), channel(a.b, b.b)]
    .map((c) => c.toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * Resolve a heatmap cell's background intensity and the text role that keeps
 * the count label legible on it. Empty cells (count <= 0) return intensity 0.
 */
export function heatmapCellAppearance(
  count: number,
  maxCount: number,
  palette: HeatmapPalette = DEFAULT_PALETTE,
): HeatmapCellAppearance {
  if (count <= 0) return { intensity: 0, textRole: 'paper' };

  const ratio = count / Math.max(1, maxCount);
  const intensity = Math.round(MIN_INTENSITY + INTENSITY_SPAN * ratio);
  const background = mixHex(palette.signal, palette.ink, intensity / 100);

  const onInk = contrastRatio(background, palette.ink);
  const onPaper = contrastRatio(background, palette.paper);
  return { intensity, textRole: onInk >= onPaper ? 'ink' : 'paper' };
}
