'use client';

import { useMemo, useState } from 'react';

import { EntryCard } from '@/components/EntryCard';
import type { EntryStatusKey } from '@/lib/status-tone';
import { MONO_KICKER, MONO_LABEL } from '@/lib/typography';

export interface HomeEntry {
  key: string;
  href: string;
  date: string;
  status: EntryStatusKey;
  title: string;
  excerpt: string;
  tags: string[];
}

/**
 * Homepage feed with a compact filter row (topic, free-text search). The
 * first match is rendered as a full-width lead card; the rest fall into a
 * two-column grid on desktop. All filtering is client-side over the entries
 * of the current page.
 */
export function HomeFeed({ entries }: { entries: HomeEntry[] }) {
  const [topic, setTopic] = useState('all');
  const [query, setQuery] = useState('');

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const entry of entries) for (const tag of entry.tags) set.add(tag);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (topic !== 'all' && !entry.tags.includes(topic)) return false;
      if (needle) {
        const haystack = `${entry.title} ${entry.excerpt} ${entry.tags.join(' ')}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [entries, topic, query]);

  const narrowed = topic !== 'all' || query.trim() !== '';
  const [lead, ...rest] = filtered;

  return (
    <div>
      <div className="flex flex-col gap-4 border-t border-rule pt-6 pb-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label className="sr-only" htmlFor="feed-topic">Filter by topic</label>
          <select
            id="feed-topic"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            className={`${MONO_LABEL} focus-ring rounded-full border border-rule bg-surface px-3 py-1.5 text-muted transition hover:border-signal/40 hover:text-signal`}
          >
            <option value="all">All topics</option>
            {topics.map((tag) => (
              <option key={tag} value={tag}>{tag}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="feed-search">Search entries</label>
          <input
            id="feed-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search entries..."
            className={`${MONO_LABEL} focus-ring w-full rounded-full border border-rule bg-surface px-4 py-1.5 text-paper placeholder:text-muted-dim focus:border-signal/40 focus:outline-none sm:w-56`}
          />
        </div>
      </div>

      {narrowed && (
        <p className={`${MONO_KICKER} mb-4 text-muted`}>
          {filtered.length} {filtered.length === 1 ? 'entry' : 'entries'}
        </p>
      )}

      {lead ? (
        <div className="grid gap-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <EntryCard
              href={lead.href}
              date={lead.date}
              status={lead.status}
              title={lead.title}
              excerpt={lead.excerpt}
              tags={lead.tags}
              featured
            />
          </div>
          {rest.map((entry) => (
            <EntryCard
              key={entry.key}
              href={entry.href}
              date={entry.date}
              status={entry.status}
              title={entry.title}
              excerpt={entry.excerpt}
              tags={entry.tags}
            />
          ))}
        </div>
      ) : (
        <p className={`${MONO_LABEL} rounded-xl border border-rule bg-surface p-6 text-muted`}>
          No entries match this filter.
        </p>
      )}
    </div>
  );
}
