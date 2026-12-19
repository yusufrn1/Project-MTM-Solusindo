import "server-only";
import { prisma } from "@/lib/prisma";

// AMAN: query builder selalu mengirim nilai sebagai parameter
export async function cariItem(q: string) {
  return prisma.product.findMany({
    where: {
      active: true,
      name: { contains: q, mode: "insensitive" },
    },
    select: {
      id: true,
      name: true,
      category: true,
      active: true,
    },
    take: 50,
  });
}

// AMAN juga: ${pola} menjadi parameter prepared statement
export async function cariItemRaw(q: string) {
  const pola = `%${q}%`;
  return prisma.$queryRaw<
    { id: number; name: string; category: string; active: boolean }[]
  >`
    SELECT id, name, category, active FROM "Product"
    WHERE active = true AND name ILIKE ${pola}
    LIMIT 50`;
}
