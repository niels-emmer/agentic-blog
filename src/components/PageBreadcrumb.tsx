import Link from 'next/link';

/**
 * A back link to the index a detail page belongs to (the homepage for
 * articles). Rendered at the top of `PageHero` so a reader can always return
 * to the listing.
 */
export function PageBreadcrumb({ href, label }: { href: string; label: string }) {
  return (
    <nav aria-label="Breadcrumb" className="font-mono text-xs text-muted">
      <Link href={href} className="focus-ring rounded-sm transition hover:text-signal">
        ← {label}
      </Link>
    </nav>
  );
}
