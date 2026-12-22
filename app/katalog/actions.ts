"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { ambilSesi } from "@/lib/dal";
import { gambarUntukKategori } from "@/lib/data";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { catatKejadian } from "@/lib/log-keamanan";
import { boleh, cakupanItem } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";
import { skemaProduk, type MasukanProduk } from "@/lib/skema";
import type { StatusForm } from "@/lib/status-form";

function masukanFormProduk(formData: FormData) {
  const masukan: Record<string, FormDataEntryValue | null> = {
    name: formData.get("name"),
    category: formData.get("category"),
    description: formData.get("description"),
    features: formData.get("features"),
  };
  if (formData.has("aktif")) {
    masukan.aktif = formData.get("aktif");
  }
  return masukan;
}

function nilaiForm(formData: FormData): Record<string, string> {
  const entries = Object.fromEntries(formData.entries());
  return {
    name: String(entries.name ?? ""),
    category: String(entries.category ?? ""),
    description: String(entries.description ?? ""),
    features: String(entries.features ?? ""),
    aktif: String(entries.aktif ?? ""),
  };
}

function dataProduk(masukan: MasukanProduk) {
  const payload = {
    name: masukan.name,
    category: masukan.category,
    description: masukan.description,
    features: masukan.features,
    active: masukan.aktif,
    ...gambarUntukKategori(masukan.category),
  };

  const integrityTag = createProductSignature(
    serializeProductIntegrityPayload(payload),
    getProductIntegrityKey(),
  );

  return { ...payload, integrityTag };
}

function galatDikenal(error: unknown): error is Prisma.PrismaClientKnownRequestError {
  return error instanceof Prisma.PrismaClientKnownRequestError;
}

export async function simpanProduk(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return { pesan: "Silakan masuk terlebih dahulu." };
  }

  if (!boleh(pengguna, "item:buat")) {
    catatKejadian("akses_ditolak", {
      userId: pengguna.id,
      rute: "action:simpanProduk",
    });
    return { pesan: "Anda tidak memiliki izin untuk membuat produk." };
  }

  const nilai = nilaiForm(formData);
  const hasil = skemaProduk.safeParse(masukanFormProduk(formData));

  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      pesan: "Periksa kembali isian formulir.",
      nilai,
    };
  }

  let productId: number;
  try {
    const product = await prisma.product.create({
      data: {
        ...dataProduk(hasil.data),
        pemilikId: pengguna.id,
      },
    });
    productId = product.id;
  } catch (error) {
    if (galatDikenal(error) && error.code === "P2002") {
      return { galat: { name: ["Nama produk sudah digunakan."] }, nilai };
    }
    console.error("simpanProduk gagal:", error);
    return { pesan: "Produk gagal disimpan. Coba lagi.", nilai };
  }

  revalidatePath("/katalog");
  revalidatePath("/dasbor");
  revalidateTag("produk", "max");
  redirect(`/katalog/${productId}`);
}

export async function ubahProduk(
  id: number,
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return { pesan: "Silakan masuk terlebih dahulu." };
  }

  const nilai = nilaiForm(formData);
  const hasil = skemaProduk.safeParse(masukanFormProduk(formData));
  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      pesan: "Periksa kembali isian formulir.",
      nilai,
    };
  }

  try {
    const { count } = await prisma.product.updateMany({
      where: { id, ...cakupanItem(pengguna) },
      data: dataProduk(hasil.data),
    });

    if (count === 0) {
      catatKejadian("akses_ditolak", {
        userId: pengguna.id,
        itemId: id,
        rute: "action:ubahProduk",
      });
      return { pesan: "Produk tidak ditemukan atau sudah dihapus.", nilai };
    }
  } catch (error) {
    if (galatDikenal(error)) {
      if (error.code === "P2002") {
        return { galat: { name: ["Nama produk sudah digunakan."] }, nilai };
      }
      if (error.code === "P2025") {
        return { pesan: "Produk tidak ditemukan atau sudah dihapus.", nilai };
      }
    }
    console.error("ubahProduk gagal:", error);
    return { pesan: "Produk gagal diperbarui. Coba lagi.", nilai };
  }

  revalidatePath("/katalog");
  revalidatePath(`/katalog/${id}`);
  revalidatePath("/dasbor");
  revalidateTag("produk", "max");
  return { pesan: "Perubahan produk disimpan." };
}

export async function hapusProduk(id: number) {
  const pengguna = await ambilSesi();
  if (!pengguna) redirect("/masuk");

  const milik = await prisma.product.findFirst({
    where: { id, ...cakupanItem(pengguna) },
    select: { id: true },
  });

  if (!milik) {
    catatKejadian("akses_ditolak", {
      userId: pengguna.id,
      itemId: id,
      rute: "action:hapusProduk",
    });
    redirect("/katalog");
  }

  let tidakDitemukan = false;
  try {
    await prisma.$transaction([
      prisma.review.deleteMany({ where: { productId: id } }),
      prisma.product.delete({ where: { id } }),
    ]);
  } catch (error) {
    if (galatDikenal(error) && error.code === "P2025") {
      tidakDitemukan = true;
    } else {
      throw error;
    }
  }

  if (tidakDitemukan) redirect("/katalog");
  revalidatePath("/katalog");
  revalidatePath("/dasbor");
  revalidateTag("produk", "max");
  redirect("/katalog");
}