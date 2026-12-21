import { z } from "zod";
import { problem, readJson, validationProblem } from "@/lib/api/problem";
import { getServerKeyRing } from "@/lib/crypto/key-management";
import { ambilSesi } from "@/lib/dal";
import { catatKejadian } from "@/lib/log-keamanan";
import { boleh } from "@/lib/otorisasi";

const SkemaAksiKunci = z
  .discriminatedUnion("action", [
    z.object({
      action: z.literal("rotate"),
      newKeyId: z
        .string()
        .regex(/^[a-zA-Z0-9._-]{3,64}$/)
        .optional(),
    }),
    z.object({
      action: z.literal("compromise"),
      keyId: z.string().regex(/^[a-zA-Z0-9._-]{3,64}$/),
      replacementKeyId: z
        .string()
        .regex(/^[a-zA-Z0-9._-]{3,64}$/)
        .optional(),
    }),
  ]);

/**
 * GET /api/v1/crypto/public-keys
 * Registri kunci publik Ed25519 resmi MTM Solusindo beserta sidik jari SHA-256
 * dan status siklus hidup kunci (`active` | `rotated` | `revoked`).
 * Kunci privat TIDAK PERNAH dikembalikan oleh endpoint ini.
 */
export async function GET() {
  const ring = getServerKeyRing();
  const snapshot = ring.exportSnapshot();

  return Response.json(
    {
      data: {
        issuer: "MTM Solusindo",
        algorithm: "Ed25519",
        activeKeyId: snapshot.activeKeyId,
        keys: snapshot.keys,
      },
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

/**
 * POST /api/v1/crypto/public-keys
 * Pengelolaan siklus hidup kunci penandatanganan (rotasi / penanganan kompromi).
 * Hanya dapat diakses oleh peran ADMIN.
 */
export async function POST(request: Request) {
  const instance = new URL(request.url).pathname;

  const pengguna = await ambilSesi();
  if (!pengguna) {
    catatKejadian("akses_ditolak", {
      userId: "anonim",
      rute: "POST /api/v1/crypto/public-keys",
    });
    return problem(
      401,
      "Unauthorized",
      "Autentikasi diperlukan untuk mengelola siklus hidup kunci.",
      instance,
    );
  }

  if (!boleh(pengguna, "kunci:kelola")) {
    catatKejadian("akses_ditolak", {
      userId: pengguna.id,
      rute: "POST /api/v1/crypto/public-keys",
    });
    return problem(
      403,
      "Forbidden",
      "Hanya peran ADMIN yang berwenang merotasi atau mencabut kunci.",
      instance,
    );
  }

  const body = await readJson(request);
  if (!body.success) return body.response;

  const parsed = SkemaAksiKunci.safeParse(body.data);
  if (!parsed.success) {
    return validationProblem(parsed.error, instance);
  }

  const ring = getServerKeyRing();

  try {
    if (parsed.data.action === "rotate") {
      const { previousKeyId, activeKey } = ring.rotateKey(parsed.data.newKeyId);
      catatKejadian("kunci_dirotasi", {
        userId: pengguna.id,
        previousKeyId: previousKeyId ?? "none",
        activeKeyId: activeKey.keyId,
      });
      return Response.json({
        data: {
          action: "rotate",
          previousKeyId,
          activeKey,
        },
      });
    }

    const { revokedKey, replacementKey } = ring.handleKeyCompromise(
      parsed.data.keyId,
      parsed.data.replacementKeyId,
    );
    catatKejadian("kunci_dicabut", {
      userId: pengguna.id,
      revokedKeyId: revokedKey.keyId,
      replacementKeyId: replacementKey.keyId,
      reason: "key_compromise",
    });
    return Response.json({
      data: {
        action: "compromise",
        revokedKey,
        replacementKey,
      },
    });
  } catch (error) {
    return problem(
      404,
      "Not Found",
      error instanceof Error ? error.message : "Operasi kunci gagal diproses.",
      instance,
    );
  }
}
