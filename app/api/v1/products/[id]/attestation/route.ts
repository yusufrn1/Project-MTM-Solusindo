import { z } from "zod";
import { problem, readJson, validationProblem } from "@/lib/api/problem";
import { getServerKeyRing } from "@/lib/crypto/key-management";
import {
  signProductAttestation,
  verifyProductAttestation,
  type SignedProductAttestation,
} from "@/lib/crypto/product-attestation";
import { verifikasiIntegritasProduk } from "@/lib/data";
import { prisma } from "@/lib/prisma";
import { skemaIdApi } from "@/lib/skema";

type Context = {
  params: Promise<{ id: string }>;
};

const SkemaVerifikasiAttestation = z
  .object({
    algorithm: z.string(),
    keyId: z.string().min(1),
    publicKeyFingerprint: z.string().min(1),
    signature: z.string().min(1),
    payload: z.object({
      version: z.literal("1.0"),
      issuer: z.literal("MTM Solusindo"),
      productId: z.number().int().positive(),
      kode: z.string().min(1),
      name: z.string().min(1),
      category: z.string().min(1),
      description: z.string().min(1),
      features: z.array(z.string()),
      active: z.boolean(),
      issuedAt: z.string().min(1),
    }),
  })
  .strict();

/**
 * GET /api/v1/products/[id]/attestation
 * Alur utama kriptografi kunci publik:
 * 1) Mengambil produk dari PostgreSQL
 * 2) Memverifikasi integritas internal HMAC-SHA-256 (fail-closed)
 * 3) Menerbitkan dokumen spesifikasi produk bertanda tangan digital Ed25519
 */
export async function GET(request: Request, { params }: Context) {
  const instance = new URL(request.url).pathname;
  const { id } = await params;
  const hasilId = skemaIdApi.safeParse({ id });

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

    // Verifikasi integritas HMAC internal sebelum menerbitkan tanda tangan publik
    verifikasiIntegritasProduk(product);

    const attestation = signProductAttestation(
      {
        productId: product.id,
        kode: `MTM-${String(product.id).padStart(3, "0")}`,
        name: product.name,
        category: product.category,
        description: product.description,
        features: product.features,
        active: product.active,
      },
      getServerKeyRing(),
    );

    return Response.json(
      { data: attestation },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("GET attestation produk gagal:", error);
    return problem(
      500,
      "Internal Server Error",
      "Gagal menerbitkan sertifikat keaslian produk.",
      instance,
    );
  }
}

/**
 * POST /api/v1/products/[id]/attestation
 * Memverifikasi sertifikat keaslian produk bertanda tangan digital Ed25519
 * menggunakan registri kunci publik (fail-closed jika diubah / kunci dicabut).
 */
export async function POST(request: Request, { params }: Context) {
  const instance = new URL(request.url).pathname;
  const { id } = await params;
  const hasilId = skemaIdApi.safeParse({ id });

  if (!hasilId.success) {
    return problem(400, "Bad Request", "ID produk tidak valid.", instance);
  }

  const body = await readJson(request);
  if (!body.success) return body.response;

  const parsed = SkemaVerifikasiAttestation.safeParse(body.data);
  if (!parsed.success) {
    return validationProblem(parsed.error, instance);
  }

  if (parsed.data.payload.productId !== hasilId.data.id) {
    return problem(
      422,
      "Unprocessable Entity",
      "ID produk pada dokumen tidak sesuai dengan parameter rute.",
      instance,
    );
  }

  const hasil = verifyProductAttestation(
    parsed.data as SignedProductAttestation,
    getServerKeyRing(),
  );

  if (!hasil.valid) {
    return Response.json(
      {
        type: "about:blank",
        title: "Verification Failed",
        status: 422,
        detail: hasil.message,
        instance,
        valid: false,
        reason: hasil.reason,
        keyId: hasil.keyId,
      },
      {
        status: 422,
        headers: { "Content-Type": "application/problem+json" },
      },
    );
  }

  return Response.json({ data: hasil });
}
