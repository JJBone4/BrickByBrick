// Assigns collection and wish list rows made before accounts existed (userId is null) to one user.
// Sign up and verify the account first, then run:
//   node scripts/claim-items.mjs you@example.com
// Uses DATABASE_URL from .env.local, falling back to .env, so check which database that points at.
import { config } from 'dotenv'
import pg from 'pg'

config({ path: ['.env.local', '.env'], quiet: true })

const email = process.argv[2]?.trim().toLowerCase()
if (!email) {
  console.error('Usage: node scripts/claim-items.mjs <email>')
  process.exit(1)
}
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set')
  process.exit(1)
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL })
await client.connect()
try {
  const host = new URL(process.env.DATABASE_URL).host
  const { rows } = await client.query('SELECT id, "emailVerified" FROM "user" WHERE lower(email) = $1', [email])
  if (rows.length === 0) throw new Error(`No account for ${email} on ${host}. Sign up first.`)
  if (!rows[0].emailVerified) throw new Error(`${email} hasn't verified their email yet.`)
  const userId = rows[0].id

  await client.query('BEGIN')
  const items = await client.query('UPDATE "CollectionItem" SET "userId" = $1 WHERE "userId" IS NULL', [userId])
  // Skip wish list rows the user has already added again under their account
  const wishes = await client.query(
    `UPDATE "WishlistItem" w SET "userId" = $1
     WHERE w."userId" IS NULL AND NOT EXISTS (
       SELECT 1 FROM "WishlistItem" o
       WHERE o."userId" = $1 AND o."itemNo" = w."itemNo" AND o."itemType" = w."itemType" AND o."condition" = w."condition"
     )`,
    [userId]
  )
  await client.query('COMMIT')
  console.log(`Gave ${email} ${items.rowCount} collection rows and ${wishes.rowCount} wish list rows on ${host}.`)
} catch (err) {
  await client.query('ROLLBACK').catch(() => {})
  console.error(err.message)
  process.exitCode = 1
} finally {
  await client.end()
}
