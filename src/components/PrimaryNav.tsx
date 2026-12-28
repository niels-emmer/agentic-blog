'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { EXPLORE_LINKS } from '@/lib/nav';
import { MONO_LABEL } from '@/lib/typography';

/** Desktop inline nav with the current section highlighted. */
export function PrimaryNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="hidden items-center gap-5 md:flex">
      {EXPLORE_LINKS.map((link) => {
        const active = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? 'page' : undefined}
            className={`${MONO_LABEL} focus-ring rounded transition ${
              active ? 'text-signal' : 'text-muted hover:text-signal'
            }`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
