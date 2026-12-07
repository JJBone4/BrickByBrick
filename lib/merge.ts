import type { Prisma } from '@prisma/client'

interface MatchFields {
  userId: string
  itemNo: string
  itemType: string
  name: string | null
  condition: string
  purchasePrice: number | null
  purchaseDate: Date | null
  conditionTags: string[]
}

/**
 * Rows are the "same" when they belong to the same user and every field except quantity matches (custom name included), including the exact set of
 * condition tags (stored normalized, so order doesn't matter). Rows with legacy free-text notes
 * never merge.
 */
export function sameRowWhere(f: MatchFields): Prisma.CollectionItemWhereInput {
  return {
    userId: f.userId,
    itemNo: f.itemNo,
    itemType: f.itemType,
    name: f.name,
    condition: f.condition,
    purchasePrice: f.purchasePrice,
    purchaseDate: f.purchaseDate,
    conditionTags: { equals: f.conditionTags },
    notes: null,
  }
}
