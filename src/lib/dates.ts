/**
 * Best-effort date formatting for article metadata.
 *
 * `logged` and edit dates are human-readable and irregular: usually `16 Sep
 * 2026` or `Sep 2026`, sometimes ISO (`2026-09-20`) or a free-text fragment
 * like `May–Jun 2026 (incident), ...`. These helpers extract a single ISO date
 * per value — the first date found — so headers render one consistent format.
 * Anything unparseable falls back to the raw string. Zero dependencies.
 */

const MONTHS: string[] = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

/** Map a month name (any casing, full or abbreviated) to 1–12, or null. */
function monthNumber(name: string): number | null {
  const idx = MONTHS.indexOf(name.slice(0, 3).toLowerCase());
  return idx === -1 ? null : idx + 1;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Validate a (year, month, day) triple against the real calendar → 'YYYY-MM-DD'. */
function toIso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Parse a date into an ISO `YYYY-MM-DD` string, best-effort.
 *
 * Handles, in order:
 *   1. Full ISO dates: `2026-09-16`, optionally with a time part
 *      (`2026-09-28 07:42:54`, `2026-09-28T07:42:54Z`) — the date component
 *      wins. SQLite `datetime('now')` timestamps take this branch.
 *   2. Day month year: `16 Sep 2026`
 *   3. Month year: `Sep 2026` (→ first of the month)
 *   4. Leading date fragments, e.g. `May–Jun 2026 (incident), …` — the FIRST
 *      month of a range wins, so a range buckets by its start.
 *
 * Returns `null` when nothing parseable is found.
 */
export function parseLogDate(raw: string): string | null {
  if (!raw) return null;
  const text = raw.trim();
  if (!text) return null;

  // 1. Full ISO date, optionally with a time part (`2026-09-28 07:42:54` or
  //    `2026-09-28T07:42:54Z`). The date component wins.
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(text);
  if (iso) {
    return toIso(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  }

  // 2. Day month year.
  const dmy = /^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})$/.exec(text);
  if (dmy) {
    const month = monthNumber(dmy[2]);
    if (month) return toIso(Number(dmy[3]), month, Number(dmy[1]));
  }

  // 3. Month year.
  const my = /^([A-Za-z]{3,9})\s+(\d{4})$/.exec(text);
  if (my) {
    const month = monthNumber(my[1]);
    if (month) return toIso(Number(my[2]), month, 1);
  }

  // 4. Leading date fragment: an optional day, a month name, an optional
  //    range dash + second month, then a year. The FIRST month of a range is
  //    captured (group 2 / group 4), so `May–Jun 2026` buckets as May.
  const frag =
    /(\d{1,2})\s+([A-Za-z]{3,9})\s*[–—-]?\s*(?:[A-Za-z]{3,9}\s+)?(\d{4})|([A-Za-z]{3,9})\s*[–—-]?\s*(?:[A-Za-z]{3,9}\s+)?(\d{4})/.exec(
      text,
    );
  if (frag) {
    if (frag[1] && frag[2] && frag[3]) {
      const month = monthNumber(frag[2]);
      if (month) return toIso(Number(frag[3]), month, Number(frag[1]));
    }
    if (frag[4] && frag[5]) {
      const month = monthNumber(frag[4]);
      if (month) return toIso(Number(frag[5]), month, 1);
    }
  }

  return null;
}

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/**
 * Render a date as `dd mmm yyyy` (e.g. `20 Sep 2026`), best-effort.
 * Accepts ISO (`2026-09-20`) or human-readable (`20 Sep 2026`) input and
 * falls back to the raw string when nothing parseable is found.
 */
export function formatLogDate(raw: string): string {
  const iso = parseLogDate(raw);
  if (!iso) return raw;
  const [y, m, d] = iso.split('-').map(Number);
  const label = MONTH_LABELS[(m ?? 1) - 1] ?? String(m);
  return `${d} ${label} ${y}`;
}

/** Bucket an ISO date into its `YYYY-MM` month key. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** Render a `YYYY-MM` month key as a compact axis label, e.g. `Sep 26`. */
export function formatMonthKey(month: string): string {
  const [year, m] = month.split('-').map(Number);
  const label = MONTH_LABELS[(m ?? 1) - 1] ?? String(m);
  return `${label} ${String(year).slice(2)}`;
}

/** Render an ISO date as a compact day label, e.g. `4 Sep`. */
export function formatDayKey(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  const label = MONTH_LABELS[(m ?? 1) - 1] ?? String(m);
  return `${d} ${label}`;
}

/**
 * Contiguous `YYYY-MM` keys from `from` to `to` inclusive, capped at
 * `maxMonths` (default 60). When the span exceeds the cap the MOST RECENT
 * months are kept — a defensive bound so a single far-future write-path date
 * cannot expand the heatmap/timeline into tens of thousands of columns.
 */
export function monthRange(from: string, to: string, maxMonths = 60): string[] {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  const months: string[] = [];
  let y = fy;
  let m = fm;
  while (y < ty || (y === ty && m <= tm)) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months.length > maxMonths ? months.slice(months.length - maxMonths) : months;
}
