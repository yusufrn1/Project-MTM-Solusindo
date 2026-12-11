import type { Metadata } from "next";
import Link from "next/link";
import FormDaftar from "./form-daftar";

export const metadata: Metadata = {
  title: "Daftar | MTM Solusindo",
};

export default function DaftarPage() {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-6 py-16">
      <p className="text-sm font-semibold text-blue-800">Autentikasi</p>
      <h1 className="mt-2 text-3xl font-extrabold text-slate-900">Daftar Akun</h1>
      <p className="mt-3 leading-7 text-slate-600">
        Buat akun baru untuk mengelola produk milik Anda di dasbor MTM Solusindo.
      </p>

      <FormDaftar />

      <p className="mt-6 text-sm text-slate-600">
        Sudah punya akun?{" "}
        <Link
          href="/masuk"
          className="font-semibold text-blue-800 hover:underline"
        >
          Masuk di sini
        </Link>
      </p>
    </main>
  );
}
