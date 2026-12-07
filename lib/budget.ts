import { AsyncLocalStorage } from 'node:async_hooks'
import { prisma } from './prisma'

// Daily call limits shared by every user (one API key each). Normal use stops `reserve` calls
// short of the provider's limit so the nightly cron can still update prices, and so a burst
// never pushes the key over the limit (BrickLink's terms allow it to revoke abusive keys).
const LIMITS = {
  bricklink: { daily: 5000, reserve: 500 },
  brickset: { daily: 100, reserve: 10 },
} as const

export type Service = keyof typeof LIMITS

export class BudgetExceededError extends Error {
  constructor(public service: Service) {
    super(`Daily ${service === 'bricklink' ? 'BrickLink' : 'Brickset'} call limit reached; resumes at midnight UTC`)
  }
}

const cronContext = new AsyncLocalStorage<true>()

/** Run `fn` with access to the reserved calls. Only the nightly cron should use this. */
export function runAsCron<T>(fn: () => Promise<T>): Promise<T> {
  return cronContext.run(true, fn)
}

/** Count one outgoing call, or throw BudgetExceededError (without counting it) if today's budget is used up. */
export async function spendCall(service: Service): Promise<void> {
  const { daily, reserve } = LIMITS[service]
  const cap = cronContext.getStore() ? daily : daily - reserve
  const day = new Date().toISOString().slice(0, 10)
  // One atomic statement, so concurrent requests can't both take the last call
  const rows = await prisma.$queryRaw<{ calls: number }[]>`
    INSERT INTO "ApiUsage" ("service", "day", "calls") VALUES (${service}, ${day}, 1)
    ON CONFLICT ("service", "day") DO UPDATE SET "calls" = "ApiUsage"."calls" + 1
    WHERE "ApiUsage"."calls" < ${cap}
    RETURNING "calls"`
  if (rows.length === 0) throw new BudgetExceededError(service)
}
