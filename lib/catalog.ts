import { prisma } from './prisma'
import { getItem, BricklinkItemType } from './bricklink'

/**
 * Look an item up on BrickLink and save its name, image and catalog for display.
 * Throws if BrickLink doesn't know the ID, or BudgetExceededError when today's calls are used up.
 */
export async function cacheCatalogItem(itemType: string, itemNo: string) {
  const bl = await getItem(itemType as BricklinkItemType, itemNo)
  const meta = {
    name: bl.name,
    imageUrl: bl.thumbnail_url || bl.image_url || null,
    categoryName: String(bl.category_id),
    bricklinkType: bl.type,
    lastFetched: new Date(),
  }
  return prisma.cachedItem.upsert({
    where: { itemNo_itemType: { itemNo, itemType } },
    create: { itemNo, itemType, ...meta },
    update: meta,
  })
}
