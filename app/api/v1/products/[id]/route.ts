import { revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  skemaPatchProdukApi,
  skemaIdApi,
} from "@/lib/skema";
import { gambarUntukKategori } from "@/lib/data";
import { verifikasiIntegritasProduk } from "@/lib/data";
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

type Context = {
  params: Promise<{ id: string }>;
};

async function bacaId(params: Context["params"]) {
  const { id } = await params;
  return skemaIdApi.safeParse({ id });
}

function rekamanTidakAda(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  );
}

export async function GET(
  request: Request,
  { params }: Context,
) {
  const instance = new URL(request.url).pathname;
  const hasilId = await bacaId(params);

  if (!hasilId.success) {
    return problem(400, "Bad Request", "ID produk tidak valid.", instance);
  }

  try {
    const product = await prisma.product.findUnique({
      where: { id: hasilId.data.id },
    });

    if (!product) {
      return problem(404, "Not Found", "Produk tidak ditemukan.", instance);
    }

    verifikasiIntegritasProduk(product);

    const data = {
  id: product.id,
  name: product.name,
  category: product.category,
  description: product.description,
  features: product.features,
  active: product.active,
  image: product.image,
  imageAlt: product.imageAlt,
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
};

return Response.json({ data });
  } catch (error) {
    console.error("GET detail produk gagal:", error);
    return problem(
      500,
      "Internal Server Error",
      "Gagal mengambil detail produk.",
      instance,
    );
  }
}

export async function PATCH(
  request: Request,
  { params }: Context,
) {
  const instance = new URL(request.url).pathname;

  const hasilId = await bacaId(params);

  if (!hasilId.success) {
    return problem(400, "Bad Request", "ID produk tidak valid.", instance);
  }

  const body = await readJson(request);

  if (!body.success) return body.response;

  const hasil = skemaPatchProdukApi.safeParse(body.data);

  if (!hasil.success) {
    return validationProblem(hasil.error, instance);
  }

  try {
    const existing = await prisma.product.findUnique({
      where: { id: hasilId.data.id },
    });

    if (!existing) {
      return problem(404, "Not Found", "Produk tidak ditemukan.", instance);
    }

    verifikasiIntegritasProduk(existing);

    const updatedPayload = {
      name: hasil.data.name ?? existing.name,
      category: hasil.data.category ?? existing.category,
      description: hasil.data.description ?? existing.description,
      features: hasil.data.features ?? existing.features,
      active: hasil.data.active ?? existing.active,
      image:
        hasil.data.category !== undefined
          ? gambarUntukKategori(hasil.data.category).image
          : existing.image,
      imageAlt:
        hasil.data.category !== undefined
          ? gambarUntukKategori(hasil.data.category).imageAlt
          : existing.imageAlt,
    };

    const integrityTag = createProductSignature(
      serializeProductIntegrityPayload(updatedPayload),
      getProductIntegrityKey(),
    );

    const product = await prisma.product.update({
      where: { id: hasilId.data.id },
      data: { ...updatedPayload, integrityTag },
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

    return Response.json({ data: product });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return problem(409, "Conflict", "Nama produk sudah digunakan.", instance);
    }

    if (rekamanTidakAda(error)) {
      return problem(404, "Not Found", "Produk tidak ditemukan.", instance);
    }

    console.error("PATCH produk gagal:", error);
    return problem(
      500,
      "Internal Server Error",
      "Gagal memperbarui produk.",
      instance,
    );
  }
}

export async function DELETE(
  request: Request,
  { params }: Context,
) {
  const instance = new URL(request.url).pathname;

  const hasilId = await bacaId(params);

  if (!hasilId.success) {
    return problem(400, "Bad Request", "ID produk tidak valid.", instance);
  }

  try {
    const existing = await prisma.product.findUnique({
      where: { id: hasilId.data.id },
      include: { _count: { select: { reviews: true } } },
    });

    if (!existing) {
      return problem(404, "Not Found", "Produk tidak ditemukan.", instance);
    }

    verifikasiIntegritasProduk(existing);

    if (existing._count.reviews > 0) {
      return problem(
        409,
        "Conflict",
        "Produk tidak dapat dihapus karena masih memiliki ulasan.",
        instance,
      );
    }

    await prisma.product.delete({
      where: { id: hasilId.data.id },
    });

    revalidateTag("produk", "max");

    return new Response(null, { status: 204 });
  } catch (error) {
    if (rekamanTidakAda(error)) {
      return problem(404, "Not Found", "Produk tidak ditemukan.", instance);
    }

    console.error("DELETE produk gagal:", error);
    return problem(
      500,
      "Internal Server Error",
      "Gagal menghapus produk.",
      instance,
    );
  }
}
