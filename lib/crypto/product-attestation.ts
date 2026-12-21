import { createPublicKey, sign, verify } from "node:crypto";
import {
  computePublicKeyFingerprint,
  getServerKeyRing,
  type KeyStatus,
  type PublicKeyRecord,
  type SigningKeyRing,
} from "@/lib/crypto/key-management";

export type ProductAttestationPayload = {
  version: "1.0";
  issuer: "MTM Solusindo";
  productId: number;
  kode: string;
  name: string;
  category: string;
  description: string;
  features: string[];
  active: boolean;
  issuedAt: string;
};

export type SignedProductAttestation = {
  algorithm: "Ed25519";
  keyId: string;
  publicKeyFingerprint: string;
  payload: ProductAttestationPayload;
  signature: string; // Base64 dari 64-byte raw Ed25519 signature (RFC 8032)
};

export type AttestationVerificationReason =
  | "VALID"
  | "MALFORMED_ATTESTATION"
  | "UNSUPPORTED_ALGORITHM"
  | "INVALID_SIGNATURE_FORMAT"
  | "UNKNOWN_KEY_ID"
  | "KEY_REVOKED_COMPROMISED"
  | "FINGERPRINT_MISMATCH"
  | "SIGNATURE_INVALID";

export type AttestationVerificationResult = {
  valid: boolean;
  reason: AttestationVerificationReason;
  message: string;
  keyId?: string;
  keyStatus?: KeyStatus;
  fingerprintSha256?: string;
};

/**
 * Serialisasi kanonis deterministik dengan urutan field tetap
 * agar tanda tangan Ed25519 selalu konsisten lintas sistem/klien.
 */
export function serializeAttestationPayload(
  payload: ProductAttestationPayload,
): string {
  return JSON.stringify({
    version: payload.version,
    issuer: payload.issuer,
    productId: payload.productId,
    kode: payload.kode,
    name: payload.name,
    category: payload.category,
    description: payload.description,
    features: [...payload.features],
    active: payload.active,
    issuedAt: payload.issuedAt,
  });
}

/**
 * Menandatangani dokumen spesifikasi produk menggunakan kunci privat Ed25519 aktif.
 * Gagal tertutup (throw Error) bila tidak ada kunci aktif atau kunci telah dicabut.
 */
export function signProductAttestation(
  product: Omit<ProductAttestationPayload, "version" | "issuer" | "issuedAt"> & {
    issuedAt?: string;
  },
  keyRing: SigningKeyRing = getServerKeyRing(),
): SignedProductAttestation {
  const { record, privateKey } = keyRing.getActiveSigningMaterial();

  const payload: ProductAttestationPayload = {
    version: "1.0",
    issuer: "MTM Solusindo",
    productId: product.productId,
    kode: product.kode,
    name: product.name,
    category: product.category,
    description: product.description,
    features: [...product.features],
    active: product.active,
    issuedAt: product.issuedAt ?? new Date().toISOString(),
  };

  const canonical = serializeAttestationPayload(payload);
  // Sesuai dokumentasi resmi Node.js untuk Ed25519 (RFC 8032): parameter algorithm wajib `null`
  const signatureBuffer = sign(null, Buffer.from(canonical, "utf8"), privateKey);

  return {
    algorithm: "Ed25519",
    keyId: record.keyId,
    publicKeyFingerprint: record.fingerprintSha256,
    payload,
    signature: signatureBuffer.toString("base64"),
  };
}

function decodeEd25519Signature(signatureB64: string): Buffer | null {
  if (typeof signatureB64 !== "string" || !signatureB64.trim()) return null;
  if (!/^[A-Za-z0-9+/]+=*$/.test(signatureB64)) return null;
  const buf = Buffer.from(signatureB64, "base64");
  // RFC 8032: tanda tangan Ed25519 selalu tepat 64 byte (512 bit)
  if (buf.length !== 64 || buf.toString("base64") !== signatureB64) {
    return null;
  }
  return buf;
}

/**
 * Memverifikasi dokumen spesifikasi produk bertanda tangan digital secara FAIL-CLOSED.
 * Menerima `SigningKeyRing` (verifikasi via registri + status rotasi/pencabutan)
 * atau kunci publik PEM langsung (verifikasi offline pihak eksternal).
 */
