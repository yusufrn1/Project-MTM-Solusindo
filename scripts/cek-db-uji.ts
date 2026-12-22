import { existsSync } from "node:fs";
import path from "node:path";

const envTestPath = path.resolve(process.cwd(), ".env.test");
if (!existsSync(envTestPath)) {
  console.error("Berkas .env.test tidak ditemukan. Salin dari .env.test.example terlebih dahulu.");
  process.exit(1);
}

const rawUrl = process.env.DATABASE_URL;
if (!rawUrl) {
  console.error("Variabel DATABASE_URL tidak ditemukan pada environment uji.");
  process.exit(1);
}

let dbName = "";
try {
  const parsed = new URL(rawUrl);
  dbName = parsed.pathname.replace(/^\//, "");
} catch {
  console.error("Format DATABASE_URL tidak valid.");
  process.exit(1);
}

if (!dbName.includes("_uji")) {
  console.error(
    "DATABASE_URL bukan basis data uji (nama basis data wajib memuat _uji). Periksa .env.test.",
  );
  process.exit(1);
}

console.log(`Penjaga basis data uji aktif: target basis data "${dbName}" terverifikasi.`);
