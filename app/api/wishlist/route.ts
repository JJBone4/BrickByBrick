import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { cacheCatalogItem } from '@/lib/catalog'
import { normalizeItemNo } from '@/lib/itemTypes'
import { ensureFreshPrices } from '@/lib/refresh'
import { requireUserId } from '@/lib/session'
import { rateLimit, budgetResponse } from '@/lib/rate-limit'
import { BudgetExceededError } from '@/lib/budget'

export const dynamic = 'force-dynamic'

export async function GET() {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const items = await prisma.wishlistItem.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } })

  const enriched = await Promise.all(
    items.map(async (item) => {
      const [snapshot, meta] = await Promise.all([
        prisma.priceSnapshot.findFirst({
          where: { itemNo: item.itemNo, itemType: item.itemType, condition: item.condition },
          orderBy: { capturedAt: 'desc' },
        }),
        prisma.cachedItem.findUnique({
          where: { itemNo_itemType: { itemNo: item.itemNo, itemType: item.itemType } },
        }),
      ])
      return { ...item, snapshot, meta }
    })
  )

  return Response.json(enriched)
}

export async function POST(req: NextRequest) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const { itemNo: rawNo, itemType: rawType, condition: rawCondition, maxPrice } = await req.json()
  if (!rawNo?.trim() || !rawType || !rawCondition) {
    return Response.json({ error: 'Item ID, type, and condition are required' }, { status: 400 })
  }
  const itemType = String(rawType).toUpperCase()
  const itemNo = normalizeItemNo(itemType, String(rawNo))
  const condition = String(rawCondition).toUpperCase()

  const existing = await prisma.wishlistItem.findFirst({ where: { userId, itemNo, itemType, condition } })
  if (existing) {
    return Response.json({ error: 'That item is already on your wish list' }, { status: 409 })
  }
  const limited = await rateLimit(userId, 'add')
  if (limited) return limited

  // Make sure it exists on BrickLink, and cache its name/image for display
  try {
    await cacheCatalogItem(itemType, itemNo)
  } catch (err) {
    if (err instanceof BudgetExceededError) return budgetResponse(err)
    return Response.json({ error: `Couldn't find ${itemNo} on BrickLink` }, { status: 404 })
  }

  const item = await prisma.wishlistItem.create({
    data: { userId, itemNo, itemType, condition, maxPrice: maxPrice ? Number(maxPrice) : null },
  })
  await ensureFreshPrices(itemNo, itemType) // price + retirement status right away
  return Response.json(item, { status: 201 })
}
