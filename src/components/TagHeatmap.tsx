'use client';

import Link from 'next/link';
import { MONO_KICKER } from '@/lib/typography';

import { formatMonthKey } from '@/lib/dates';
import { heatmapCellAppearance } from '@/lib/heatmap-color';
import type { Heatmap } from '@/lib/insights';
import { slugifyTag } from '@/lib/slugify';

/**
 * Activity heatmap (Epic 4): a tag × month grid where cell intensity scales
 * with the number of articles. Rows are the top tags by frequency (capped at
 * 12 server-side); columns are contiguous months. Row headers link to the tag
 * pages. Pure CSS grid — no chart library.
 */
export function TagHeatmap({ heatmap }: { heatmap: Heatmap }) {
  const { cells, tags, months } = heatmap;
  const lookup = new Map(cells.map((c) => [`${c.tag}||${c.month}`, c.count]));
  const maxCount = Math.max(1, ...cells.map((c) => c.count));

  return (
    <div className="px-6 sm:px-10">
      <div className="mx-auto max-w-5xl">
        <h2 className={`${MONO_KICKER} text-signal`}>Activity heatmap</h2>
        <p className="mt-2 text-sm text-muted">
          Articles per tag per month — rows sorted alphabetically, brighter cells mean more activity
          in that month.
        </p>

        {tags.length === 0 ? (
          <p className="mt-4 font-mono text-xs text-muted">
            No dated articles yet — the heatmap needs at least one parseable date.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className="sticky left-0 w-44 bg-ink pb-2 pr-3 font-mono text-xs font-normal text-muted">
                    Tag
                  </th>
                  {months.map((month) => (
                    <th
                      key={month}
                      className="bg-ink px-1 pb-2 text-center font-mono text-xs font-normal text-muted"
                    >
                      {formatMonthKey(month)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {tags.map((tag) => (
                  <tr key={tag}>
                    <td className="sticky left-0 w-44 bg-ink py-1 pr-3">
                      <Link
                        href={`/tags/${slugifyTag(tag)}`}
                        className="focus-ring rounded font-mono text-xs text-paper transition hover:text-signal"
                      >
                        {tag}
                      </Link>
                    </td>
                    {months.map((month) => {
                      const count = lookup.get(`${tag}||${month}`) ?? 0;
                      const { intensity, textRole } = heatmapCellAppearance(count, maxCount);
                      return (
                        <td
                          key={month}
                          title={
                            count > 0
                              ? `${tag} — ${count} ${count === 1 ? 'article' : 'articles'} in ${formatMonthKey(month)}`
                              : undefined
                          }
                          className="px-1 py-1 text-center font-mono text-xs"
                          style={
                            count > 0
                              ? {
                                  // Mixed over ink (not `transparent`) so the hero
                                  // photograph cannot show through the cell.
                                  backgroundColor: `color-mix(in srgb, var(--color-signal) ${intensity}%, var(--color-ink))`,
                                  // Text colour follows the cell's actual luminance,
                                  // so mid-intensity cells stay legible.
                                  color:
                                    textRole === 'ink' ? 'var(--color-ink)' : 'var(--color-paper)',
                                }
                              : { backgroundColor: 'var(--color-ink)', color: 'var(--color-muted)' }
                          }
                        >
                          {count > 0 ? count : '·'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}