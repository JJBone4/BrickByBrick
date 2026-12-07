-- Fuzzy name search (available on Neon and in PGlite)
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateTable
CREATE TABLE "CatalogItem" (
    "bricklinkType" TEXT NOT NULL,
    "itemNo" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "categoryName" TEXT,
    "year" INTEGER,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CatalogItem_pkey" PRIMARY KEY ("bricklinkType","itemNo")
);

-- CreateIndex
CREATE INDEX "CatalogItem_name_idx" ON "CatalogItem" USING GIN ("name" gin_trgm_ops);
