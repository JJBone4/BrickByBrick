import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'

const db = new PGlite('./local.db', { extensions: { pg_trgm } })

await db.exec(`
  CREATE TABLE IF NOT EXISTS "CollectionItem" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "purchasePrice" DOUBLE PRECISION,
    "purchaseDate" TIMESTAMP,
    "notes" TEXT,
    "conditionTags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CollectionItem_pkey" PRIMARY KEY ("id")
  );

  CREATE TABLE IF NOT EXISTS "PriceSnapshot" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "avgPrice" DOUBLE PRECISION NOT NULL,
    "minPrice" DOUBLE PRECISION NOT NULL,
    "maxPrice" DOUBLE PRECISION NOT NULL,
    "qtySold" INTEGER NOT NULL,
    "totalLots" INTEGER NOT NULL,
    "capturedAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceSnapshot_pkey" PRIMARY KEY ("id")
  );

  CREATE TABLE IF NOT EXISTS "CachedItem" (
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imageUrl" TEXT,
    "categoryName" TEXT,
    "lastFetched" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retired" BOOLEAN,
    "retiredCheckedAt" TIMESTAMP,
    CONSTRAINT "CachedItem_pkey" PRIMARY KEY ("itemNo","itemType")
  );

  CREATE TABLE IF NOT EXISTS "PriceSale" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "unitPrice" DOUBLE PRECISION NOT NULL,
    "quantity" INTEGER NOT NULL,
    "dateOrdered" TIMESTAMP NOT NULL,
    "sellerCountry" TEXT,
    "buyerCountry" TEXT,
    "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceSale_pkey" PRIMARY KEY ("id")
  );

  CREATE UNIQUE INDEX IF NOT EXISTS "PriceSale_itemNo_itemType_condition_dateOrdered_unitPrice_quantity_key"
    ON "PriceSale"("itemNo", "itemType", "condition", "dateOrdered", "unitPrice", "quantity");

  CREATE INDEX IF NOT EXISTS "PriceSale_itemNo_itemType_condition_dateOrdered_idx"
    ON "PriceSale"("itemNo", "itemType", "condition", "dateOrdered");

  CREATE TABLE IF NOT EXISTS "WishlistItem" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "maxPrice" DOUBLE PRECISION,
    "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
  );

  CREATE UNIQUE INDEX IF NOT EXISTS "WishlistItem_itemNo_itemType_condition_key"
    ON "WishlistItem"("itemNo", "itemType", "condition");

  -- Added after the table was first created, so existing local databases need the column too
  ALTER TABLE "CollectionItem" ADD COLUMN IF NOT EXISTS "name" TEXT;
  ALTER TABLE "CachedItem" ADD COLUMN IF NOT EXISTS "bricklinkType" TEXT;

  CREATE INDEX IF NOT EXISTS "CollectionItem_itemNo_itemType_idx"
    ON "CollectionItem"("itemNo", "itemType");

  CREATE INDEX IF NOT EXISTS "PriceSnapshot_idx"
    ON "PriceSnapshot"("itemNo", "itemType", "condition", "capturedAt");
`)

// Everything above matches the 0_init migration. Later schema changes live in prisma/migrations,
// so apply any of those this database hasn't had yet, in order.
await db.exec(`CREATE TABLE IF NOT EXISTS "_local_migrations" ("name" TEXT PRIMARY KEY)`)
const applied = new Set((await db.query(`SELECT "name" FROM "_local_migrations"`)).rows.map((r) => r.name))
const migrationsDir = new URL('../prisma/migrations/', import.meta.url)
const pending = readdirSync(migrationsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== '0_init' && !applied.has(d.name))
  .map((d) => d.name)
  .sort()
for (const name of pending) {
  await db.exec(readFileSync(new URL(`${name}/migration.sql`, migrationsDir), 'utf8'))
  await db.query(`INSERT INTO "_local_migrations" ("name") VALUES ($1)`, [name])
  console.log(`Applied migration ${name}`)
}

await db.close()
console.log('Local database created at ./local.db')
