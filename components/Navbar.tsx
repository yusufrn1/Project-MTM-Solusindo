import { Suspense } from "react";
import Link from "next/link";
import TautanNav from "./TautanNav";
import TombolKeluar from "./TombolKeluar";

export default function Navbar() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav
        aria-label="Navigasi utama"
        className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-6 py-5 sm:flex-row sm:items-center sm:justify-between"
      >
        <Link href="/" className="text-lg font-extrabold text-blue-950">
          MTM SOLUSINDO
        </Link>

        <div className="flex flex-wrap items-center gap-4 text-sm font-medium">
          <Suspense fallback={<div className="h-5 w-48" aria-hidden="true" />}>
            <TautanNav />
          </Suspense>
          <TombolKeluar />
        </div>
      </nav>
    </header>
  );
}