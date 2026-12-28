/**
 * Shared micro-typography tokens for the site's interface.
 *
 * Two problems are fixed once, here, instead of at each call site:
 *
 * 1. **Reading measure.** Prose ran the full width of its `max-w-3xl`
 *    container (768px) — ~91 characters per line on desktop against an
 *    optimal ~65-75 while the dek above it is capped narrower.
 *    `PROSE_MEASURE` caps prose on the `ch` unit so the *measure* holds at
 *    any font size (body copy, references, callouts). A `ch` cap also
 *    survives the runtime theme font switch, where a `rem` cap would not.
 *    58ch measures 585px at 16px Inter ≈ 70 characters per line. A
 *    `max-width` can only narrow a box that is already wider than the cap, so
 *    the mobile measure (~342px at a 390px viewport) is untouched.
 *
 * 2. **Mono micro-typography.** 12px JetBrains Mono carries most of the
 *    interface (kickers, dates, status labels, nav pills, buttons) and was
 *    written ad hoc at each call site, with `tracking-[0.3em]` on uppercase
 *    kickers — three times Tailwind's widest tracking, which at 12px spread a
 *    short label into faint, wide grey. These tokens pin one size, one weight
 *    and one legible tracking; a call site chooses only colour.
 */

/** Family, size and weight for every mono micro-label. */
export const MONO_LABEL = 'font-mono text-xs font-medium';

/**
 * Uppercase eyebrow/kicker label. `0.12em` is ~2.5× tighter than the previous
 * `0.3em` and keeps a 12px uppercase mono label legible while still reading as
 * a label rather than a sentence.
 */
export const MONO_KICKER = `${MONO_LABEL} uppercase tracking-[0.12em]`;

/** Pill/chip chrome (tags, statuses, filters); pair with a tone and border colour. */
export const MONO_PILL = `${MONO_LABEL} rounded-full border px-3 py-1`;

/** Colour for kickers and pills: accent (`signal`) or neutral (`muted`). */
export const KICKER_TONE = {
  signal: 'text-signal',
  muted: 'text-muted',
} as const;

export type KickerTone = keyof typeof KICKER_TONE;

/**
 * Reading measure for prose blocks — the width at which a line of body copy
 * lands at ~70 characters (measured 585px at 16px Inter, ~70 characters per
 * line). Narrows nothing at mobile widths, so the small-screen measure is
 * unchanged.
 */
export const PROSE_MEASURE = 'max-w-[58ch]';
