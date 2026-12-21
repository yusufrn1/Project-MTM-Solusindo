import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));
vi.mock("@/lib/log-keamanan", () => ({
  catatKejadian: vi.fn(),
}));

import {
  GET as getPublicKeys,
  POST as managePublicKeys,
} from "@/app/api/v1/crypto/public-keys/route";
import {
  GET as getAttestation,
  POST as verifyAttestationApi,
} from "@/app/api/v1/products/[id]/attestation/route";
import {
  generateSigningKeyPair,
  resetServerKeyRingForTest,
  SigningKeyRing,
} from "@/lib/crypto/key-management";
import {
  createProductSignature,
  getProductIntegrityKey,
  serializeProductIntegrityPayload,
} from "@/lib/crypto/product-integrity";
import { ambilSesi } from "@/lib/dal";
import { gambarUntukKategori } from "@/lib/data";
import { prisma } from "@/lib/prisma";

let produkId: number;

function buatKonteks(id: string | number) {
  return { params: Promise.resolve({ id: String(id) }) };
}

describe("Integrasi API Kriptografi Kunci Publik (/api/v1/crypto & /attestation)", () => {
  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji API wajib menggunakan basis data produk_test.");
    }

    vi.clearAllMocks();
    resetServerKeyRingForTest(
      new SigningKeyRing(generateSigningKeyPair("mtm-api-ed25519-v1")),
    );

    await prisma.review.deleteMany();
    await prisma.product.deleteMany();

    const visual = gambarUntukKategori("RFID Solutions");
    const payload = {
      name: "MTM RFID Portal Sintetis",
      category: "RFID Solutions",
      description: "Portal pembaca RFID sintetis untuk uji integrasi tanda tangan digital.",
      features: ["4 Antena UHF", "Sinkronisasi Real-Time"],
      active: true,
      image: visual.image,
      imageAlt: visual.imageAlt,
    };

    const integrityTag = createProductSignature(
      serializeProductIntegrityPayload(payload),
      getProductIntegrityKey(),
    );

    const created = await prisma.product.create({
      data: { ...payload, integrityTag },
    });
    produkId = created.id;
  });

  afterAll(async () => {
    resetServerKeyRingForTest();
    await prisma.$disconnect();
  });

  it("GET /api/v1/crypto/public-keys mengembalikan registri kunci publik + fingerprint tanpa private key", async () => {
    const res = await getPublicKeys();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.data.algorithm).toBe("Ed25519");
    expect(body.data.activeKeyId).toBe("mtm-api-ed25519-v1");
    expect(body.data.keys).toHaveLength(1);
    expect(body.data.keys[0].fingerprintSha256).toMatch(/^SHA256:[0-9a-f]{64}$/);
    expect(JSON.stringify(body)).not.toContain("BEGIN PRIVATE KEY");
  });

  it("Alur utama end-to-end: GET attestation menerbitkan sertifikat lalu POST memverifikasi valid (200) dan menolak tampering (422)", async () => {
    const resIssue = await getAttestation(
      new Request(`http://localhost:3000/api/v1/products/${produkId}/attestation`),
      buatKonteks(produkId),
    );
    const issued = await resIssue.json();

    expect(resIssue.status).toBe(200);
    expect(issued.data.algorithm).toBe("Ed25519");
    expect(issued.data.keyId).toBe("mtm-api-ed25519-v1");

    // Verifikasi dokumen asli -> 200 VALID
    const resVerifyOk = await verifyAttestationApi(
      new Request(`http://localhost:3000/api/v1/products/${produkId}/attestation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(issued.data),
      }),
      buatKonteks(produkId),
    );
    const verifiedOk = await resVerifyOk.json();
    expect(resVerifyOk.status).toBe(200);
    expect(verifiedOk.data.valid).toBe(true);

    // Verifikasi dokumen yang diubah -> 422 Problem Details (fail-closed)
    const tampered = {
      ...issued.data,
      payload: {
        ...issued.data.payload,
        description: "Deskripsi dipalsukan oleh pihak ketiga.",
      },
    };
    const resVerifyBad = await verifyAttestationApi(
      new Request(`http://localhost:3000/api/v1/products/${produkId}/attestation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(tampered),
      }),
      buatKonteks(produkId),
    );
    const verifiedBad = await resVerifyBad.json();
    expect(resVerifyBad.status).toBe(422);
    expect(resVerifyBad.headers.get("content-type")).toContain(
      "application/problem+json",
    );
    expect(verifiedBad.valid).toBe(false);
    expect(verifiedBad.reason).toBe("SIGNATURE_INVALID");
  });

  it("POST /api/v1/crypto/public-keys melindungi rotasi/kompromi khusus ADMIN dan menolak dokumen dari kunci terkompromi", async () => {
    // Terbitkan sertifikat memakai kunci v1
    const resIssue = await getAttestation(
      new Request(`http://localhost:3000/api/v1/products/${produkId}/attestation`),
      buatKonteks(produkId),
    );
    const { data: dokV1 } = await resIssue.json();

    // Tamu ditolak 401
    vi.mocked(ambilSesi).mockResolvedValue(null);
    const resTamu = await managePublicKeys(
      new Request("http://localhost:3000/api/v1/crypto/public-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate" }),
      }),
    );
    expect(resTamu.status).toBe(401);

    // PENGGUNA non-admin ditolak 403
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-biasa",
      peran: "PENGGUNA",
      name: "Pengguna Biasa",
      email: "user@contoh.test",
    });
    const resUser = await managePublicKeys(
      new Request("http://localhost:3000/api/v1/crypto/public-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "rotate" }),
      }),
    );
    expect(resUser.status).toBe(403);

    // ADMIN menjalankan penanganan kompromi untuk kunci v1
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-admin",
      peran: "ADMIN",
      name: "Admin Kripto",
      email: "admin@contoh.test",
    });
    const resCompromise = await managePublicKeys(
      new Request("http://localhost:3000/api/v1/crypto/public-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "compromise",
          keyId: "mtm-api-ed25519-v1",
          replacementKeyId: "mtm-api-ed25519-v2",
        }),
      }),
    );
    const compBody = await resCompromise.json();
    expect(resCompromise.status).toBe(200);
    expect(compBody.data.revokedKey.status).toBe("revoked");
    expect(compBody.data.replacementKey.keyId).toBe("mtm-api-ed25519-v2");

    // Verifikasi dokumen lama dari kunci terkompromi langsung ditolak 422 KEY_REVOKED_COMPROMISED
    const resVerifyRevoked = await verifyAttestationApi(
      new Request(`http://localhost:3000/api/v1/products/${produkId}/attestation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(dokV1),
      }),
      buatKonteks(produkId),
    );
    const revokedBody = await resVerifyRevoked.json();
    expect(resVerifyRevoked.status).toBe(422);
    expect(revokedBody.valid).toBe(false);
    expect(revokedBody.reason).toBe("KEY_REVOKED_COMPROMISED");
  });
});
