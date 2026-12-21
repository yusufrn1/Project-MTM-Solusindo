import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  type KeyObject,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type KeyStatus = "active" | "rotated" | "revoked";

export type PublicKeyRecord = {
  keyId: string;
  algorithm: "Ed25519";
  status: KeyStatus;
  publicKeyPem: string;
  fingerprintSha256: string;
  createdAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  revocationReason?: string;
};

export type SigningKeyPair = PublicKeyRecord & {
  privateKeyPem: string;
};

export type KeyRingSnapshot = {
  activeKeyId: string | null;
  keys: PublicKeyRecord[];
};

const ED25519_KEY_ID_REGEX = /^[a-zA-Z0-9._-]{3,64}$/;

/**
 * Menghitung sidik jari (fingerprint) deterministik SHA-256 dari kunci publik SPKI DER.
 * Digunakan pihak eksternal untuk memverifikasi keaslian kunci publik (out-of-band pinning).
 */
export function computePublicKeyFingerprint(publicKeyPem: string): string {
  const pubKey = createPublicKey(publicKeyPem);
  if (pubKey.asymmetricKeyType !== "ed25519") {
    throw new Error("Kunci publik harus bertipe Ed25519 (RFC 8032).");
  }
  const spkiDer = pubKey.export({ type: "spki", format: "der" });
  const digest = createHash("sha256").update(spkiDer).digest("hex");
  return `SHA256:${digest}`;
}

/**
 * Membangkitkan pasangan kunci asimetris Ed25519 menggunakan CSPRNG bawaan Node.js.
 */
export function generateSigningKeyPair(customKeyId?: string): SigningKeyPair {
  const keyId =
    customKeyId ??
    `mtm-ed25519-${new Date().toISOString().slice(0, 10)}-${randomBytes(4).toString("hex")}`;

  if (!ED25519_KEY_ID_REGEX.test(keyId)) {
    throw new Error("Format keyId tidak valid.");
  }

  const { publicKey, privateKey } = generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const publicKeyPem = String(publicKey);
  const privateKeyPem = String(privateKey);

  return {
    keyId,
    algorithm: "Ed25519",
    status: "active",
    publicKeyPem,
    privateKeyPem,
    fingerprintSha256: computePublicKeyFingerprint(publicKeyPem),
    createdAt: new Date().toISOString(),
  };
}

function parsePrivateKeyInput(raw: string): KeyObject {
  const trimmed = raw.trim();
  const pem = trimmed.includes("BEGIN PRIVATE KEY")
    ? trimmed.replace(/\\n/g, "\n")
    : Buffer.from(trimmed, "base64").toString("utf8");

  const keyObj = createPrivateKey(pem);
  if (keyObj.asymmetricKeyType !== "ed25519") {
    throw new Error("CATALOG_SIGNING_PRIVATE_KEY harus berupa kunci Ed25519 PKCS#8.");
  }
  return keyObj;
}

export class SigningKeyRing {
  private readonly publicKeys = new Map<string, PublicKeyRecord>();
  private readonly privateKeys = new Map<string, KeyObject>();
  private activeKeyId: string | null = null;

  constructor(initialPair?: SigningKeyPair) {
    if (initialPair) {
      this.registerKeyPair(initialPair, initialPair.status === "active");
    }
  }

  registerKeyPair(pair: SigningKeyPair, setAsActive = false): PublicKeyRecord {
    const privObj = createPrivateKey(pair.privateKeyPem);
    if (privObj.asymmetricKeyType !== "ed25519") {
      throw new Error("Hanya pasangan kunci Ed25519 yang didukung.");
    }

    const derivedPubPem = String(
      createPublicKey(privObj).export({ type: "spki", format: "pem" }),
    );
    const fingerprintSha256 = computePublicKeyFingerprint(derivedPubPem);

    const record: PublicKeyRecord = {
      keyId: pair.keyId,
      algorithm: "Ed25519",
      status: pair.status,
      publicKeyPem: derivedPubPem,
      fingerprintSha256,
      createdAt: pair.createdAt,
      ...(pair.rotatedAt ? { rotatedAt: pair.rotatedAt } : {}),
      ...(pair.revokedAt ? { revokedAt: pair.revokedAt } : {}),
      ...(pair.revocationReason ? { revocationReason: pair.revocationReason } : {}),
    };

    this.publicKeys.set(pair.keyId, record);

    if (pair.status === "active") {
      this.privateKeys.set(pair.keyId, privObj);
      if (setAsActive || !this.activeKeyId) {
        this.activeKeyId = pair.keyId;
      }
    }

    return record;
  }

