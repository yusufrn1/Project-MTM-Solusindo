import { keluar } from "@/app/(auth)/actions";

export default function TombolKeluar() {
  return (
    <form action={keluar}>
      <button
        type="submit"
        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
      >
        Keluar
      </button>
    </form>
  );
}
