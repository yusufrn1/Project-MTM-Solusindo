"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { ambilSesi } from "@/lib/dal";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";
import { boleh } from "@/lib/otorisasi";
import { skemaIdApi, skemaProduk } from "@/lib/skema";
import type { StatusForm } from "@/lib/status-form";

export type StatusHapusItem = {
  ok?: boolean;
  pesan?: string;
};

function nilaiFormProduk(formData: FormData): Record<string, string> {
  const entries = Object.fromEntries(formData.entries());
  return {
    name: String(entries.name ?? ""),
    category: String(entries.category ?? ""),
    description: String(entries.description ?? ""),
    features: String(entries.features ?? ""),
    aktif: String(entries.aktif ?? ""),
  };
}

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

export async function buatItem(
  _sebelumnya: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return { pesan: "Silakan masuk terlebih dahulu." };
  }

  if (!boleh(pengguna, "item:buat")) {
    return { pesan: "Anda tidak memiliki izin untuk membuat item." };
  }

  const nilai = nilaiFormProduk(formData);
  const hasil = skemaProduk.safeParse(masukanFormProduk(formData));

  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      pesan: "Periksa kembali isian formulir.",
      nilai,
    };
  }

  try {
    await buatItemMilik(pengguna, hasil.data);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return {
        galat: { name: ["Nama produk sudah digunakan."] },
        pesan: "Nama produk sudah digunakan.",
        nilai,
      };
    }

    console.error("buatItem gagal:", error);
    return { pesan: "Item gagal disimpan. Coba lagi.", nilai };
  }

  revalidatePath("/dasbor");
  revalidatePath("/katalog");
  revalidateTag("produk", "max");
  return { pesan: "Item berhasil ditambahkan." };
}

export async function hapusItem(
  _sebelumnya: StatusHapusItem,
  formData: FormData,
): Promise<StatusHapusItem> {
  const pengguna = await ambilSesi();
  if (!pengguna) {
    return { ok: false, pesan: "Silakan masuk terlebih dahulu." };
  }

  const hasilId = skemaIdApi.safeParse({
    id: formData.get("id"),
  });

  if (!hasilId.success) {
    return { ok: false, pesan: "ID item tidak valid." };
  }

  try {
    const terhapus = await hapusItemMilik(pengguna, hasilId.data.id);
    if (!terhapus) {
      return { ok: false, pesan: "Item tidak ditemukan." };
    }
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return {
        ok: false,
        pesan: "Item tidak dapat dihapus karena masih memiliki ulasan.",
      };
    }
    console.error("hapusItem gagal:", error);
    return { ok: false, pesan: "Gagal menghapus item." };
  }

  revalidatePath("/dasbor");
  revalidatePath("/katalog");
  revalidateTag("produk", "max");
  return { ok: true, pesan: "Item berhasil dihapus." };
}
