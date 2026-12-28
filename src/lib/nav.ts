/**
 * Navigation registry — small dependency-free helpers shared by the drawer
 * and the pages. Kept free of DB imports so client components can use it.
 */

import type { TagEntry } from '@/content/tags';

export interface NavLink {
  href: string;
  label: string;
}

/** Explore destinations, shared by the desktop nav and the drawer. */
export const EXPLORE_LINKS: NavLink[] = [
  { href: '/insights', label: 'Insights' },
  { href: '/graph', label: 'Graph' },
  { href: '/threads', label: 'Threads' },
];

/** Status index destinations shown in the drawer's "Show only" group. */
export const STATUS_LINKS: NavLink[] = [{ href: '/status/published', label: 'Published' }];

/**
 * Filter the tag list by a free-text query (case-insensitive substring over
 * the label). A blank/whitespace query returns the list unchanged.
 */
export function filterTags(tags: TagEntry[], query: string): TagEntry[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return tags;
  return tags.filter((tag) => tag.label.toLowerCase().includes(needle));
}