  registerPublicKeyOnly(record: PublicKeyRecord): PublicKeyRecord {
    const fingerprintSha256 = computePublicKeyFingerprint(record.publicKeyPem);
    const normalized: PublicKeyRecord = {
      ...record,
      algorithm: "Ed25519",
      fingerprintSha256,
    };
    this.publicKeys.set(record.keyId, normalized);
    return normalized;
  }

  getPublicRegistry(): PublicKeyRecord[] {
    return Array.from(this.publicKeys.values()).map((k) => ({ ...k }));
  }

  findPublicKey(keyId: string): PublicKeyRecord | undefined {
    const found = this.publicKeys.get(keyId);
    return found ? { ...found } : undefined;
  }

  getActiveKeyRecord(): PublicKeyRecord | null {
    if (!this.activeKeyId) return null;
    const rec = this.publicKeys.get(this.activeKeyId);
    if (!rec || rec.status !== "active") return null;
    return { ...rec };
  }

  getActiveSigningMaterial(): { record: PublicKeyRecord; privateKey: KeyObject } {
    if (!this.activeKeyId) {
      throw new Error("Tidak ada kunci penandatanganan aktif.");
    }
    const record = this.publicKeys.get(this.activeKeyId);
    const privateKey = this.privateKeys.get(this.activeKeyId);
    if (!record || record.status !== "active" || !privateKey) {
      throw new Error(
        `Kunci penandatanganan '${this.activeKeyId}' tidak aktif atau sudah dicabut.`,
      );
    }
    return { record: { ...record }, privateKey };
  }

  /**
   * Rotasi berkala: kunci lama diubah ke `rotated` (masih valid untuk verifikasi
   * dokumen historis, tetapi private key-nya dihapus dari penandatanganan baru),
   * dan kunci Ed25519 baru diaktifkan.
   */
  rotateKey(newKeyId?: string): {
    previousKeyId: string | null;
    activeKey: PublicKeyRecord;
    privateKeyPem: string;
  } {
    const previousKeyId = this.activeKeyId;
    const now = new Date().toISOString();

    if (previousKeyId) {
      const prev = this.publicKeys.get(previousKeyId);
      if (prev && prev.status === "active") {
        this.publicKeys.set(previousKeyId, {
          ...prev,
          status: "rotated",
          rotatedAt: now,
        });
      }
      this.privateKeys.delete(previousKeyId);
    }

    const fresh = generateSigningKeyPair(newKeyId);
    const activeKey = this.registerKeyPair(fresh, true);
    return {
      previousKeyId,
      activeKey,
      privateKeyPem: fresh.privateKeyPem,
    };
  }

  /**
   * Mencabut kunci (revocation). Kunci privat langsung dihapus dari memori dan
   * seluruh verifikasi dokumen yang menggunakan keyId ini akan gagal tertutup.
   */
  revokeKey(keyId: string, reason = "manual_revocation"): PublicKeyRecord {
    const existing = this.publicKeys.get(keyId);
    if (!existing) {
      throw new Error(`Kunci '${keyId}' tidak ditemukan pada registri.`);
    }

    const revoked: PublicKeyRecord = {
      ...existing,
      status: "revoked",
      revokedAt: new Date().toISOString(),
      revocationReason: reason,
    };
    this.publicKeys.set(keyId, revoked);
    this.privateKeys.delete(keyId);

    if (this.activeKeyId === keyId) {
      this.activeKeyId = null;
    }

    return { ...revoked };
  }

  /**
   * Penanganan kompromi kunci darurat:
   * 1) Mencabut kunci terkompromi dengan alasan `key_compromise` (fail-closed)
   * 2) Membangkitkan & mengaktifkan pasangan kunci Ed25519 pengganti secara otomatis
   */
  handleKeyCompromise(
    compromisedKeyId: string,
    replacementKeyId?: string,
  ): {
    revokedKey: PublicKeyRecord;
    replacementKey: PublicKeyRecord;
    replacementPrivateKeyPem: string;
  } {
    const revokedKey = this.revokeKey(compromisedKeyId, "key_compromise");
    const fresh = generateSigningKeyPair(replacementKeyId);
    const replacementKey = this.registerKeyPair(fresh, true);

    return {
      revokedKey,
      replacementKey,
      replacementPrivateKeyPem: fresh.privateKeyPem,
    };
  }

