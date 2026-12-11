import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  gambarUntukKategori,
  verifikasiIntegritasProduk,
  type Produk,
} from "@/lib/data";

export async function daftarProdukPublik(): Promise<{
  products: Produk[];
  diambilPada: string;
}> {
  "use cache";
  cacheLife("hours");
  cacheTag("produk");

  const rows = await prisma.product.findMany({
    where: { active: true },
    orderBy: { id: "asc" },
  });

  const products: Produk[] = rows.map((product) => {
    verifikasiIntegritasProduk(product);
    const visual = gambarUntukKategori(product.category);

    return {
      id: product.id,
      kode: `MTM-${String(product.id).padStart(3, "0")}`,
      name: product.name,
      category: product.category,
      description: product.description,
      features: product.features,
      aktif: product.active,
      image: product.image ?? visual.image,
      imageAlt: product.imageAlt ?? visual.imageAlt,
    };
  });

  return {
    products,
    diambilPada: new Date().toISOString(),
  };
}
