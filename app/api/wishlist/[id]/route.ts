import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUserId } from '@/lib/session'

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const { id } = await params
  const { maxPrice } = await req.json()
  const { count } = await prisma.wishlistItem.updateMany({
    where: { id, userId },
    data: { maxPrice: maxPrice === '' || maxPrice == null ? null : Number(maxPrice) },
  })
  if (count === 0) return Response.json({ error: 'Item not found' }, { status: 404 })
  return Response.json(await prisma.wishlistItem.findUnique({ where: { id } }))
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const { id } = await params
  const { count } = await prisma.wishlistItem.deleteMany({ where: { id, userId } })
  if (count === 0) return Response.json({ error: 'Item not found' }, { status: 404 })
  return new Response(null, { status: 204 })
}
