import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { gambarUntukKategori } from "@/lib/data";
import type { SesiPengguna } from "@/lib/dal";
import { prisma } from "@/lib/prisma";

export const A: SesiPengguna = {
  id: "user-uji-a",
  peran: "PENGGUNA",
  name: "Pengguna A",
  email: "a@contoh.test",
};

export const B: SesiPengguna = {
  id: "user-uji-b",
  peran: "PENGGUNA",
  name: "Pengguna B",
  email: "b@contoh.test",
};

export const ADMIN: SesiPengguna = {
  id: "user-uji-admin",
  peran: "ADMIN",
  name: "Admin Uji",
  email: "admin@contoh.test",
};

export async function buatDataUji() {
  if (
    !process.env.DATABASE_URL?.includes("_uji") &&
    !process.env.DATABASE_URL?.includes("produk_test")
  ) {
    throw new Error("Uji otorisasi wajib menggunakan basis data uji (_uji).");
  }

  await prisma.review.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany({
    where: {
      email: { endsWith: "@contoh.test" },
    },
  });

  await prisma.user.createMany({
    data: [
      { id: A.id, name: A.name, email: A.email, role: A.peran },
      { id: B.id, name: B.name, email: B.email, role: B.peran },
      { id: ADMIN.id, name: ADMIN.name, email: ADMIN.email, role: ADMIN.peran },
    ],
  });

  const visual = gambarUntukKategori("RFID Solutions");
  const payload = {
    name: "Item Milik Pengguna A",
    category: "RFID Solutions",
    description: "Produk sintetis milik Pengguna A untuk pengujian otorisasi IDOR.",
    features: ["Pelacakan UHF", "Koneksi Ethernet"],
    active: true,
    image: visual.image,
    imageAlt: visual.imageAlt,
  };

  const integrityTag = createProductSignature(
    serializeProductIntegrityPayload(payload),
    getProductIntegrityKey(),
  );

  const itemA = await prisma.product.create({
    data: {
      ...payload,
      integrityTag,
      pemilikId: A.id,
    },
  });

  return { itemA };
}
