import { NextRequest } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireUserId } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import type { BricklinkType } from '@/lib/itemTypes'

export const dynamic = 'force-dynamic'

const LIMIT = 15

// Catalogs each app item type can come from (big figs are catalogued as minifigs or parts)
const CATALOGS: Record<string, BricklinkType[]> = {
  MINIFIG: ['MINIFIG'],
  SET: ['SET'],
  BIGFIG: ['MINIFIG', 'PART'],
  ITEM: ['PART', 'GEAR', 'MINIFIG', 'SET', 'BOOK'],
}

export interface CatalogMatch {
  itemNo: string
  bricklinkType: BricklinkType
  name: string
  year: number | null
  categoryName: string | null
}

/**
 * Find items by name or ID: GET /api/catalog/search?q=luke pilot&type=MINIFIG.
 * Every word must appear in the name (or the ID must start with it); best matches first.
 * Searches the loaded BrickLink catalog plus names already looked up, so it never calls BrickLink.
 */
export async function GET(req: NextRequest) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const q = (req.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 100)
  const catalogs = CATALOGS[(req.nextUrl.searchParams.get('type') ?? 'MINIFIG').toUpperCase()] ?? CATALOGS.MINIFIG
  const words = q.split(/\s+/).filter((w) => w.length >= 2).slice(0, 6)
  if (!words.length) return Response.json([])

  const limited = await rateLimit(userId, 'search')
  if (limited) return limited

  const like = (w: string) => `%${w.replace(/[\\%_]/g, '\\$&')}%`
  const prefix = (w: string) => `${w.replace(/[\\%_]/g, '\\$&').toUpperCase()}%`
  const wordMatch = (name: Prisma.Sql, no: Prisma.Sql) =>
    Prisma.join(words.map((w) => Prisma.sql`(${name} ILIKE ${like(w)} OR ${no} LIKE ${prefix(w)})`), ' AND ')

  const catalog = await prisma.$queryRaw<CatalogMatch[]>`
    SELECT "itemNo", "bricklinkType", "name", "year", "categoryName"
    FROM "CatalogItem"
    WHERE "bricklinkType" IN (${Prisma.join(catalogs)}) AND ${wordMatch(Prisma.sql`"name"`, Prisma.sql`"itemNo"`)}
    ORDER BY ("itemNo" = ${q.toUpperCase()}) DESC, similarity("name", ${q}) DESC, "year" DESC NULLS LAST, "itemNo"
    LIMIT ${LIMIT}`

  // Names already fetched from BrickLink, for items the loaded catalog doesn't cover
  const cached = await prisma.$queryRaw<(CatalogMatch & { bricklinkType: string | null; itemType: string })[]>`
    SELECT "itemNo", "itemType", "bricklinkType", "name", NULL::int AS "year", NULL AS "categoryName"
    FROM "CachedItem"
    WHERE ${wordMatch(Prisma.sql`"name"`, Prisma.sql`"itemNo"`)}
    ORDER BY similarity("name", ${q}) DESC
    LIMIT ${LIMIT}`

  const seen = new Set(catalog.map((c) => `${c.bricklinkType}|${c.itemNo}`))
  const extra: CatalogMatch[] = []
  for (const c of cached) {
    // Cached rows store the app type; work out the catalog the same way BrickLink answered
    const type = (c.bricklinkType ?? (c.itemType === 'SET' ? 'SET' : c.itemType === 'MINIFIG' ? 'MINIFIG' : null)) as BricklinkType | null
    if (!type || !catalogs.includes(type) || seen.has(`${type}|${c.itemNo}`)) continue
    seen.add(`${type}|${c.itemNo}`)
    extra.push({ itemNo: c.itemNo, bricklinkType: type, name: c.name, year: null, categoryName: null })
  }

  return Response.json([...catalog, ...extra].slice(0, LIMIT))
}
