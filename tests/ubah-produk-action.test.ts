import { generateProductIntegrityKey } from "@/lib/crypto/product-integrity";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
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
      updateMany: vi.fn(),
    },
  },
}));

import { revalidatePath } from "next/cache";
import { ubahProduk } from "@/app/katalog/actions";
import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";

describe("Server Action ubahProduk", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("PRODUCT_INTEGRITY_KEY", generateProductIntegrityKey());
  });

  it("menangani produk tidak ditemukan atau di luar cakupan pemilik", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "admin-test",
      peran: "ADMIN",
      name: "Admin Test",
      email: "admin@test.com",
    });

    vi.mocked(prisma.product.updateMany).mockResolvedValue({ count: 0 });

    const formData = new FormData();
    formData.set("name", "RFID Gateway");
    formData.set("category", "RFID Solutions");
    formData.set("description", "Perangkat pembaca RFID untuk inventaris.");
    formData.set("features", "Identifikasi barang\nDukungan inventaris");
    formData.set("aktif", "on");

    const hasil = await ubahProduk(999, {}, formData);

    expect(hasil.pesan).toBe(
      "Produk tidak ditemukan atau sudah dihapus.",
    );
    expect(prisma.product.updateMany).toHaveBeenCalledOnce();
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
