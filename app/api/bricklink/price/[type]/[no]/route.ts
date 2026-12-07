import { NextRequest } from 'next/server'
import { requireUserId } from '@/lib/session'
import { getPriceGuide, BricklinkItemType, BricklinkCondition } from '@/lib/bricklink'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ type: string; no: string }> }
) {
  // Signed-in users only, so outsiders can't spend the daily BrickLink call limit
  const userId = await requireUserId()
  if (userId instanceof Response) return userId

  const { type, no } = await params
  const condition = (req.nextUrl.searchParams.get('condition') ?? 'U') as BricklinkCondition

  try {
    const guide = await getPriceGuide(
      type.toUpperCase() as BricklinkItemType,
      no,
      condition
    )
    return Response.json(guide)
  } catch (err) {
    return Response.json({ error: String(err) }, { status: 502 })
  }
}
