"use client";

import { useActionState } from "react";
import { hapusItem, type StatusHapusItem } from "@/app/dasbor/actions";

const awal: StatusHapusItem = {};

type FormHapusItemProps = {
  id: number;
  nama: string;
};

export default function FormHapusItem({ id, nama }: FormHapusItemProps) {
  const [status, aksi, pending] = useActionState(hapusItem, awal);

  return (
    <form action={aksi} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        aria-label={`Hapus ${nama}`}
        className="rounded-lg border border-red-300 px-3 py-1.5 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      {status.pesan && (
        <p
          role="status"
          aria-live="polite"
          className={`text-xs ${status.ok ? "text-emerald-700" : "text-red-700"}`}
        >
          {status.pesan}
        </p>
      )}
    </form>
  );
}
