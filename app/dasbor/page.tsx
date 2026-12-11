import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { buatItem } from "@/app/dasbor/actions";
import FormHapusItem from "@/app/dasbor/form-hapus-item";
import FormProduk from "@/components/FormProduk";
import { sesiWajib } from "@/lib/dal";
import { daftarItemMilik } from "@/lib/layanan/item";

export const metadata: Metadata = {
  title: "Dasbor | MTM Solusindo",
};

export default function DasborPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
          <p role="status">Memuat dasbor...</p>
        </main>
      }
    >
      <KontenDasbor />
    </Suspense>
  );
}

async function KontenDasbor() {
  await connection();
  const pengguna = await sesiWajib();
  const items = await daftarItemMilik(pengguna);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-sm font-semibold text-blue-800">
          Dasbor ({pengguna.peran})
        </p>
        <h1 className="mt-2 text-3xl font-extrabold text-slate-900">
          Kelola Produk Anda
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Masuk sebagai <span className="font-semibold">{pengguna.name}</span> (
          {pengguna.email}) — peran:{" "}
          <span className="rounded bg-blue-50 px-2 py-0.5 font-semibold text-blue-900">
            {pengguna.peran}
          </span>
        </p>
      </div>

      <section className="mt-8 grid gap-10 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <h2 className="text-xl font-bold text-slate-900">Tambah Item Baru</h2>
          <p className="mt-1 text-sm text-slate-600">
            Item baru otomatis ditautkan ke akun Anda dari sesi server.
          </p>
          <FormProduk action={buatItem} submitLabel="Tambah item" />
        </div>

        <div className="lg:col-span-3">
          <h2 className="text-xl font-bold text-slate-900">
            Daftar Item dalam Cakupan Anda ({items.length})
          </h2>

          {items.length === 0 ? (
            <p className="mt-4 rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-600">
              Belum ada produk dalam cakupan akun Anda.
            </p>
          ) : (
            <ul className="mt-4 space-y-4">
              {items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-blue-800">
                      {item.category}
                    </p>
                    <h3 className="mt-1 text-lg font-bold text-slate-900">
                      {item.name}
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.description}
                    </p>
                    {item.pemilik && (
                      <p className="mt-2 text-xs text-slate-500">
                        Pemilik: {item.pemilik.name} ({item.pemilik.email})
                      </p>
                    )}
                  </div>

                  <FormHapusItem id={item.id} nama={item.name} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
