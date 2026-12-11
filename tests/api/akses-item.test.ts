import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));

import { GET as getPengguna } from "@/app/api/v1/pengguna/route";
import { DELETE as deleteProduk } from "@/app/api/v1/products/[id]/route";
import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { A, ADMIN, B, buatDataUji } from "@/tests/data-uji";

let itemId: number;

describe("Uji akses tidak sah & matriks otorisasi API", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { itemA } = await buatDataUji();
    itemId = itemA.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it.each([
    { nama: "tanpa sesi (tamu)", sesi: null, statusHarapan: 401, sisaItem: 1 },
    { nama: "pengguna lain B (IDOR)", sesi: B, statusHarapan: 404, sisaItem: 1 },
    { nama: "pemilik A", sesi: A, statusHarapan: 204, sisaItem: 0 },
    { nama: "ADMIN", sesi: ADMIN, statusHarapan: 204, sisaItem: 0 },
  ])(
    "DELETE /api/v1/products/[id] untuk $nama mengembalikan $statusHarapan",
    async ({ sesi, statusHarapan, sisaItem }) => {
      vi.mocked(ambilSesi).mockResolvedValue(sesi);

      const res = await deleteProduk(
        new Request(`http://localhost:3000/api/v1/products/${itemId}`, {
          method: "DELETE",
        }),
        { params: Promise.resolve({ id: String(itemId) }) },
      );

      expect(res.status).toBe(statusHarapan);
      const jumlahSisa = await prisma.product.count({ where: { id: itemId } });
      expect(jumlahSisa).toBe(sisaItem);
    },
  );

  it.each([
    { nama: "tanpa sesi (tamu)", sesi: null, statusHarapan: 401 },
    { nama: "PENGGUNA A", sesi: A, statusHarapan: 403 },
    { nama: "ADMIN", sesi: ADMIN, statusHarapan: 200 },
  ])(
    "GET /api/v1/pengguna untuk $nama mengembalikan $statusHarapan",
    async ({ sesi, statusHarapan }) => {
      vi.mocked(ambilSesi).mockResolvedValue(sesi);

      const res = await getPengguna(
        new Request("http://localhost:3000/api/v1/pengguna"),
      );

      expect(res.status).toBe(statusHarapan);

      if (statusHarapan === 200) {
        const body = await res.json();
        expect(body.data).toHaveLength(3);
        expect(Object.keys(body.data[0]).sort()).toEqual([
          "email",
          "id",
          "name",
          "role",
        ]);
      }
    },
  );
});
