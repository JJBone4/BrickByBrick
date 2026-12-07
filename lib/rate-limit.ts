import { prisma } from './prisma'
import { BudgetExceededError } from './budget'

// Per-user limits, counted in fixed windows (e.g. 10:00–11:00), on actions that spend BrickLink calls
export const LIMITS = {
  lookup: { max: 60, windowSeconds: 60 * 60, label: '60 item lookups per hour' }, // add form looks IDs up as you type
  add: { max: 200, windowSeconds: 24 * 60 * 60, label: '200 items added per day' }, // collection + wish list together
  refresh: { max: 1, windowSeconds: 15 * 60, label: 'one price refresh every 15 minutes' },
  // Name search is answered from our own catalog copy; this only stops someone scraping it
  search: { max: 600, windowSeconds: 60 * 60, label: '600 searches per hour' },
  import: { max: 5, windowSeconds: 24 * 60 * 60, label: '5 CSV imports per day' },
  // Catalog + price lookups for imported items, counted per item
  importLookup: { max: 600, windowSeconds: 24 * 60 * 60, label: '600 imported items looked up per day' },
} as const

function waitText(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`
  if (seconds < 90 * 60) return `${Math.ceil(seconds / 60)} minutes`
  return `${Math.ceil(seconds / 3600)} hours`
}

/**
 * Count one use of `action` for this user. Returns null if allowed, or a 429 response to return as-is.
 *
 *   const limited = await rateLimit(userId, 'add')
 *   if (limited) return limited
 */
export async function rateLimit(userId: string, action: keyof typeof LIMITS): Promise<Response | null> {
  const { max, windowSeconds, label } = LIMITS[action]
  const windowMs = windowSeconds * 1000
  const now = Date.now()
  const start = Math.floor(now / windowMs) * windowMs
  const expiresAt = new Date(start + windowMs)

  const { count } = await prisma.userRateLimit.upsert({
    where: { key: `${action}:${userId}:${start}` },
    create: { key: `${action}:${userId}:${start}`, count: 1, expiresAt },
    update: { count: { increment: 1 } },
    select: { count: true },
  })
  // Old windows are never read again; clear them out now and then
  if (Math.random() < 0.01) prisma.userRateLimit.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {})

  if (count <= max) return null
  const retryAfter = Math.ceil((expiresAt.getTime() - now) / 1000)
  return Response.json(
    { error: `Limit reached (${label}). Try again in ${waitText(retryAfter)}.` },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  )
}

/** 503 response for when today's shared BrickLink/Brickset budget is used up. */
export function budgetResponse(err: BudgetExceededError): Response {
  return Response.json(
    { error: 'Price lookups are paused for today (daily BrickLink limit reached). They resume at midnight UTC.', paused: true, service: err.service },
    { status: 503 }
  )
}
