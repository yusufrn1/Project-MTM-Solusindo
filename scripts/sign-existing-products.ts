import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "../lib/crypto/product-integrity";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL belum diatur pada environment lokal.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main() {
  const key = getProductIntegrityKey();
  const products = await prisma.product.findMany();

  await prisma.$transaction(
    products.map((product) =>
      prisma.product.update({
        where: { id: product.id },
        data: {
          integrityTag: createProductSignature(
            serializeProductIntegrityPayload(product),
            key,
          ),
        },
      }),
    ),
  );

  console.log(`Backfill integritas selesai: ${products.length} produk ditandatangani.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
