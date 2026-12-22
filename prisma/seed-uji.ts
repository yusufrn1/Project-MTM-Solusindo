import { prisma } from "@/lib/prisma";
import { bersihkanDb, buatAkunUji, buatItemUji } from "../tests/fixture";

async function main() {
  await bersihkanDb();
  const p1 = await buatAkunUji("pengguna1");
  const p2 = await buatAkunUji("pengguna2");
  await buatAkunUji("admin", "ADMIN");
  await buatItemUji(
    p1.id,
    "Sensor Penghitung Pintu Utama",
    "People Counting",
    9001,
  );
  await buatItemUji(
    p2.id,
    "Pembaca RFID Gudang Rahasia",
    "RFID Solutions",
    9002,
  );

  // Sinkronkan sequence autoincrement agar pembuatan produk baru di E2E tidak bentrok ID
  await prisma.$executeRawUnsafe(
    `SELECT setval(pg_get_serial_sequence('"Product"', 'id'), (SELECT COALESCE(MAX(id), 1) FROM "Product"))`,
  );

  console.log("Seed uji selesai: 3 akun dan 2 item sintetis.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
