import { auth } from "@/lib/auth";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { gambarUntukKategori } from "@/lib/data";
import type { Peran } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";
import type { kategoriProduk } from "@/lib/skema";

type KategoriProduk = (typeof kategoriProduk)[number];

function pastikanDbUji() {
  const raw = process.env.DATABASE_URL ?? "";
  let dbName = "";
  try {
    dbName = new URL(raw).pathname.replace(/^\//, "");
  } catch {
    throw new Error("DATABASE_URL bukan basis data uji. Periksa .env.test.");
  }

  if (!dbName.includes("_uji")) {
    throw new Error(
      "Penolakan keamanan: bersihkanDb hanya boleh berjalan pada basis data _uji.",
    );
  }
}

export async function bersihkanDb() {
  pastikanDbUji();
  await prisma.review.deleteMany();
  await prisma.product.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.verification.deleteMany();
  await prisma.user.deleteMany();
}

export async function buatAkunUji(
  nama: string,
  peran: Peran = "PENGGUNA",
) {
  pastikanDbUji();
  const email = `${nama}@uji.local`;
  const password = process.env.SANDI_UJI ?? "SandiUjiLokal2026!";

  const hasil = await auth.api.signUpEmail({
    body: {
      name: nama,
      email,
      password,
    },
  });

  if (peran !== "PENGGUNA") {
    return prisma.user.update({
      where: { id: hasil.user.id },
      data: { role: peran },
    });
  }

  return prisma.user.findUniqueOrThrow({
    where: { id: hasil.user.id },
  });
}

export async function buatItemUji(
  pemilikId: string,
  name: string,
  category: KategoriProduk = "People Counting",
  id?: number,
) {
  pastikanDbUji();
  const visual = gambarUntukKategori(category);
  const payload = {
    name,
    category,
    description: "Data sintetis untuk pengujian otomatis Modul 12.",
    features: ["Fitur sintetis uji"],
    active: true,
    image: visual.image,
    imageAlt: visual.imageAlt,
  };

  const integrityTag = createProductSignature(
    serializeProductIntegrityPayload(payload),
    getProductIntegrityKey(),
  );

  return prisma.product.create({
    data: {
      ...(id !== undefined ? { id } : {}),
      ...payload,
      integrityTag,
      pemilikId,
    },
  });
}
