import { NextResponse } from 'next/server';

import { requireApiAuth } from '@/lib/api-auth';
import { buildGraph } from '@/lib/graph';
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
 * Token-gated knowledge-graph endpoint: every published article and tag as
 * nodes, plus tag-membership and relation edges. Agents consume the same
 * structure the /graph page renders.
 */
export async function GET(request: Request) {
  const limited = rateLimited(request);
  if (limited) return limited;
  const denied = requireApiAuth(request);
  if (denied) return denied;
  return NextResponse.json(buildGraph());
}
