import { NextResponse } from 'next/server';

import { requireApiAuth } from '@/lib/api-auth';
import { buildInsights } from '@/lib/insights';
import { checkRateLimit, clientKey } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

function rateLimited(request: Request): NextResponse | null {
  const { limited, retryAfterSeconds } = checkRateLimit(clientKey(request));
  if (limited) {
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } },
    );
  }
  return null;
}

/**
 * Token-gated insights endpoint over published articles: the activity heatmap
 * (tag × month counts), the timeline (dated articles), and per-tag velocity
 * (first/last seen, count, recent-3-months count). Agents consume the same
 * structures the /insights page renders.
 */
export async function GET(request: Request) {
  const denied = requireApiAuth(request);
  if (denied) return denied;
  const limited = rateLimited(request);
  if (limited) return limited;
  return NextResponse.json(buildInsights());
}
