import type { Article } from '@/content/articles';
import { getAllArticles } from '@/lib/db';
import { monthKey, monthRange, parseLogDate } from '@/lib/dates';

/**
 * Insights builder — derives three structures over published articles:
 *
 *   - `timeline` — every article with its best-effort ISO date (undated → null).
 *   - `heatmap` — tag × month counts (top tags by frequency, contiguous months).
 *   - `velocity` — per-tag first/last seen, total count, and the count in the
 *     last 3 months of the dataset (the "spiking" signal).
 *
 * The builders are pure over `Article[]` so they are unit-testable without a
 * database; `buildInsights()` is the db-backed convenience used by the page
 * and the API route (published articles only).
 */

export interface TimelinePoint {
  slug: string;
  title: string;
  /** ISO 'YYYY-MM-DD', or null when the article's dates are unparseable. */
  date: string | null;
  status: string;
  tags: string[];
}

export interface HeatCell {
  tag: string;
  month: string;
  count: number;
}

export interface Heatmap {
  cells: HeatCell[];
  /** Row order — top tags by frequency (capped at 12), sorted alphabetically. */
  tags: string[];
  /** Column order — contiguous months from earliest to latest. */
  months: string[];
}

export interface TagVelocity {
  tag: string;
  /** ISO month key ('YYYY-MM') of the earliest dated article, or null. */
  firstSeen: string | null;
  /** ISO month key of the latest dated article, or null. */
  lastSeen: string | null;
  count: number;
  /** Articles in the last 3 months of the dataset (the spiking signal). */
  recentCount: number;
}

export interface InsightsData {
  heatmap: Heatmap;
  timeline: TimelinePoint[];
  velocity: TagVelocity[];
}

/** Best-effort date for an article: `logged` first, `eventDate` as fallback. */
function entryDate(article: Article): string | null {
  return parseLogDate(article.logged) ?? parseLogDate(article.eventDate ?? '');
}

export function buildTimeline(articles: Article[]): TimelinePoint[] {
  return articles
    .map((article) => ({
      slug: article.slug,
      title: article.title,
      date: entryDate(article),
      status: article.status,
      tags: article.tags,
    }))
    .sort((a, b) => {
      // Dated entries ascending; undated (null) sort last.
      if (a.date === null && b.date === null) return a.slug.localeCompare(b.slug);
      if (a.date === null) return 1;
      if (b.date === null) return -1;
      return a.date.localeCompare(b.date);
    });
}

export function buildHeatmap(articles: Article[]): Heatmap {
  // Tag frequency across dated entries (undated entries have no month to plot).
  const tagCounts = new Map<string, number>();
  const dated = articles.filter((article) => entryDate(article) !== null);
  for (const article of dated) {
    for (const tag of article.tags) {
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    }
  }

  // Selection is the top 12 tags by frequency (so the grid stays legible), but
  // rows are displayed in alphabetical tag order — a stable, self-explanatory
  // ordering the reader can scan without decoding a frequency rank.
  const tags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([tag]) => tag)
    .sort((a, b) => a.localeCompare(b));

  const months = new Set<string>();
  for (const article of dated) {
    const date = entryDate(article);
    if (date) months.add(monthKey(date));
  }
  const sortedMonths = [...months].sort();
  const columns =
    sortedMonths.length > 0 ? monthRange(sortedMonths[0], sortedMonths[sortedMonths.length - 1]) : [];

  const cells: HeatCell[] = [];
  for (const article of dated) {
    const date = entryDate(article);
    if (!date) continue;
    const month = monthKey(date);
    for (const tag of article.tags) {
      if (!tags.includes(tag)) continue;
      const existing = cells.find((c) => c.tag === tag && c.month === month);
      if (existing) existing.count += 1;
      else cells.push({ tag, month, count: 1 });
    }
  }
  cells.sort((a, b) => a.month.localeCompare(b.month) || a.tag.localeCompare(b.tag));

  return { cells, tags, months: columns };
}

export function buildVelocity(articles: Article[]): TagVelocity[] {
  // Per-tag: dated months + total count.
  const byTag = new Map<string, { months: string[]; count: number }>();
  const allMonths = new Set<string>();
  for (const article of articles) {
    const date = entryDate(article);
    if (date) allMonths.add(monthKey(date));
    for (const tag of article.tags) {
      const entry = byTag.get(tag) ?? { months: [], count: 0 };
      entry.count += 1;
      if (date) entry.months.push(monthKey(date));
      byTag.set(tag, entry);
    }
  }

  // "Recent" = the last 3 months of the dataset (not wall-clock now — the
  // site's dates are historical and irregular).
  const sortedMonths = [...allMonths].sort();
  const recentCutoff =
    sortedMonths.length > 0 ? sortedMonths[sortedMonths.length - 3] ?? sortedMonths[0] : null;

  return [...byTag.entries()]
    .map(([tag, { months, count }]) => {
      const unique = [...new Set(months)].sort();
      return {
        tag,
        firstSeen: unique[0] ?? null,
        lastSeen: unique[unique.length - 1] ?? null,
        count,
        recentCount: recentCutoff ? months.filter((m) => m >= recentCutoff).length : 0,
      };
    })
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Db-backed convenience: derive all three structures over published articles. */
export function buildInsights(): InsightsData {
  const articles = getAllArticles().filter((article) => article.status === 'published');
  return {
    heatmap: buildHeatmap(articles),
    timeline: buildTimeline(articles),
    velocity: buildVelocity(articles),
  };
}
