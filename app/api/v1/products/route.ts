import { revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { cariItem } from "@/lib/dal/item";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";
import {
  skemaProdukApi,
  skemaQueryProdukApi,
} from "@/lib/skema";
import { gambarUntukKategori } from "@/lib/data";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import {
  problem,
  readJson,
  validationProblem,
} from "@/lib/api/problem";
import { z } from "zod";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const instance = url.pathname;

  const qRaw = url.searchParams.get("q");
  if (qRaw !== null) {
    const skemaQ = z.string().trim().max(50);
    const hasilQ = skemaQ.safeParse(qRaw);
    if (!hasilQ.success) {
      return problem(
        400,
        "Bad Request",
        "Parameter pencarian q maksimal 50 karakter.",
        instance,
      );
    }
    const hasil = await cariItem(hasilQ.data);
    return Response.json(hasil);
  }

  const query = skemaQueryProdukApi.safeParse({
    halaman: url.searchParams.get("halaman") ?? undefined,
    batas: url.searchParams.get("batas") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    active: url.searchParams.get("active") ?? undefined,
  });

  if (!query.success) {
    return problem(
      400,
      "Bad Request",
      "Parameter kueri tidak valid.",
      instance,
      { errors: z.flattenError(query.error).fieldErrors },
    );
  }

  const { halaman, batas, category, active } = query.data;

  const where: Prisma.ProductWhereInput = {
    ...(category ? { category } : {}),
    ...(active !== undefined ? { active } : {}),
  };

  const [total, products] = await prisma.$transaction([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (halaman - 1) * batas,
      take: batas,
      select: {
        id: true,
        name: true,
        category: true,
        description: true,
        features: true,
        active: true,
        image: true,
        imageAlt: true,
        createdAt: true,
        updatedAt: true,
      },
    }),
  ]);

  return Response.json({
    data: products,
    meta: {
      halaman,
      batas,
      total,
      totalHalaman: Math.ceil(total / batas),
    },
  });
}

export async function POST(request: Request) {
  const instance = new URL(request.url).pathname;

  const pengguna = await ambilSesi();
  if (!pengguna) {
    return problem(
      401,
      "Unauthorized",
      "Autentikasi diperlukan untuk membuat produk.",
      instance,
    );
  }

  if (!boleh(pengguna, "item:buat")) {
    return problem(
      403,
      "Forbidden",
      "Anda tidak memiliki izin untuk membuat produk.",
      instance,
    );
  }

  const body = await readJson(request);

  if (!body.success) {
    return body.response;
  }

  const hasil = skemaProdukApi.safeParse(body.data);

  if (!hasil.success) {
    return validationProblem(hasil.error, instance);
  }

  const visual = gambarUntukKategori(hasil.data.category);

  const payload = {
    name: hasil.data.name,
    category: hasil.data.category,
    description: hasil.data.description,
    features: hasil.data.features,
    active: hasil.data.active ?? true,
    image: visual.image,
    imageAlt: visual.imageAlt,
  };

  const integrityTag = createProductSignature(
    serializeProductIntegrityPayload(payload),
    getProductIntegrityKey(),
  );

  try {
    const product = await prisma.product.create({
      data: {
        ...payload,
        integrityTag,
        pemilikId: pengguna.id,
      },
      select: {
        id: true,
        name: true,
        category: true,
        description: true,
        features: true,
        active: true,
        image: true,
        imageAlt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    revalidateTag("produk", "max");

    return Response.json(
      { data: product },
      {
        status: 201,
        headers: {
          Location: `/api/v1/products/${product.id}`,
        },
      },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return problem(
        409,
        "Conflict",
        "Nama produk sudah digunakan.",
        instance,
      );
    }

    console.error("POST /api/v1/products gagal:", error);

    return problem(
      500,
      "Internal Server Error",
      "Terjadi kesalahan saat menyimpan produk.",
      instance,
    );
  }
}
