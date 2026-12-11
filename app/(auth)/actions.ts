"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAPIError } from "better-auth/api";
import { z } from "zod";
import { auth } from "@/lib/auth";

export type StatusAuth = {
  pesan?: string;
  galat?: Record<string, string[] | undefined>;
};

const SkemaDaftar = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama minimal 2 karakter.")
    .max(80, "Nama maksimal 80 karakter."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Masukkan alamat email yang valid.")),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

const SkemaMasuk = SkemaDaftar.pick({ email: true, password: true });

export async function daftar(
  _sebelumnya: StatusAuth,
  formData: FormData,
): Promise<StatusAuth> {
  const hasil = SkemaDaftar.safeParse(Object.fromEntries(formData.entries()));

  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      pesan: "Periksa kembali isian formulir pendaftaran.",
    };
  }

  try {
    await auth.api.signUpEmail({
      body: {
        name: hasil.data.name,
        email: hasil.data.email,
        password: hasil.data.password,
      },
      headers: await headers(),
    });
  } catch (err) {
    if (isAPIError(err)) {
      return {
        pesan:
          err.status === "UNPROCESSABLE_ENTITY" || err.statusCode === 422
            ? "Email sudah terdaftar atau data tidak valid."
            : "Pendaftaran tidak dapat diproses. Coba lagi.",
      };
    }
    throw err;
  }

  redirect("/dasbor");
}

export async function masuk(
  _sebelumnya: StatusAuth,
  formData: FormData,
): Promise<StatusAuth> {
  const hasil = SkemaMasuk.safeParse(Object.fromEntries(formData.entries()));

  if (!hasil.success) {
    return { pesan: "Email atau kata sandi salah." };
  }

  try {
    await auth.api.signInEmail({
      body: {
        email: hasil.data.email,
        password: hasil.data.password,
      },
      headers: await headers(),
    });
  } catch (err) {
    if (isAPIError(err)) {
      return { pesan: "Email atau kata sandi salah." };
    }
    throw err;
  }

  redirect("/dasbor");
}

export async function keluar() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/masuk");
}
