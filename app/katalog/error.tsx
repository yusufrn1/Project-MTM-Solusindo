"use client";

import { useEffect } from "react";

export default function KatalogError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("galat katalog", error.digest);
  }, [error]);

  return (
    <main
      role="alert"
      className="flex min-h-[50vh] flex-col items-center justify-center px-4 text-center"
    >
      <h1 className="mb-2 text-2xl font-bold text-slate-900">
        Katalog gagal dimuat
      </h1>

      <p className="mb-6 text-slate-600">
        Periksa koneksi Anda, lalu coba lagi.
      </p>

      <button
        type="button"
        onClick={() => retry()}
        className="rounded-lg bg-blue-800 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-900"
      >
        Coba lagi
      </button>
    </main>
  );
}
