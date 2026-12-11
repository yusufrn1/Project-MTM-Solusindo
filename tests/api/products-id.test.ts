import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { DELETE, GET, PATCH } from "@/app/api/v1/products/[id]/route";
import { ambilSesi } from "@/lib/dal";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { gambarUntukKategori } from "@/lib/data";
import { prisma } from "@/lib/prisma";

function buatKonteks(id: string | number) {
  return {
    params: Promise.resolve({ id: String(id) }),
  };
}

let produkId: number;

describe("API /api/v1/products/[id] (detail, ubah, hapus)", () => {
  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji API wajib menggunakan basis data produk_test.");
    }

    vi.clearAllMocks();
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "admin-uji-crud",
      peran: "ADMIN",
      name: "Admin Uji",
      email: "admin@contoh.test",
    });
    await prisma.review.deleteMany();
    await prisma.product.deleteMany();

    const visual = gambarUntukKategori("Barcode Scanners");
    const payload = {
      name: "Scanner Barcode Uji",
      category: "Barcode Scanners",
      description: "Perangkat pemindai sintetis untuk pengujian rute dinamis.",
      features: ["Pemindaian 2D", "Koneksi USB"],
      active: true,
      image: visual.image,
      imageAlt: visual.imageAlt,
    };

    const integrityTag = createProductSignature(
      serializeProductIntegrityPayload(payload),
      getProductIntegrityKey(),
    );

    const created = await prisma.product.create({
      data: {
        ...payload,
        integrityTag,
      },
    });

    produkId = created.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET dengan id valid mengembalikan 200 beserta data produk", async () => {
    const res = await GET(
      new Request(`http://localhost:3000/api/v1/products/${produkId}`),
      buatKonteks(produkId),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.id).toBe(produkId);
    expect(body.data.name).toBe("Scanner Barcode Uji");
  });

  it("GET dengan id tidak ditemukan mengembalikan 404 Problem Details", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/products/999999"),
      buatKonteks(999999),
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("GET dengan id bukan angka positif mengembalikan 400 Problem Details", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/products/abc"),
      buatKonteks("abc"),
    );

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("PATCH valid mengembalikan 200, memperbarui data, dan memanggil revalidateTag", async () => {
    const res = await PATCH(
      new Request(`http://localhost:3000/api/v1/products/${produkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          description: "Deskripsi produk pemindai yang diperbarui saat uji.",
        }),
      }),
      buatKonteks(produkId),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.description).toBe(
      "Deskripsi produk pemindai yang diperbarui saat uji.",
    );
    expect(revalidateTag).toHaveBeenCalledWith("produk", "max");
  });

  it("PATCH dengan body kosong mengembalikan 422 Problem Details tanpa memanggil revalidateTag", async () => {
    const res = await PATCH(
      new Request(`http://localhost:3000/api/v1/products/${produkId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
      buatKonteks(produkId),
    );

    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE valid mengembalikan 204, memanggil revalidateTag, lalu GET berikutnya 404", async () => {
    const resDelete = await DELETE(
      new Request(`http://localhost:3000/api/v1/products/${produkId}`, {
        method: "DELETE",
      }),
      buatKonteks(produkId),
    );

    expect(resDelete.status).toBe(204);
    expect(revalidateTag).toHaveBeenCalledWith("produk", "max");

    const resGet = await GET(
      new Request(`http://localhost:3000/api/v1/products/${produkId}`),
      buatKonteks(produkId),
    );
    expect(resGet.status).toBe(404);
  });

  it("DELETE dengan id tidak ditemukan mengembalikan 404 Problem Details tanpa revalidateTag", async () => {
    const res = await DELETE(
      new Request("http://localhost:3000/api/v1/products/999999", {
        method: "DELETE",
      }),
      buatKonteks(999999),
    );

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
