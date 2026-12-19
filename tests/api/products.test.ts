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
import { GET, POST } from "@/app/api/v1/products/route";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { ambilSesi } from "@/lib/dal";
import { gambarUntukKategori } from "@/lib/data";
import { prisma } from "@/lib/prisma";

const BASE_URL = "http://localhost:3000/api/v1/products";

const PENGGUNA_UJI = {
  id: "user-uji-api-products",
  peran: "PENGGUNA" as const,
  name: "Pengguna API Uji",
  email: "api-products@contoh.test",
};

async function seedSatuProdukSintetis() {
  const visual = gambarUntukKategori("People Counting");
  const payload = {
    name: "Sensor Penghitung Uji",
    category: "People Counting",
    description: "Perangkat sintetis untuk pengujian otomatis API produk.",
    features: ["Penghitungan real-time", "Laporan harian otomatis"],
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
      ...payload,
      integrityTag,
      pemilikId: PENGGUNA_UJI.id,
    },
  });
}

describe("API /api/v1/products (daftar, cari & buat)", () => {
  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji API wajib menggunakan basis data produk_test.");
    }

    vi.clearAllMocks();
    vi.mocked(ambilSesi).mockResolvedValue(PENGGUNA_UJI);

    await prisma.review.deleteMany();
    await prisma.product.deleteMany();
    await prisma.user.deleteMany({
      where: { email: PENGGUNA_UJI.email },
    });
    await prisma.user.create({
      data: {
        id: PENGGUNA_UJI.id,
        name: PENGGUNA_UJI.name,
        email: PENGGUNA_UJI.email,
        role: PENGGUNA_UJI.peran,
      },
    });

    await seedSatuProdukSintetis();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET mengembalikan 200 berisi satu produk sintetis dan metadata paginasi", async () => {
    const res = await GET(new Request(BASE_URL));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].name).toBe("Sensor Penghitung Uji");
    expect(body.meta).toEqual({
      halaman: 1,
      batas: 10,
      total: 1,
      totalHalaman: 1,
    });
  });

  it("GET dengan parameter q mencari produk aktif secara aman", async () => {
    const res = await GET(new Request(`${BASE_URL}?q=Sensor`));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toHaveLength(1);
    expect(body[0].name).toBe("Sensor Penghitung Uji");
  });

  it("GET dengan parameter q melebihi 50 karakter mengembalikan 400 Problem Details", async () => {
    const res = await GET(new Request(`${BASE_URL}?q=${"a".repeat(51)}`));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(400);
  });

  it("GET dengan parameter kueri tidak valid mengembalikan 400 Problem Details", async () => {
    const res = await GET(new Request(`${BASE_URL}?batas=500`));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(400);
  });

  it("POST tanpa sesi mengembalikan 401 Problem Details tanpa membuat data", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const res = await POST(
      new Request(BASE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "RFID Reader Tanpa Sesi",
          category: "RFID Solutions",
          description: "Perangkat RFID sintetis yang seharusnya ditolak tanpa sesi.",
          features: ["Jangkauan luas"],
          active: true,
        }),
      }),
    );

    const body = await res.json();

    expect(res.status).toBe(401);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(body.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(await prisma.product.count()).toBe(1);
  });

  it("POST valid dengan sesi mengembalikan 201, Location header, pemilikId dari sesi, dan revalidateTag", async () => {
    const res = await POST(
      new Request(BASE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "RFID Reader Sintetis",
          category: "RFID Solutions",
          description: "Perangkat RFID sintetis untuk pengujian pembuatan produk.",
          features: ["Jangkauan luas", "Tahan debu"],
          active: true,
        }),
      }),
    );

    const body = await res.json();

    expect(res.status).toBe(201);
    expect(body.data.id).toBeTypeOf("number");
    expect(res.headers.get("location")).toBe(`/api/v1/products/${body.data.id}`);
    expect(revalidateTag).toHaveBeenCalledWith("produk", "max");

    const tersimpan = await prisma.product.findUnique({
      where: { id: body.data.id },
      select: { pemilikId: true },
    });
    expect(tersimpan?.pemilikId).toBe(PENGGUNA_UJI.id);
  });

  it.each([
    {
      nama: "JSON rusak",
      rawBody: "{json-tidak-valid",
      expectedStatus: 400,
    },
    {
      nama: "field wajib kosong",
      rawBody: JSON.stringify({
        name: "",
        category: "RFID Solutions",
        description: "Deskripsi cukup panjang untuk pengujian validasi.",
        features: ["Fitur uji"],
      }),
      expectedStatus: 422,
    },
    {
      nama: "nilai kategori di luar enum",
      rawBody: JSON.stringify({
        name: "Produk Kategori Salah",
        category: "Kategori Tidak Valid",
        description: "Deskripsi cukup panjang untuk pengujian enum kategori.",
        features: ["Fitur uji"],
      }),
      expectedStatus: 422,
    },
    {
      nama: "nama produk duplikat",
      rawBody: JSON.stringify({
        name: "Sensor Penghitung Uji",
        category: "People Counting",
        description: "Deskripsi cukup panjang untuk pengujian konflik nama.",
        features: ["Fitur uji"],
      }),
      expectedStatus: 409,
    },
  ])(
    "POST galat ($nama) mengembalikan $expectedStatus Problem Details tanpa memanggil revalidateTag",
    async ({ rawBody, expectedStatus }) => {
      const res = await POST(
        new Request(BASE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: rawBody,
        }),
      );

      const body = await res.json();

      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get("content-type")).toContain(
        "application/problem+json",
      );
      expect(body.status).toBe(expectedStatus);
      expect(revalidateTag).not.toHaveBeenCalled();
    },
  );
});
