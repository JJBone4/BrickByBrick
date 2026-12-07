import { prisma } from './prisma'
import { getPriceGuide, BricklinkItemType, BricklinkCondition } from './bricklink'
import { updateRetirement } from './retirement'
import { BudgetExceededError } from './budget'
import { cacheCatalogItem } from './catalog'

const CONDITIONS: BricklinkCondition[] = ['N', 'U']
// Prices fetched more recently than this are reused instead of calling BrickLink again
const FRESH_FOR = 6 * 60 * 60 * 1000

/**
 * Fetch BrickLink's sold price guide for one item in both conditions, saving a
 * price snapshot plus every individual sale (duplicates are skipped).
 * Throws BudgetExceededError once today's BrickLink budget is used up; other errors are returned.
 */
export async function syncItemPrices(itemNo: string, itemType: string): Promise<string[]> {
  const errors: string[] = []

  for (const condition of CONDITIONS) {
    try {
      const guide = await getPriceGuide(itemType as BricklinkItemType, itemNo, condition)

      await prisma.priceSnapshot.create({
        data: {
          itemNo,
          itemType,
          condition,
          avgPrice: parseFloat(guide.avg_price) || 0,
          minPrice: parseFloat(guide.min_price) || 0,
          maxPrice: parseFloat(guide.max_price) || 0,
          qtySold: guide.unit_quantity || 0,
          totalLots: guide.price_detail?.length || 0,
        },
      })

      const sales = (guide.price_detail ?? [])
        .map((s) => ({
          itemNo,
          itemType,
          condition,
          unitPrice: parseFloat(s.unit_price),
          quantity: s.quantity || 1,
          dateOrdered: new Date(s.date_ordered),
          sellerCountry: s.seller_country_code || null,
          buyerCountry: s.buyer_country_code || null,
        }))
        .filter((s) => Number.isFinite(s.unitPrice) && !Number.isNaN(s.dateOrdered.getTime()))

      if (sales.length) {
        await prisma.priceSale.createMany({ data: sales, skipDuplicates: true })
      }
    } catch (err) {
      if (err instanceof BudgetExceededError) throw err
      errors.push(`${itemNo} (${itemType}/${condition}): ${err}`)
    }
  }

  return errors
}

/**
 * Sync an item's prices unless both conditions were snapshotted in the last 6 hours,
 * or if snapshots report sales that never got saved (e.g. an earlier sync failed partway).
 */
export async function ensureFreshPrices(itemNo: string, itemType: string): Promise<void> {
  const cutoff = new Date(Date.now() - FRESH_FOR)
  const [recent, savedSales] = await Promise.all([
    prisma.priceSnapshot.findMany({
      where: { itemNo, itemType, capturedAt: { gte: cutoff } },
      select: { condition: true, totalLots: true },
    }),
    prisma.priceSale.count({ where: { itemNo, itemType } }),
  ])
  const conditionsFresh = new Set(recent.map((r) => r.condition)).size
  const salesMissing = savedSales === 0 && recent.some((r) => r.totalLots > 0)
  try {
    if (conditionsFresh < 2 || salesMissing) await syncItemPrices(itemNo, itemType)
  } catch (err) {
    if (!(err instanceof BudgetExceededError)) throw err
    return // out of calls for today: keep showing the last saved prices
  }
  await updateRetirement([{ itemNo, itemType }]) // no-op if checked this week
}

/**
 * Refresh prices for one user's items, or for everyone's when userId is omitted (the daily cron).
 * Prices are shared, so a refresh by one user also updates anyone else who owns the same items.
 */
export interface RefreshResult {
  refreshed: number
  /** Items skipped because their prices were already fresh */
  alreadyFresh: number
  /** True when today's BrickLink budget ran out before every item was refreshed */
  paused: boolean
  errors: string[]
}

export async function refreshPrices(userId?: string): Promise<RefreshResult> {
  const where = userId ? { userId } : {}
  // Collection and wish list items both get prices (wish list items never count toward portfolio value)
  const [owned, wanted] = await Promise.all([
    prisma.collectionItem.findMany({ where, select: { itemNo: true, itemType: true }, distinct: ['itemNo', 'itemType'] }),
    prisma.wishlistItem.findMany({ where, select: { itemNo: true, itemType: true }, distinct: ['itemNo', 'itemType'] }),
  ])
  const items = [...new Map([...owned, ...wanted].map((i) => [`${i.itemNo}|${i.itemType}`, i])).values()]

  // Skip items whose new and used prices were both fetched recently, by anyone
  const recent = await prisma.priceSnapshot.findMany({
    where: { capturedAt: { gte: new Date(Date.now() - FRESH_FOR) }, itemNo: { in: items.map((i) => i.itemNo) } },
    select: { itemNo: true, itemType: true, condition: true },
    distinct: ['itemNo', 'itemType', 'condition'],
  })
  const freshConditions = new Map<string, number>()
  for (const r of recent) {
    const key = `${r.itemNo}|${r.itemType}`
    freshConditions.set(key, (freshConditions.get(key) ?? 0) + 1)
  }
  const stale = items.filter((i) => (freshConditions.get(`${i.itemNo}|${i.itemType}`) ?? 0) < CONDITIONS.length)

  // Items with no catalog data yet (e.g. imported while lookups were paused) get their name and image too
  const known = await prisma.cachedItem.findMany({
    where: { itemNo: { in: stale.map((i) => i.itemNo) } },
    select: { itemNo: true, itemType: true },
  })
  const hasCatalog = new Set(known.map((k) => `${k.itemNo}|${k.itemType}`))

  let refreshed = 0
  let paused = false
  const errors: string[] = []

  for (const item of stale) {
    try {
      if (!hasCatalog.has(`${item.itemNo}|${item.itemType}`)) {
        try {
          await cacheCatalogItem(item.itemType, item.itemNo)
        } catch (err) {
          if (err instanceof BudgetExceededError) throw err
          errors.push(`${item.itemNo} (${item.itemType}): not found on BrickLink`)
          continue // no point asking for prices of an unknown ID
        }
      }
      const itemErrors = await syncItemPrices(item.itemNo, item.itemType)
      if (itemErrors.length === 0) refreshed++
      errors.push(...itemErrors)
    } catch (err) {
      if (!(err instanceof BudgetExceededError)) throw err
      paused = true
      break
    }
  }

  if (!paused) errors.push(...(await updateRetirement(items)))

  return { refreshed, alreadyFresh: items.length - stale.length, paused, errors }
}

export async function needsRefresh(userId: string): Promise<boolean> {
  const cutoff = new Date(Date.now() - FRESH_FOR)

  const items = await prisma.collectionItem.findMany({
    where: { userId },
    select: { itemNo: true, itemType: true, condition: true },
    distinct: ['itemNo', 'itemType', 'condition'],
  })

  if (items.length === 0) return false

  for (const item of items) {
    const recent = await prisma.priceSnapshot.findFirst({
      where: {
        itemNo: item.itemNo,
        itemType: item.itemType,
        condition: item.condition,
        capturedAt: { gte: cutoff },
      },
    })
    if (!recent) return true
  }

  return false
}
