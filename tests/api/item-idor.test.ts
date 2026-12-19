import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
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
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

import { PATCH } from "@/app/api/v1/products/[id]/route";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { ambilSesi } from "@/lib/dal";
import { catatKejadian } from "@/lib/log-keamanan";
import { prisma } from "@/lib/prisma";

function buatProdukMilikAni() {
  const payload = {
    name: "Panel Sensor Lab Ani",
    category: "People Counting",
    description: "Perangkat sensor sintetis milik Ani untuk uji IDOR.",
    features: ["Sensor optik"],
    active: true,
    image: "/images/people-counting-context.jpg",
    imageAlt: "Ilustrasi people counting",
  };
  const integrityTag = createProductSignature(
    serializeProductIntegrityPayload(payload),
    getProductIntegrityKey(),
  );
  return {
    id: 1,
    ...payload,
    integrityTag,
    pemilikId: "u-ani",
    createdAt: new Date("2026-12-15T00:00:00.000Z"),
    updatedAt: new Date("2026-12-15T00:00:00.000Z"),
  };
}

const ubah = (id: string) =>
  PATCH(
    new Request(`http://localhost:3000/api/v1/products/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Judul Baru Uji" }),
    }),
    { params: Promise.resolve({ id }) },
  );

describe("PATCH /api/v1/products/[id] (uji regresi IDOR & cakupan ADMIN)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.product.findUnique).mockResolvedValue(
      buatProdukMilikAni() as never,
    );
  });

  it("tanpa sesi menghasilkan 401", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const res = await ubah("1");

    expect(res.status).toBe(401);
    expect(prisma.product.updateMany).not.toHaveBeenCalled();
  });

  it("Budi (PENGGUNA) tidak dapat mengubah item milik Ani (IDOR) -> 404", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-budi",
      peran: "PENGGUNA",
      name: "Budi Lab",
      email: "budi@contoh.test",
    });
    vi.mocked(prisma.product.updateMany).mockResolvedValue({ count: 0 });

    const res = await ubah("1");

    expect(res.status).toBe(404);
    expect(prisma.product.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1, pemilikId: "u-budi" },
      }),
    );
    expect(catatKejadian).toHaveBeenCalledWith(
      "akses_ditolak",
      expect.objectContaining({
        userId: "u-budi",
        itemId: 1,
        rute: "PATCH /api/v1/products/[id]",
      }),
    );
  });

  it("ADMIN dapat mengubah item milik Ani -> 200 tanpa pembatasan pemilikId", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-admin",
      peran: "ADMIN",
      name: "Admin Lab",
      email: "admin@contoh.test",
    });
    vi.mocked(prisma.product.updateMany).mockResolvedValue({ count: 1 });

    const res = await ubah("1");

    expect(res.status).toBe(200);
    expect(prisma.product.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
      }),
    );
    const arg = vi.mocked(prisma.product.updateMany).mock.calls[0]?.[0];
    expect(arg?.where).not.toHaveProperty("pemilikId");
  });
});
