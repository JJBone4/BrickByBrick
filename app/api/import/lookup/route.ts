import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUserId } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { BudgetExceededError } from '@/lib/budget'
import { cacheCatalogItem } from '@/lib/catalog'
import { ensureFreshPrices } from '@/lib/refresh'

export const dynamic = 'force-dynamic'

const BATCH = 10
const DAY = 24 * 60 * 60 * 1000

/**
 * Fill in names, images and prices for up to 10 imported items. Body: { items: [{ itemNo, itemType }] }.
 * The import page calls this repeatedly to show progress. Only items in the user's collection are
 * looked up. Returns which IDs BrickLink doesn't know, and `paused` once a limit is reached
 * (the remaining items get filled in by the nightly refresh).
 */
export async function POST(req: NextRequest) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const body = await req.json().catch(() => null)
  const requested: { itemNo: string; itemType: string }[] = (Array.isArray(body?.items) ? body.items : [])
    .filter((i: { itemNo?: unknown; itemType?: unknown }) => typeof i?.itemNo === 'string' && typeof i?.itemType === 'string')
    .slice(0, BATCH)

  const owned = await prisma.collectionItem.findMany({
    where: { userId, OR: requested.map(({ itemNo, itemType }) => ({ itemNo, itemType })) },
    select: { itemNo: true, itemType: true },
    distinct: ['itemNo', 'itemType'],
  })
  const cached = await prisma.cachedItem.findMany({
    where: { OR: owned.length ? owned : [{ itemNo: '' }], lastFetched: { gte: new Date(Date.now() - DAY) } },
    select: { itemNo: true, itemType: true },
  })
  const isCached = new Set(cached.map((c) => `${c.itemNo}|${c.itemType}`))

  const found: string[] = []
  const notFound: string[] = []
  let paused: string | null = null

  for (const item of owned) {
    const k = `${item.itemNo}|${item.itemType}`
    try {
      if (!isCached.has(k)) {
        // Items already looked up today cost nothing, so only new ones count toward the limit
        const limited = await rateLimit(userId, 'importLookup')
        if (limited) { paused = (await limited.json()).error; break }
        try {
          await cacheCatalogItem(item.itemType, item.itemNo)
        } catch (err) {
          if (err instanceof BudgetExceededError) throw err
          notFound.push(k)
          continue
        }
      }
      await ensureFreshPrices(item.itemNo, item.itemType)
      found.push(k)
    } catch (err) {
      if (!(err instanceof BudgetExceededError)) throw err
      paused = 'Today\'s BrickLink lookups are used up. The rest will be filled in automatically after midnight UTC.'
      break
    }
  }

  return Response.json({ found, notFound, paused })
}
