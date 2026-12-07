-- Fails while any row has no owner: run scripts/claim-items.mjs on this database first.

-- AlterTable
ALTER TABLE "CollectionItem" ALTER COLUMN "userId" SET NOT NULL;

-- AlterTable
ALTER TABLE "WishlistItem" ALTER COLUMN "userId" SET NOT NULL;
