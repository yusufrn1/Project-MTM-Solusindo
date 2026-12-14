import type { Metadata } from "next";
import Link from "next/link";
import FormMasuk from "./form-masuk";

export const metadata: Metadata = {
  title: "Masuk | MTM Solusindo",
};

export default function MasukPage() {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-6 py-16">
      <p className="text-sm font-semibold text-blue-800">Autentikasi</p>
      <h1 className="mt-2 text-3xl font-extrabold text-slate-900">Masuk</h1>
      <p className="mt-3 leading-7 text-slate-600">
        Masuk dengan akun Anda untuk mengakses dasbor dan mengelola produk.
      </p>

      <FormMasuk />

      <p className="mt-6 text-sm text-slate-600">
        Belum punya akun?{" "}
        <Link
          href="/daftar"
          className="font-semibold text-blue-800 hover:underline"
        >
          Daftar di sini
        </Link>
      </p>
    </main>
  );
}