  exportSnapshot(): KeyRingSnapshot {
    return {
      activeKeyId: this.activeKeyId,
      keys: this.getPublicRegistry(),
    };
  }

  /**
   * Menyimpan state keyring lokal (HANYA untuk direktori `.lab/` yang diabaikan Git).
   */
  saveToLocalLabFile(filePath: string): void {
    mkdirSync(path.dirname(filePath), { recursive: true });
    const serializedPrivateKeys: Record<string, string> = {};
    for (const [kid, keyObj] of this.privateKeys.entries()) {
      serializedPrivateKeys[kid] = String(
        keyObj.export({ type: "pkcs8", format: "pem" }),
      );
    }
    const data = {
      activeKeyId: this.activeKeyId,
      keys: this.getPublicRegistry(),
      privateKeys: serializedPrivateKeys,
    };
    writeFileSync(filePath, JSON.stringify(data, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  static loadFromLocalLabFile(filePath: string): SigningKeyRing | null {
    if (!existsSync(filePath)) return null;
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as {
      activeKeyId: string | null;
      keys: PublicKeyRecord[];
      privateKeys: Record<string, string>;
    };

    const ring = new SigningKeyRing();
    for (const rec of raw.keys) {
      const privPem = raw.privateKeys?.[rec.keyId];
      if (rec.status === "active" && privPem) {
        ring.registerKeyPair(
          { ...rec, privateKeyPem: privPem },
          raw.activeKeyId === rec.keyId,
        );
      } else {
        ring.registerPublicKeyOnly(rec);
      }
    }
    return ring;
  }
}

export function createKeyRingFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): SigningKeyRing {
  const labPath = path.resolve(process.cwd(), ".lab/signing-keyring.json");
  if (!env.CATALOG_SIGNING_PRIVATE_KEY) {
    const fromLab = SigningKeyRing.loadFromLocalLabFile(labPath);
    if (fromLab) {
      applyEnvRevocations(fromLab, env.CATALOG_REVOKED_KEY_IDS);
      return fromLab;
    }
  }

  const ring = new SigningKeyRing();
  const rawPriv = env.CATALOG_SIGNING_PRIVATE_KEY;

  if (rawPriv && rawPriv.trim()) {
    const keyId = env.CATALOG_SIGNING_KEY_ID?.trim() || "mtm-ed25519-v1";
    const privObj = parsePrivateKeyInput(rawPriv);
    const privateKeyPem = String(privObj.export({ type: "pkcs8", format: "pem" }));
    const publicKeyPem = String(
      createPublicKey(privObj).export({ type: "spki", format: "pem" }),
    );

    ring.registerKeyPair(
      {
        keyId,
        algorithm: "Ed25519",
        status: "active",
        publicKeyPem,
        privateKeyPem,
        fingerprintSha256: computePublicKeyFingerprint(publicKeyPem),
        createdAt: new Date().toISOString(),
      },
      true,
    );
  } else {
    const ephemeral = generateSigningKeyPair("mtm-ed25519-runtime");
    ring.registerKeyPair(ephemeral, true);
  }

  applyEnvRevocations(ring, env.CATALOG_REVOKED_KEY_IDS);
  return ring;
}

function applyEnvRevocations(ring: SigningKeyRing, rawList?: string): void {
  if (!rawList) return;
  const ids = rawList
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const id of ids) {
    if (ring.findPublicKey(id)) {
      ring.revokeKey(id, "env_revoked_compromise");
    }
  }
}

let cachedServerKeyRing: SigningKeyRing | null = null;

export function getServerKeyRing(): SigningKeyRing {
  if (!cachedServerKeyRing) {
    cachedServerKeyRing = createKeyRingFromEnv(process.env);
  }
  return cachedServerKeyRing;
}

export function resetServerKeyRingForTest(ring?: SigningKeyRing): void {
  cachedServerKeyRing = ring ?? null;
}
