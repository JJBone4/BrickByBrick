import { NextRequest } from 'next/server'
import { refreshPrices, needsRefresh } from '@/lib/refresh'
import { requireUserId } from '@/lib/session'

export const dynamic = 'force-dynamic'

// The Vercel cron sends "Authorization: Bearer <CRON_SECRET>" and refreshes every user's items.
// Signed-in users refresh only their own: page loads call this without ?force, so prices are
// fetched at most every 6 hours, and the "Refresh Prices" button passes ?force=1.
async function handle(req: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && req.headers.get('authorization') === `Bearer ${secret}`) {
    return Response.json(await refreshPrices())
  }

  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const force = req.nextUrl.searchParams.get('force') === '1'
  if (!force && !(await needsRefresh(userId))) {
    return Response.json({ refreshed: 0, errors: [], skipped: true })
  }
  return Response.json(await refreshPrices(userId))
}

export const GET = handle
export const POST = handle
