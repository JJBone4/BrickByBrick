import { NextRequest } from 'next/server'
import { refreshPrices, needsRefresh } from '@/lib/refresh'
import { requireUserId } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { runAsCron } from '@/lib/budget'

export const dynamic = 'force-dynamic'

// The Vercel cron sends "Authorization: Bearer <CRON_SECRET>" and refreshes every user's items.
// Signed-in users refresh only their own: page loads call this without ?force, so prices are
// fetched at most every 6 hours, and the "Refresh Prices" button passes ?force=1 (once per 15 minutes).
// Either way, items whose prices are under 6 hours old are skipped.
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') === `Bearer ${secret}`) {
    // The cron may use the calls held back from normal use
    return Response.json(await runAsCron(() => refreshPrices()))
  }

  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const force = req.nextUrl.searchParams.get('force') === '1'
  if (force) {
    const limited = await rateLimit(userId, 'refresh')
    if (limited) return limited
  } else if (!(await needsRefresh(userId))) {
    return Response.json({ refreshed: 0, alreadyFresh: 0, paused: false, errors: [], skipped: true })
  }
  return Response.json(await refreshPrices(userId))
}

export const GET = handle
export const POST = handle
