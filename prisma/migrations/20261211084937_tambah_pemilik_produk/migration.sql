-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "pemilikId" TEXT;

-- CreateIndex
CREATE INDEX "Product_pemilikId_idx" ON "Product"("pemilikId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_pemilikId_fkey" FOREIGN KEY ("pemilikId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
