import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createProductSignature,
  generateProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));

vi.mock("@/lib/log-keamanan", () => ({
  catatKejadian: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    product: {
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
    },
    review: {
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import { revalidatePath } from "next/cache";
import { hapusProduk, simpanProduk, ubahProduk } from "@/app/katalog/actions";
import {
  hapusUlasan,
  simpanUlasan,
  ubahUlasan,
} from "@/app/katalog/ulasan-actions";
import { ambilSesi } from "@/lib/dal";
import { cariProduk, daftarProduk } from "@/lib/data";
import { prisma } from "@/lib/prisma";

const productIntegrityKey = generateProductIntegrityKey();
const productIntegrityTag = createProductSignature(
  serializeProductIntegrityPayload({
    name: "Produk Sintetis Uji",
    category: "RFID Solutions",
    description: "Produk sintetis untuk pengujian akses server.",
    features: ["Fitur sintetis"],
    active: true,
    image: null,
    imageAlt: null,
  }),
  productIntegrityKey,
);

const produkUji = {
  name: "Produk Sintetis Uji",
  category: "RFID Solutions",
  description: "Produk sintetis untuk pengujian akses server.",
  features: "Fitur sintetis",
  aktif: "on",
};

const ulasanUji = {
  name: "Pengunjung Uji",
  rating: "5",
  comment: "Ulasan sintetis untuk pengujian akses.",
};

function buatForm(data: Record<string, string>) {
  const formData = new FormData();
  for (const [kunci, nilai] of Object.entries(data)) {
    formData.set(kunci, nilai);
  }
  return formData;
}

function formProduk() {
  return buatForm(produkUji);
}

function formUlasan() {
  return buatForm(ulasanUji);
}

function sesiAdmin() {
  vi.mocked(ambilSesi).mockResolvedValue({
    id: "admin-uji",
    peran: "ADMIN",
    name: "Admin Uji",
    email: "admin@uji.invalid",
  });
}

function sesiPengguna(id = "pengguna-b") {
  vi.mocked(ambilSesi).mockResolvedValue({
    id,
    peran: "PENGGUNA",
    name: "Pengguna Uji",
    email: `${id}@uji.invalid`,
  });
}

describe("kontrol akses Produk dan Ulasan (Better Auth + RBAC + IDOR)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("PRODUCT_INTEGRITY_KEY", productIntegrityKey);
    vi.mocked(ambilSesi).mockResolvedValue(null);
  });

  describe("akses yang diizinkan", () => {
    it("1. publik membaca katalog dan ulasan produk", async () => {
      const produk = {
        id: 7,
        name: produkUji.name,
        category: produkUji.category,
        description: produkUji.description,
        features: ["Fitur sintetis"],
        active: true,
        image: null,
        imageAlt: null,
        integrityTag: productIntegrityTag,
      };
      vi.mocked(prisma.product.findMany).mockResolvedValue([produk] as never);
      vi.mocked(prisma.product.findFirst).mockResolvedValue({
        ...produk,
        reviews: [
          {
            id: 12,
            name: ulasanUji.name,
            rating: 5,
            comment: ulasanUji.comment,
            createdAt: new Date(),
            productId: 7,
          },
        ],
      } as never);

      expect(await daftarProduk()).toHaveLength(1);
      expect((await cariProduk(7))?.reviews).toHaveLength(1);
    });

    it("2. publik mengirim ulasan", async () => {
      vi.mocked(prisma.review.create).mockResolvedValue({ id: 12 } as never);

      const hasil = await simpanUlasan(7, {}, formUlasan());

      expect(hasil.pesan).toBe("Ulasan berhasil disimpan.");
      expect(prisma.review.create).toHaveBeenCalledOnce();
    });

    it("3. pengguna terautentikasi membuat produk dengan pemilikId dari sesi", async () => {
      sesiAdmin();
      vi.mocked(prisma.product.create).mockResolvedValue({ id: 7 } as never);

      await expect(simpanProduk({}, formProduk())).rejects.toThrow(
        "NEXT_REDIRECT:/katalog/7",
      );
      expect(prisma.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ pemilikId: "admin-uji" }),
        }),
      );
    });

    it("4. ADMIN memperbarui produk dan ulasan", async () => {
      sesiAdmin();
      vi.mocked(prisma.product.updateMany).mockResolvedValue({ count: 1 });
      vi.mocked(prisma.review.updateMany).mockResolvedValue({ count: 1 });

      const hasilProduk = await ubahProduk(7, {}, formProduk());
      const hasilUlasan = await ubahUlasan(12, 7, {}, formUlasan());

      expect(hasilProduk.pesan).toBe("Perubahan produk disimpan.");
      expect(hasilUlasan.pesan).toBe("Perubahan ulasan disimpan.");
      expect(prisma.product.updateMany).toHaveBeenCalledOnce();
      expect(prisma.review.updateMany).toHaveBeenCalledOnce();
    });

    it("5. ADMIN menghapus produk dan ulasan", async () => {
      sesiAdmin();
      vi.mocked(prisma.product.findFirst).mockResolvedValue({ id: 7 } as never);
      vi.mocked(prisma.$transaction).mockResolvedValue([] as never);
      vi.mocked(prisma.review.deleteMany).mockResolvedValue({ count: 1 });

      await expect(hapusProduk(7)).rejects.toThrow("NEXT_REDIRECT:/katalog");
      await hapusUlasan(12, 7);

      expect(prisma.$transaction).toHaveBeenCalledOnce();
      expect(prisma.review.deleteMany).toHaveBeenCalledTimes(2);
      expect(revalidatePath).toHaveBeenCalledWith("/katalog/7");
    });
  });

  describe("akses yang harus ditolak (tanpa sesi, peran salah, & IDOR)", () => {
    it("1. publik tidak dapat membuat produk", async () => {
      const hasil = await simpanProduk({}, formProduk());

      expect(hasil.pesan).toBe("Silakan masuk terlebih dahulu.");
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it("2. publik tidak dapat memperbarui produk", async () => {
      const hasil = await ubahProduk(7, {}, formProduk());

      expect(hasil.pesan).toBe("Silakan masuk terlebih dahulu.");
      expect(prisma.product.updateMany).not.toHaveBeenCalled();
    });

    it("3. publik tidak dapat menghapus produk", async () => {
      await expect(hapusProduk(7)).rejects.toThrow("NEXT_REDIRECT:/masuk");

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("4. publik tidak dapat memperbarui ulasan", async () => {
      const hasil = await ubahUlasan(12, 7, {}, formUlasan());

      expect(hasil.pesan).toBe("Silakan masuk terlebih dahulu.");
      expect(prisma.review.updateMany).not.toHaveBeenCalled();
    });

    it("5. publik tidak dapat menghapus ulasan", async () => {
      await expect(hapusUlasan(12, 7)).rejects.toThrow("NEXT_REDIRECT:/masuk");

      expect(prisma.review.deleteMany).not.toHaveBeenCalled();
    });

    it("6. PENGGUNA tidak dapat mengubah atau menghapus produk milik pengguna lain (IDOR)", async () => {
      sesiPengguna("pengguna-b");
      vi.mocked(prisma.product.updateMany).mockResolvedValue({ count: 0 });
      vi.mocked(prisma.product.findFirst).mockResolvedValue(null);

      const hasilUbah = await ubahProduk(7, {}, formProduk());
      expect(hasilUbah.pesan).toBe("Produk tidak ditemukan atau sudah dihapus.");
      expect(prisma.product.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 7, pemilikId: "pengguna-b" },
        }),
      );

      await expect(hapusProduk(7)).rejects.toThrow("NEXT_REDIRECT:/katalog");
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("7. PENGGUNA tanpa peran ADMIN tidak dapat mengubah atau menghapus ulasan", async () => {
      sesiPengguna("pengguna-b");

      const hasilUbah = await ubahUlasan(12, 7, {}, formUlasan());
      expect(hasilUbah.pesan).toBe(
        "Anda tidak memiliki izin untuk mengubah ulasan.",
      );
      expect(prisma.review.updateMany).not.toHaveBeenCalled();

      await expect(hapusUlasan(12, 7)).rejects.toThrow(
        "NEXT_REDIRECT:/katalog/7",
      );
      expect(prisma.review.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe("integritas data produk", () => {
    it("menolak record katalog dengan tag yang telah diubah", async () => {
      vi.mocked(prisma.product.findMany).mockResolvedValue(
        [
          {
            id: 7,
            name: produkUji.name,
            category: produkUji.category,
            description: produkUji.description,
            features: ["Fitur sintetis"],
            active: true,
            image: null,
            imageAlt: null,
            integrityTag: "0".repeat(64),
          },
        ] as never,
      );

      await expect(daftarProduk()).rejects.toThrow(
        "Integritas data produk gagal diverifikasi.",
      );
    });
  });
});
