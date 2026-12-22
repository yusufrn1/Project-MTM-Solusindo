import "server-only";

import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { gambarUntukKategori } from "@/lib/data";
import { cakupanItem, type Pengguna } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";
import type { MasukanProduk } from "@/lib/skema";

export async function daftarItemMilik(pengguna: Pengguna) {
  return prisma.product.findMany({
    where: cakupanItem(pengguna),
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      category: true,
      description: true,
      features: true,
      active: true,
      pemilikId: true,
      createdAt: true,
      pemilik: {
        select: {
          name: true,
          email: true,
        },
      },
    },
  });
}

export async function ambilItemMilik(pengguna: Pengguna, id: number) {
  return prisma.product.findFirst({
    where: {
      id,
      ...cakupanItem(pengguna),
    },
    select: {
      id: true,
      name: true,
      category: true,
      description: true,
      features: true,
      active: true,
      pemilikId: true,
      createdAt: true,
    },
  });
}

export async function buatItemMilik(
  pengguna: Pengguna,
  data: MasukanProduk,
) {
  const visual = gambarUntukKategori(data.category);
  const payload = {
    name: data.name,
    category: data.category,
    description: data.description,
    features: data.features,
    active: data.aktif,
    image: visual.image,
    imageAlt: visual.imageAlt,
  };

  const integrityTag = createProductSignature(
    serializeProductIntegrityPayload(payload),
    getProductIntegrityKey(),
  );

  return prisma.product.create({
    data: {
      ...payload,
      integrityTag,
      pemilikId: pengguna.id,
    },
    select: {
      id: true,
      name: true,
      category: true,
      description: true,
      features: true,
      active: true,
      pemilikId: true,
      createdAt: true,
    },
  });
}

export async function hapusItemMilik(
  pengguna: Pengguna,
  id: number,
): Promise<boolean> {
  const hasil = await prisma.product.deleteMany({
    where: {
      id,
      ...cakupanItem(pengguna),
    },
  });

  return hasil.count > 0;
}
