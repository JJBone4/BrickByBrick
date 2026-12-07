-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "CollectionItem" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "name" TEXT,
    "condition" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "purchasePrice" DOUBLE PRECISION,
    "purchaseDate" TIMESTAMP(3),
    "notes" TEXT,
    "conditionTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceSnapshot" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "avgPrice" DOUBLE PRECISION NOT NULL,
    "minPrice" DOUBLE PRECISION NOT NULL,
    "maxPrice" DOUBLE PRECISION NOT NULL,
    "qtySold" INTEGER NOT NULL,
    "totalLots" INTEGER NOT NULL,
    "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CachedItem" (
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imageUrl" TEXT,
    "categoryName" TEXT,
    "lastFetched" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "bricklinkType" TEXT,
    "retired" BOOLEAN,
    "retiredCheckedAt" TIMESTAMP(3),

    CONSTRAINT "CachedItem_pkey" PRIMARY KEY ("itemNo","itemType")
);

-- CreateTable
CREATE TABLE "PriceSale" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "unitPrice" DOUBLE PRECISION NOT NULL,
    "quantity" INTEGER NOT NULL,
    "dateOrdered" TIMESTAMP(3) NOT NULL,
    "sellerCountry" TEXT,
    "buyerCountry" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceSale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WishlistItem" (
    "id" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "condition" TEXT NOT NULL,
    "maxPrice" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CollectionItem_itemNo_itemType_idx" ON "CollectionItem"("itemNo", "itemType");

-- CreateIndex
CREATE INDEX "PriceSnapshot_itemNo_itemType_condition_capturedAt_idx" ON "PriceSnapshot"("itemNo", "itemType", "condition", "capturedAt");

-- CreateIndex
CREATE INDEX "PriceSale_itemNo_itemType_condition_dateOrdered_idx" ON "PriceSale"("itemNo", "itemType", "condition", "dateOrdered");

-- CreateIndex
CREATE UNIQUE INDEX "PriceSale_itemNo_itemType_condition_dateOrdered_unitPrice_q_key" ON "PriceSale"("itemNo", "itemType", "condition", "dateOrdered", "unitPrice", "quantity");

-- CreateIndex
CREATE UNIQUE INDEX "WishlistItem_itemNo_itemType_condition_key" ON "WishlistItem"("itemNo", "itemType", "condition");
