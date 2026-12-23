import { afterAll, vi } from "vitest";

// DAL mengimpor "server-only"; di Vitest paket itu ditiru agar tidak melempar galat
vi.mock("server-only", () => ({}));

function pastikanDbUji() {
  const raw = process.env.DATABASE_URL ?? "";
  let dbName = "";
  try {
    dbName = new URL(raw).pathname.replace(/^\//, "");
  } catch {
    throw new Error("DATABASE_URL bukan basis data uji. Periksa .env.test.");
  }

  if (!dbName.includes("_uji")) {
    throw new Error("DATABASE_URL bukan basis data uji. Periksa .env.test.");
  }
}

pastikanDbUji();

afterAll(async () => {
  const { prisma } = await import("@/lib/prisma");
  await prisma.$disconnect();
});
