import path from "node:path";
import {
  generateSigningKeyPair,
  SigningKeyRing,
} from "../lib/crypto/key-management";

const LAB_KEYRING_PATH = path.resolve(process.cwd(), ".lab/signing-keyring.json");

function loadOrCreateRing(): SigningKeyRing {
  const existing = SigningKeyRing.loadFromLocalLabFile(LAB_KEYRING_PATH);
  if (existing) return existing;
  const initial = generateSigningKeyPair("mtm-ed25519-v1");
  const ring = new SigningKeyRing(initial);
  ring.saveToLocalLabFile(LAB_KEYRING_PATH);
  return ring;
}

const [command = "status", arg1] = process.argv.slice(2);

if (command === "generate") {
  const pair = generateSigningKeyPair(arg1);
  const ring = new SigningKeyRing(pair);
  ring.saveToLocalLabFile(LAB_KEYRING_PATH);
  console.log("Pasangan kunci Ed25519 baru berhasil dibangkitkan dan disimpan ke .lab/signing-keyring.json (diabaikan Git).");
  console.log(`  keyId             : ${pair.keyId}`);
  console.log(`  algorithm         : ${pair.algorithm}`);
  console.log(`  fingerprintSha256 : ${pair.fingerprintSha256}`);
  console.log("  Catatan keamanan  : Kunci privat tidak ditampilkan di terminal dan tidak boleh di-commit.");
} else if (command === "status") {
  const ring = loadOrCreateRing();
  const snap = ring.exportSnapshot();
  console.log(`Active Key ID: ${snap.activeKeyId ?? "(none)"}`);
  for (const k of snap.keys) {
    console.log(
      `- ${k.keyId} | status=${k.status} | fp=${k.fingerprintSha256} | created=${k.createdAt}` +
        (k.rotatedAt ? ` | rotated=${k.rotatedAt}` : "") +
        (k.revokedAt ? ` | revoked=${k.revokedAt} (${k.revocationReason})` : ""),
    );
  }
} else if (command === "rotate") {
  const ring = loadOrCreateRing();
  const { previousKeyId, activeKey } = ring.rotateKey(arg1);
  ring.saveToLocalLabFile(LAB_KEYRING_PATH);
  console.log("Rotasi kunci Ed25519 selesai:");
  console.log(`  Kunci lama (rotated) : ${previousKeyId ?? "(none)"}`);
  console.log(`  Kunci baru (active)  : ${activeKey.keyId}`);
  console.log(`  Fingerprint baru     : ${activeKey.fingerprintSha256}`);
} else if (command === "compromise") {
  const ring = loadOrCreateRing();
  const targetId = arg1 ?? ring.getActiveKeyRecord()?.keyId;
  if (!targetId) {
    console.error("Tidak ada keyId aktif untuk dicabut.");
    process.exit(1);
  }
  const { revokedKey, replacementKey } = ring.handleKeyCompromise(targetId);
  ring.saveToLocalLabFile(LAB_KEYRING_PATH);
  console.log("Penanganan kompromi kunci selesai (FAIL-CLOSED untuk kunci lama):");
  console.log(`  Dicabut (revoked)    : ${revokedKey.keyId} (${revokedKey.revocationReason})`);
  console.log(`  Pengganti (active)   : ${replacementKey.keyId}`);
  console.log(`  Fingerprint baru     : ${replacementKey.fingerprintSha256}`);
} else {
  console.log("Penggunaan: npx tsx scripts/manage-signing-keys.ts <status|generate|rotate|compromise> [keyId]");
  process.exit(1);
}
