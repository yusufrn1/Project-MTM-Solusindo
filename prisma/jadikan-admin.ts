import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();

  if (!email) {
    console.error("Penggunaan: npx tsx prisma/jadikan-admin.ts <email>");
    process.exit(1);
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    console.error("DATABASE_URL belum diatur.");
    process.exit(1);
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    const user = await prisma.user.update({
      where: { email },
      data: { role: "ADMIN" },
      select: { id: true, name: true, email: true, role: true },
    });

    console.log("Berhasil mempromosikan pengguna menjadi ADMIN:", user);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("Gagal mempromosikan pengguna:", error);
  process.exit(1);
});
