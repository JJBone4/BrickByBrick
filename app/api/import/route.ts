import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUserId } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { parseImport, type ImportDefaults } from '@/lib/csvImport'
import { ITEM_TYPES } from '@/lib/itemTypes'

export const dynamic = 'force-dynamic'

// Same fields sameRowWhere compares, so an import merges into existing rows exactly like Add Item does
function rowKey(r: { itemNo: string; itemType: string; condition: string; purchasePrice: number | null; purchaseDate: Date | null; conditionTags: string[] }) {
  return JSON.stringify([r.itemNo, r.itemType, r.condition, r.purchasePrice, r.purchaseDate?.toISOString() ?? null, r.conditionTags])
}

/**
 * Import a CSV into the signed-in user's collection. Body: { text, defaults }.
 * Rows matching an existing row (same item, condition, price, date and tags, no custom name or notes)
 * add to its quantity; the rest become new rows. Prices and names are filled in afterwards by
 * /api/import/lookup, so this stays fast and spends no BrickLink calls.
 */
export async function POST(req: NextRequest) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const body = await req.json().catch(() => null)
  const text = typeof body?.text === 'string' ? body.text : ''
  const defaults: ImportDefaults = {
    itemType: ['AUTO', ...ITEM_TYPES.map((t) => t.value)].includes(body?.defaults?.itemType) ? body.defaults.itemType : 'AUTO',
    condition: body?.defaults?.condition === 'N' ? 'N' : 'U',
  }

  const parsed = parseImport(text, defaults)
  if (parsed.fatal) return Response.json({ error: parsed.fatal }, { status: 400 })
  if (parsed.rows.length === 0) return Response.json({ error: 'None of the rows could be imported.' }, { status: 400 })

  const limited = await rateLimit(userId, 'import')
  if (limited) return limited

  // Rows in the file that match each other are combined first
  const incoming = new Map<string, { data: Omit<(typeof parsed.rows)[number], 'line' | 'purchaseDate'> & { purchaseDate: Date | null }; quantity: number }>()
  for (const { line: _line, ...row } of parsed.rows) {
    const data = { ...row, purchaseDate: row.purchaseDate ? new Date(row.purchaseDate) : null }
    const k = row.notes ? `notes:${_line}` : rowKey(data) // rows with notes never merge
    const prev = incoming.get(k)
    if (prev) prev.quantity += row.quantity
    else incoming.set(k, { data, quantity: row.quantity })
  }

  const existing = await prisma.collectionItem.findMany({
    where: { userId, name: null, notes: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, itemNo: true, itemType: true, condition: true, purchasePrice: true, purchaseDate: true, conditionTags: true },
  })
  const existingByKey = new Map<string, string>()
  for (const e of existing) if (!existingByKey.has(rowKey(e))) existingByKey.set(rowKey(e), e.id)

  const updates: { id: string; quantity: number }[] = []
  const creates: { userId: string; itemNo: string; itemType: string; condition: string; quantity: number; purchasePrice: number | null; purchaseDate: Date | null; conditionTags: string[]; notes: string | null }[] = []
  for (const [k, { data, quantity }] of incoming) {
    const id = existingByKey.get(k)
    if (id) updates.push({ id, quantity })
    else creates.push({ userId, ...data, quantity })
  }

  const [created] = await prisma.$transaction([
    prisma.collectionItem.createManyAndReturn({ data: creates, select: { id: true, itemNo: true, itemType: true } }),
    ...updates.map((u) => prisma.collectionItem.update({ where: { id: u.id }, data: { quantity: { increment: u.quantity } } })),
  ])

  const items = [...new Map(parsed.rows.map((r) => [`${r.itemNo}|${r.itemType}`, { itemNo: r.itemNo, itemType: r.itemType }])).values()]
  return Response.json({
    created: created.length,
    merged: updates.length,
    pieces: parsed.rows.reduce((n, r) => n + r.quantity, 0),
    skipped: parsed.problems.length,
    createdRows: created,
    items, // distinct items to look up next
  })
}

/** Undo part of an import: delete these rows (only the user's own). Body: { ids } */
export async function DELETE(req: NextRequest) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const body = await req.json().catch(() => null)
  const ids = Array.isArray(body?.ids) ? body.ids.filter((id: unknown) => typeof id === 'string').slice(0, 1000) : []
  const { count } = await prisma.collectionItem.deleteMany({ where: { userId, id: { in: ids } } })
  return Response.json({ deleted: count })
}
