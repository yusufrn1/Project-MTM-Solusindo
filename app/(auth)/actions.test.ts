import { describe, expect, it, vi } from "vitest";
import { APIError } from "better-auth/api";

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      signUpEmail: vi.fn(),
      signInEmail: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));

import { auth } from "@/lib/auth";
import { daftar, keluar, masuk } from "./actions";

function buatForm(isi: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(isi)) {
    fd.set(k, v);
  }
  return fd;
}

describe("Server Actions autentikasi (app/(auth)/actions)", () => {
  it("masuk: masukan tidak valid mengembalikan pesan galat seragam tanpa memanggil auth", async () => {
    const hasil = await masuk(
      {},
      buatForm({ email: "bukan-email", password: "123" }),
    );

    expect(hasil).toEqual({ pesan: "Email atau kata sandi salah." });
    expect(auth.api.signInEmail).not.toHaveBeenCalled();
  });

  it("masuk: APIError dari Better Auth mengembalikan pesan galat seragam", async () => {
    vi.mocked(auth.api.signInEmail).mockRejectedValueOnce(
      new APIError("UNAUTHORIZED", { message: "Invalid credentials" }),
    );

    const hasil = await masuk(
      {},
      buatForm({ email: "pengguna1@uji.local", password: "SandiSalah123!" }),
    );

    expect(hasil).toEqual({ pesan: "Email atau kata sandi salah." });
  });

  it("masuk: kredensial sah memanggil signInEmail lalu mengalihkan ke /dasbor", async () => {
    vi.mocked(auth.api.signInEmail).mockResolvedValueOnce({} as never);

    await expect(
      masuk(
        {},
        buatForm({ email: "pengguna1@uji.local", password: "SandiSah123!" }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/dasbor");
    expect(auth.api.signInEmail).toHaveBeenCalledOnce();
  });

  it("daftar: data tidak valid ditolak dengan galat field", async () => {
    const hasil = await daftar(
      {},
      buatForm({ name: "A", email: "salah", password: "123" }),
    );

    expect(hasil.pesan).toBe("Periksa kembali isian formulir pendaftaran.");
    expect(hasil.galat?.name).toBeDefined();
    expect(auth.api.signUpEmail).not.toHaveBeenCalled();
  });

  it("daftar: email duplikat (422) mengembalikan pesan penolakan", async () => {
    vi.mocked(auth.api.signUpEmail).mockRejectedValueOnce(
      new APIError("UNPROCESSABLE_ENTITY", { message: "User already exists" }),
    );

    const hasil = await daftar(
      {},
      buatForm({
        name: "Pengguna Baru",
        email: "pengguna1@uji.local",
        password: "SandiBaru123!",
      }),
    );

    expect(hasil).toEqual({
      pesan: "Email sudah terdaftar atau data tidak valid.",
    });
  });

  it("daftar: data sah memanggil signUpEmail lalu mengalihkan ke /dasbor", async () => {
    vi.mocked(auth.api.signUpEmail).mockResolvedValueOnce({} as never);

    await expect(
      daftar(
        {},
        buatForm({
          name: "Pengguna Baru",
          email: "baru@uji.local",
          password: "SandiBaru123!",
        }),
      ),
    ).rejects.toThrow("NEXT_REDIRECT:/dasbor");
    expect(auth.api.signUpEmail).toHaveBeenCalledOnce();
  });

  it("keluar: memanggil signOut lalu mengalihkan ke /masuk", async () => {
    vi.mocked(auth.api.signOut).mockResolvedValueOnce({} as never);

    await expect(keluar()).rejects.toThrow("NEXT_REDIRECT:/masuk");
    expect(auth.api.signOut).toHaveBeenCalledOnce();
  });
});
