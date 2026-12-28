import Link from "next/link";

import { getSiteConfig } from "@/lib/db";

export function SiteFooter() {
  const config = getSiteConfig();
  return (
    <footer className="border-t border-rule px-6 py-10 text-sm text-muted sm:px-10">
      <p className="mx-auto max-w-5xl text-xs text-muted-dim">{config.footerDisclaimer}</p>
      <p className={`mx-auto mt-4 max-w-5xl`}>
        <Link
          href="/feedback"
          className="focus-ring rounded text-xs text-muted-dim transition hover:text-signal"
        >
          Send feedback or corrections
        </Link>
      </p>
    </footer>
  );
}
