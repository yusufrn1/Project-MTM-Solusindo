import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { GET } from "@/app/api/v1/products/[id]/reviews/route";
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

describe("API GET /api/v1/products/[id]/reviews", () => {
  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji API wajib menggunakan basis data produk_test.");
    }

    await prisma.review.deleteMany();
    await prisma.product.deleteMany();

    const visual = gambarUntukKategori("POS Systems");
    const payload = {
      name: "Terminal POS Sintetis",
      category: "POS Systems",
      description: "Terminal kasir sintetis untuk pengujian endpoint ulasan produk.",
      features: ["Layar sentuh", "Printer termal"],
      active: true,
      image: visual.image,
      imageAlt: visual.imageAlt,
    };

    const integrityTag = createProductSignature(
      serializeProductIntegrityPayload(payload),
      getProductIntegrityKey(),
    );

    const product = await prisma.product.create({
      data: {
        ...payload,
        integrityTag,
      },
    });
    produkId = product.id;

    await prisma.review.create({
      data: {
        name: "Penguji Ulasan",
        rating: 5,
        comment: "Perangkat berjalan stabil saat pengujian integrasi.",
        productId: produkId,
      },
    });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("mengembalikan 200 berisi daftar ulasan dan metadata total", async () => {
    const res = await GET(
      new Request(`http://localhost:3000/api/v1/products/${produkId}/reviews`),
      buatKonteks(produkId),
    );
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].name).toBe("Penguji Ulasan");
    expect(body.data[0].rating).toBe(5);
    expect(body.meta).toEqual({ total: 1 });
  });

  it("mengembalikan 400 Problem Details untuk ID produk tidak valid", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/products/abc/reviews"),
      buatKonteks("abc"),
    );
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(400);
  });

  it("mengembalikan 404 Problem Details untuk produk yang tidak ditemukan", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/products/999999/reviews"),
      buatKonteks(999999),
    );
    const body = await res.json();

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(404);
  });
});
