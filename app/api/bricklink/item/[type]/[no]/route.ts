import { NextRequest } from 'next/server'
import { requireUserId } from '@/lib/session'
import { rateLimit, budgetResponse } from '@/lib/rate-limit'
import { BudgetExceededError } from '@/lib/budget'
import { cacheCatalogItem } from '@/lib/catalog'
import { normalizeItemNo } from '@/lib/itemTypes'
import { prisma } from '@/lib/prisma'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ type: string; no: string }> }
) {
  // Signed-in users only, so outsiders can't spend the daily BrickLink call limit
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const { type, no: rawNo } = await params

  const itemType = type.toUpperCase()
  const no = normalizeItemNo(itemType, rawNo)

  // Return cached metadata if fresh (< 24h)
  const cached = await prisma.cachedItem.findUnique({
    where: { itemNo_itemType: { itemNo: no, itemType } },
  })
  const DAY = 24 * 60 * 60 * 1000
  if (cached && Date.now() - cached.lastFetched.getTime() < DAY) {
    return Response.json(cached)
  }

  // Only lookups that reach BrickLink count toward the user's limit
  const limited = await rateLimit(userId, 'lookup')
  if (limited) return limited

  try {
    const upserted = await cacheCatalogItem(itemType, no)
    return Response.json(upserted)
  } catch (err) {
    if (err instanceof BudgetExceededError) return budgetResponse(err)
    return Response.json({ error: String(err) }, { status: 502 })
  }
}
