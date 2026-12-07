import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUserId } from '@/lib/session'

export const dynamic = 'force-dynamic'

// Only what the user entered plus the item's catalog name. BrickLink price data is left out,
// since its terms limit passing that data on.
function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? '' : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : '')

/** CSV download of the signed-in user's collection (?list=collection) or wish list (?list=wishlist). */
export async function GET(req: NextRequest) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const list = req.nextUrl.searchParams.get('list') === 'wishlist' ? 'wishlist' : 'collection'
  const catalogNames = async (items: { itemNo: string; itemType: string }[]) => {
    const cached = await prisma.cachedItem.findMany({
      where: { itemNo: { in: [...new Set(items.map((i) => i.itemNo))] } },
      select: { itemNo: true, itemType: true, name: true },
    })
    return new Map(cached.map((c) => [`${c.itemNo}|${c.itemType}`, c.name]))
  }

  let csv: string
  if (list === 'collection') {
    const items = await prisma.collectionItem.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })
    const names = await catalogNames(items)
    csv = toCsv(
      ['Item ID', 'Type', 'Name', 'Condition', 'Quantity', 'Price paid (each)', 'Purchase date', 'Condition tags', 'Notes', 'Date added'],
      items.map((i) => [
        i.itemNo,
        i.itemType,
        i.name ?? names.get(`${i.itemNo}|${i.itemType}`),
        i.condition,
        i.quantity,
        i.purchasePrice,
        day(i.purchaseDate),
        i.conditionTags.join('; '),
        i.notes,
        day(i.createdAt),
      ])
    )
  } else {
    const items = await prisma.wishlistItem.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })
    const names = await catalogNames(items)
    csv = toCsv(
      ['Item ID', 'Type', 'Name', 'Condition wanted', 'Target price', 'Date added'],
      items.map((i) => [i.itemNo, i.itemType, names.get(`${i.itemNo}|${i.itemType}`), i.condition, i.maxPrice, day(i.createdAt)])
    )
  }

  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${list}-${day(new Date())}.csv"`,
    },
  })
}
