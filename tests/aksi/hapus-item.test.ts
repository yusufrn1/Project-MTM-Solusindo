import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));

import { hapusItem } from "@/app/dasbor/actions";
import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { A, B, buatDataUji } from "@/tests/data-uji";

let itemId: number;

describe("Uji pemanggilan langsung Server Action hapusItem", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { itemA } = await buatDataUji();
    itemId = itemA.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each([
    {
      nama: "tanpa sesi (tamu)",
      sesi: null,
      okHarapan: false,
      pesanHarapan: "Silakan masuk terlebih dahulu.",
      sisaBaris: 1,
    },
    {
      nama: "pengguna lain B (IDOR)",
      sesi: B,
      okHarapan: false,
      pesanHarapan: "Item tidak ditemukan.",
      sisaBaris: 1,
    },
    {
      nama: "pemilik A",
      sesi: A,
      okHarapan: true,
      pesanHarapan: "Item berhasil dihapus.",
      sisaBaris: 0,
    },
  ])(
    "hapusItem oleh $nama menghasilkan ok=$okHarapan dengan sisa $sisaBaris baris",
    async ({ sesi, okHarapan, pesanHarapan, sisaBaris }) => {
      vi.mocked(ambilSesi).mockResolvedValue(sesi);

      const formData = new FormData();
      formData.set("id", String(itemId));

      const hasil = await hapusItem({}, formData);

      expect(hasil.ok).toBe(okHarapan);
      expect(hasil.pesan).toBe(pesanHarapan);

      const jumlahSisa = await prisma.product.count({ where: { id: itemId } });
      expect(jumlahSisa).toBe(sisaBaris);
    },
  );
});
