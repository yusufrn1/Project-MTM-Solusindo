import { ambilSesi } from "@/lib/dal";
import { catatKejadian } from "@/lib/log-keamanan";
import { boleh } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";
import { problem } from "@/lib/api/problem";

export async function GET(request: Request) {
  const instance = new URL(request.url).pathname;

  const pengguna = await ambilSesi();
  if (!pengguna) {
    catatKejadian("akses_ditolak", {
      userId: "anonim",
      rute: "GET /api/v1/pengguna",
    });
    return problem(
      401,
      "Unauthorized",
      "Autentikasi diperlukan untuk mengakses daftar pengguna.",
      instance,
    );
  }

  if (!boleh(pengguna, "pengguna:lihat")) {
    catatKejadian("akses_ditolak", {
      userId: pengguna.id,
      rute: "GET /api/v1/pengguna",
    });
    return problem(
      403,
      "Forbidden",
      "Anda tidak memiliki izin untuk melihat daftar pengguna.",
      instance,
    );
  }

  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  });

  return Response.json({ data: users });
}
