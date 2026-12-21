import { describe, expect, it } from "vitest";
import {
  computePublicKeyFingerprint,
  generateSigningKeyPair,
  SigningKeyRing,
} from "@/lib/crypto/key-management";
import {
  signProductAttestation,
  verifyProductAttestation,
  type SignedProductAttestation,
} from "@/lib/crypto/product-attestation";

const PRODUK_SINTETIS = {
  productId: 101,
  kode: "MTM-101",
  name: "MTM RFID Industrial Reader X1",
  category: "RFID Solutions",
  description: "Pembaca RFID UHF jarak jauh sintetis untuk kebutuhan gudang dan logistik.",
  features: ["Jarak baca hingga 12m", "Proteksi IP65", "Antarmuka Ethernet/PoE"],
  active: true,
  issuedAt: "2026-12-21T08:00:00.000Z",
};

describe("Bagian A — Tanda Tangan Digital Ed25519 Alur Utama Produk", () => {
  it("S1 (Positif): membangkitkan pasangan kunci Ed25519 dan fingerprint SHA-256 SPKI deterministik", () => {
    const pair = generateSigningKeyPair("mtm-uji-s1");

    expect(pair.algorithm).toBe("Ed25519");
    expect(pair.status).toBe("active");
    expect(pair.publicKeyPem).toContain("BEGIN PUBLIC KEY");
    expect(pair.privateKeyPem).toContain("BEGIN PRIVATE KEY");
    expect(pair.fingerprintSha256).toMatch(/^SHA256:[0-9a-f]{64}$/);
    expect(computePublicKeyFingerprint(pair.publicKeyPem)).toBe(
      pair.fingerprintSha256,
    );
  });

  it("S2 (Positif): menandatangani dan memverifikasi dokumen spesifikasi produk via registri kunci", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-uji-s2"));

    const attestation = signProductAttestation(PRODUK_SINTETIS, ring);
    const sigBytes = Buffer.from(attestation.signature, "base64");

    expect(attestation.algorithm).toBe("Ed25519");
    expect(attestation.keyId).toBe("mtm-uji-s2");
    expect(sigBytes.length).toBe(64); // RFC 8032 Ed25519 signature selalu 64 byte

    const hasil = verifyProductAttestation(attestation, ring);
    expect(hasil.valid).toBe(true);
    expect(hasil.reason).toBe("VALID");
    expect(hasil.keyStatus).toBe("active");
  });

  it("S3 (Positif): pihak eksternal memverifikasi dokumen secara offline hanya memakai kunci publik", () => {
    const pair = generateSigningKeyPair("mtm-uji-s3");
    const ring = new SigningKeyRing(pair);
    const attestation = signProductAttestation(PRODUK_SINTETIS, ring);

    // Mitra eksternal hanya memiliki publicKeyPem (bukan privateKeyPem)
    const hasilOffline = verifyProductAttestation(attestation, {
      publicKeyPem: pair.publicKeyPem,
      keyId: pair.keyId,
    });

    expect(hasilOffline.valid).toBe(true);
    expect(hasilOffline.reason).toBe("VALID");
    expect(hasilOffline.fingerprintSha256).toBe(pair.fingerprintSha256);
  });

  it("S4 (Negatif 1): menolak dokumen jika data spesifikasi produk diubah 1 karakter (tampering)", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-uji-s4"));
    const attestation = signProductAttestation(PRODUK_SINTETIS, ring);

    const tampered: SignedProductAttestation = {
      ...attestation,
      payload: {
        ...attestation.payload,
        description: `${attestation.payload.description}!`,
      },
    };

    const hasil = verifyProductAttestation(tampered, ring);
    expect(hasil.valid).toBe(false);
    expect(hasil.reason).toBe("SIGNATURE_INVALID");
  });

  it("S5 (Negatif 2): menolak tanda tangan yang rusak atau panjang bukan 64 byte (fail-closed)", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-uji-s5"));
    const attestation = signProductAttestation(PRODUK_SINTETIS, ring);

    const hasilFormatSalah = verifyProductAttestation(
      { ...attestation, signature: "tanda-tangan-bukan-64-byte" },
      ring,
    );
    expect(hasilFormatSalah.valid).toBe(false);
    expect(hasilFormatSalah.reason).toBe("INVALID_SIGNATURE_FORMAT");

    // Flip 1 bit pada tanda tangan 64 byte valid
    const sigBuf = Buffer.from(attestation.signature, "base64");
    sigBuf[0] ^= 0xff;
    const hasilBitFlip = verifyProductAttestation(
      { ...attestation, signature: sigBuf.toString("base64") },
      ring,
    );
    expect(hasilBitFlip.valid).toBe(false);
    expect(hasilBitFlip.reason).toBe("SIGNATURE_INVALID");
  });

  it("S6 (Negatif 3): menolak verifikasi menggunakan kunci publik pasangan lain (impersonation)", () => {
    const ringAsli = new SigningKeyRing(generateSigningKeyPair("mtm-uji-s6-asli"));
    const pairLain = generateSigningKeyPair("mtm-uji-s6-lain");
    const attestation = signProductAttestation(PRODUK_SINTETIS, ringAsli);

    // Verifikasi memakai kunci publik lain (dengan fingerprint diganti agar sampai tahap verify)
    const hasilSalahKunci = verifyProductAttestation(
      { ...attestation, publicKeyFingerprint: pairLain.fingerprintSha256 },
      { publicKeyPem: pairLain.publicKeyPem },
    );
    expect(hasilSalahKunci.valid).toBe(false);
    expect(hasilSalahKunci.reason).toBe("SIGNATURE_INVALID");

    // Verifikasi tanpa mengganti fingerprint -> langsung ditolak pada cek fingerprint
    const hasilFingerprintBeda = verifyProductAttestation(attestation, {
      publicKeyPem: pairLain.publicKeyPem,
    });
    expect(hasilFingerprintBeda.valid).toBe(false);
    expect(hasilFingerprintBeda.reason).toBe("FINGERPRINT_MISMATCH");
  });

  it("S7 (Negatif 4): menolak dokumen dengan keyId tidak dikenal pada registri (fail-closed)", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-uji-s7"));
    const attestation = signProductAttestation(PRODUK_SINTETIS, ring);

    const hasil = verifyProductAttestation(
      { ...attestation, keyId: "mtm-key-tidak-terdaftar" },
      ring,
    );

    expect(hasil.valid).toBe(false);
    expect(hasil.reason).toBe("UNKNOWN_KEY_ID");
  });

  it("S8 (Negatif 5): menolak algoritma non-Ed25519 (pencegahan downgrade attack)", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-uji-s8"));
    const attestation = signProductAttestation(PRODUK_SINTETIS, ring);

    const hasil = verifyProductAttestation(
      {
        ...attestation,
        algorithm: "HS256" as unknown as "Ed25519",
      },
      ring,
    );

    expect(hasil.valid).toBe(false);
    expect(hasil.reason).toBe("UNSUPPORTED_ALGORITHM");
  });
});
