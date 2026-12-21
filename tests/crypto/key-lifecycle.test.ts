import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  generateSigningKeyPair,
  SigningKeyRing,
} from "@/lib/crypto/key-management";
import {
  signProductAttestation,
  verifyProductAttestation,
} from "@/lib/crypto/product-attestation";
import {
  createProductSignature,
  generateProductIntegrityKey,
  serializeProductIntegrityPayload,
  verifyProductSignature,
} from "@/lib/crypto/product-integrity";

const PRODUK_UJI = {
  productId: 202,
  kode: "MTM-202",
  name: "MTM People Counter Stereo V2",
  category: "People Counting",
  description: "Perangkat hitung pengunjung sintetis untuk uji siklus hidup kunci.",
  features: ["Sensor stereo 3D", "Akurasi 98%"],
  active: true,
};

describe("Bagian B — Fitur Verifikasi Publik & Pengelolaan Siklus Hidup Kunci", () => {
  it("F1 (Sebelum vs Sesudah Fitur): membuktikan manfaat verifikasi publik Ed25519 dibanding HMAC simetris", () => {
    // SEBELUM FITUR (v0.2 - HMAC simetris):
    // Pelanggan/mitra eksternal TIDAK memiliki PRODUCT_INTEGRITY_KEY rahasia server,
    // sehingga tidak dapat memverifikasi keaslian dokumen produk secara mandiri.
    const serverHmacSecret = generateProductIntegrityKey();
    const hmacPayload = serializeProductIntegrityPayload({
      name: PRODUK_UJI.name,
      category: PRODUK_UJI.category,
      description: PRODUK_UJI.description,
      features: PRODUK_UJI.features,
      active: PRODUK_UJI.active,
      image: null,
      imageAlt: null,
    });
    const hmacTag = createProductSignature(hmacPayload, serverHmacSecret);
    const kunciLainPelanggan = generateProductIntegrityKey();
    expect(verifyProductSignature(hmacPayload, hmacTag, kunciLainPelanggan)).toBe(
      false,
    );

    // SESUDAH FITUR (v0.3 - Ed25519 + Registri Kunci Publik):
    // Server menyimpan kunci privat; pelanggan cukup mengambil kunci publik & fingerprint
    // dari registri (tanpa rahasia) untuk membuktikan keaslian dan mendeteksi pemalsuan.
    const pair = generateSigningKeyPair("mtm-fitur-v1");
    const ring = new SigningKeyRing(pair);
    const dokumenResmi = signProductAttestation(PRODUK_UJI, ring);

    const publikDariRegistri = ring.findPublicKey("mtm-fitur-v1");
    expect(publikDariRegistri).toBeDefined();
    expect("privateKeyPem" in (publikDariRegistri as object)).toBe(false);

    const verifikasiAsli = verifyProductAttestation(dokumenResmi, {
      publicKeyPem: publikDariRegistri!.publicKeyPem,
      keyId: publikDariRegistri!.keyId,
    });
    expect(verifikasiAsli.valid).toBe(true);

    const verifikasiPalsu = verifyProductAttestation(
      {
        ...dokumenResmi,
        payload: { ...dokumenResmi.payload, name: "Produk Palsu Broker" },
      },
      {
        publicKeyPem: publikDariRegistri!.publicKeyPem,
        keyId: publikDariRegistri!.keyId,
      },
    );
    expect(verifikasiPalsu.valid).toBe(false);
    expect(verifikasiPalsu.reason).toBe("SIGNATURE_INVALID");
  });

  it("F2 (Rotasi Berkala): kunci lama berstatus rotated tetap memverifikasi dokumen historis, dokumen baru memakai kunci baru", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-kunci-v1"));
    const dokSebelumRotasi = signProductAttestation(PRODUK_UJI, ring);

    const { previousKeyId, activeKey } = ring.rotateKey("mtm-kunci-v2");
    expect(previousKeyId).toBe("mtm-kunci-v1");
    expect(activeKey.keyId).toBe("mtm-kunci-v2");
    expect(ring.findPublicKey("mtm-kunci-v1")?.status).toBe("rotated");
    expect(ring.findPublicKey("mtm-kunci-v2")?.status).toBe("active");

    // Dokumen historis dari kunci v1 (rotated) masih valid
    const cekLama = verifyProductAttestation(dokSebelumRotasi, ring);
    expect(cekLama.valid).toBe(true);
    expect(cekLama.keyStatus).toBe("rotated");

    // Dokumen baru otomatis ditandatangani oleh kunci v2 (active)
    const dokSesudahRotasi = signProductAttestation(PRODUK_UJI, ring);
    expect(dokSesudahRotasi.keyId).toBe("mtm-kunci-v2");
    expect(verifyProductAttestation(dokSesudahRotasi, ring).valid).toBe(true);
  });

  it("F3 (Penanganan Kompromi Kunci — Uji Negatif Kritis): kunci dicabut ditolak fail-closed dan kunci pengganti langsung aktif", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-kompromi-v1"));
    const dokTerkompromi = signProductAttestation(PRODUK_UJI, ring);

    // Sebelum kompromi -> valid
    expect(verifyProductAttestation(dokTerkompromi, ring).valid).toBe(true);

    // Insiden kebocoran kunci privat -> jalankan handleKeyCompromise
    const { revokedKey, replacementKey } = ring.handleKeyCompromise(
      "mtm-kompromi-v1",
      "mtm-pengganti-v2",
    );

    expect(revokedKey.status).toBe("revoked");
    expect(revokedKey.revocationReason).toBe("key_compromise");
    expect(replacementKey.status).toBe("active");
    expect(ring.getActiveKeyRecord()?.keyId).toBe("mtm-pengganti-v2");

    // Dokumen lama dari kunci terkompromi WAJIB ditolak fail-closed
    const cekSetelahKompromi = verifyProductAttestation(dokTerkompromi, ring);
    expect(cekSetelahKompromi.valid).toBe(false);
    expect(cekSetelahKompromi.reason).toBe("KEY_REVOKED_COMPROMISED");

    // Dokumen yang diterbitkan ulang dengan kunci pengganti kembali valid
    const dokBaru = signProductAttestation(PRODUK_UJI, ring);
    expect(dokBaru.keyId).toBe("mtm-pengganti-v2");
    expect(verifyProductAttestation(dokBaru, ring).valid).toBe(true);
  });

  it("F4 (Uji Negatif): menolak penandatanganan fail-closed ketika kunci aktif dicabut tanpa pengganti", () => {
    const ring = new SigningKeyRing(generateSigningKeyPair("mtm-cabut-v1"));
    ring.revokeKey("mtm-cabut-v1", "emergency_shutdown");

    expect(ring.getActiveKeyRecord()).toBeNull();
    expect(() => signProductAttestation(PRODUK_UJI, ring)).toThrow(
      "Tidak ada kunci penandatanganan aktif.",
    );
  });

  it("F5 (Penyimpanan & Pemulihan State): keyring tersimpan tanpa membocorkan privateKey pada snapshot publik", () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "mtm-keyring-test-"));
    const filePath = path.join(tmpDir, "keyring.json");

    try {
      const ring = new SigningKeyRing(generateSigningKeyPair("mtm-simpan-v1"));
      const dokV1 = signProductAttestation(PRODUK_UJI, ring);
      ring.rotateKey("mtm-simpan-v2");
      ring.saveToLocalLabFile(filePath);

      const loaded = SigningKeyRing.loadFromLocalLabFile(filePath);
      expect(loaded).not.toBeNull();
      expect(loaded!.getActiveKeyRecord()?.keyId).toBe("mtm-simpan-v2");

      // Snapshot publik tidak pernah memuat privateKeyPem
      const snapJson = JSON.stringify(loaded!.exportSnapshot());
      expect(snapJson).not.toContain("BEGIN PRIVATE KEY");
      expect(snapJson).not.toContain("privateKeyPem");

      // Dokumen historis tetap terverifikasi setelah reload
      expect(verifyProductAttestation(dokV1, loaded!).valid).toBe(true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
