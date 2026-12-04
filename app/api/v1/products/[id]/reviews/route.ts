import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { skemaIdApi } from "@/lib/skema";
import { problem } from "@/lib/api/problem";

type Context = {
  params: Promise<{ id: string }>;
};

export async function GET(
  request: NextRequest,
  { params }: Context,
) {
  const instance = request.nextUrl.pathname;
  const { id } = await params;
  const hasilId = skemaIdApi.safeParse({ id });

  if (!hasilId.success) {
    return problem(400, "Bad Request", "ID produk tidak valid.", instance);
  }

  try {
    const product = await prisma.product.findUnique({
      where: { id: hasilId.data.id },
      select: { id: true },
    });

    if (!product) {
      return problem(404, "Not Found", "Produk tidak ditemukan.", instance);
    }

    const reviews = await prisma.review.findMany({
      where: { productId: hasilId.data.id },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        rating: true,
        comment: true,
        createdAt: true,
      },
    });

    return Response.json({
      data: reviews,
      meta: {
        total: reviews.length,
      },
    });
  } catch (error) {
    console.error("GET ulasan produk gagal:", error);

    return problem(
      500,
      "Internal Server Error",
      "Gagal mengambil daftar ulasan.",
      instance,
    );
  }
}