export function verifyProductAttestation(
  attestation: SignedProductAttestation,
  verifierSource: SigningKeyRing | { publicKeyPem: string; keyId?: string } = getServerKeyRing(),
): AttestationVerificationResult {
  try {
    if (
      !attestation ||
      typeof attestation !== "object" ||
      !attestation.payload ||
      typeof attestation.keyId !== "string" ||
      !attestation.keyId.trim()
    ) {
      return {
        valid: false,
        reason: "MALFORMED_ATTESTATION",
        message: "Struktur dokumen sertifikat produk tidak lengkap.",
      };
    }

    if (attestation.algorithm !== "Ed25519") {
      return {
        valid: false,
        reason: "UNSUPPORTED_ALGORITHM",
        message: "Algoritma tanda tangan tidak didukung (wajib Ed25519).",
      };
    }

    const sigBuf = decodeEd25519Signature(attestation.signature);
    if (!sigBuf) {
      return {
        valid: false,
        reason: "INVALID_SIGNATURE_FORMAT",
        message: "Format tanda tangan Ed25519 tidak valid (wajib 64 byte Base64 kanonis).",
        keyId: attestation.keyId,
      };
    }

    let keyRecord: PublicKeyRecord | undefined;

    if ("findPublicKey" in verifierSource) {
      keyRecord = verifierSource.findPublicKey(attestation.keyId);
      if (!keyRecord) {
        return {
          valid: false,
          reason: "UNKNOWN_KEY_ID",
          message: `Kunci publik '${attestation.keyId}' tidak terdaftar pada registri.`,
          keyId: attestation.keyId,
        };
      }
      if (keyRecord.status === "revoked") {
        return {
          valid: false,
          reason: "KEY_REVOKED_COMPROMISED",
          message: `Kunci '${attestation.keyId}' telah dicabut (${keyRecord.revocationReason ?? "revoked"}); dokumen ditolak.`,
          keyId: keyRecord.keyId,
          keyStatus: keyRecord.status,
          fingerprintSha256: keyRecord.fingerprintSha256,
        };
      }
    } else {
      const fp = computePublicKeyFingerprint(verifierSource.publicKeyPem);
      keyRecord = {
        keyId: verifierSource.keyId ?? attestation.keyId,
        algorithm: "Ed25519",
        status: "active",
        publicKeyPem: verifierSource.publicKeyPem,
        fingerprintSha256: fp,
        createdAt: new Date().toISOString(),
      };
    }

    if (
      attestation.publicKeyFingerprint &&
      attestation.publicKeyFingerprint !== keyRecord.fingerprintSha256
    ) {
      return {
        valid: false,
        reason: "FINGERPRINT_MISMATCH",
        message: "Sidik jari SHA-256 kunci publik tidak cocok dengan registri.",
        keyId: keyRecord.keyId,
        keyStatus: keyRecord.status,
        fingerprintSha256: keyRecord.fingerprintSha256,
      };
    }

    const canonical = serializeAttestationPayload(attestation.payload);
    const pubKeyObj = createPublicKey(keyRecord.publicKeyPem);
    const ok = verify(null, Buffer.from(canonical, "utf8"), pubKeyObj, sigBuf);

    if (!ok) {
      return {
        valid: false,
        reason: "SIGNATURE_INVALID",
        message: "Verifikasi tanda tangan Ed25519 gagal: data atau tanda tangan telah dimodifikasi.",
        keyId: keyRecord.keyId,
        keyStatus: keyRecord.status,
        fingerprintSha256: keyRecord.fingerprintSha256,
      };
    }

    return {
      valid: true,
      reason: "VALID",
      message:
        keyRecord.status === "rotated"
          ? "Tanda tangan Ed25519 valid (ditandatangani oleh kunci historis berstatus rotated)."
          : "Tanda tangan Ed25519 valid dan keaslian spesifikasi produk terverifikasi.",
      keyId: keyRecord.keyId,
      keyStatus: keyRecord.status,
      fingerprintSha256: keyRecord.fingerprintSha256,
    };
  } catch {
    // Fail-closed: setiap error tak terduga dalam parsing/verifikasi kunci wajib ditolak
    return {
      valid: false,
      reason: "SIGNATURE_INVALID",
      message: "Verifikasi gagal tertutup karena kesalahan pemrosesan kunci atau tanda tangan.",
    };
  }
}
