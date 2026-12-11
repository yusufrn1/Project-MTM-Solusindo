export default function KatalogLoading() {
  return (
    <main aria-busy="true">
      <span className="sr-only">Memuat katalog…</span>

      <section className="bg-gradient-to-br from-blue-950 to-blue-800 px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-7xl animate-pulse space-y-4">
          <div className="h-4 w-32 rounded bg-blue-700/80" />
          <div className="h-10 w-80 max-w-full rounded bg-blue-700/80" />
          <div className="h-5 w-96 max-w-full rounded bg-blue-700/60" />
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-14 sm:py-16">
        <div className="mb-8 animate-pulse space-y-3">
          <div className="h-7 w-48 rounded bg-slate-200" />
          <div className="h-4 w-96 max-w-full rounded bg-slate-200" />
          <div className="h-10 w-80 max-w-full rounded-lg bg-slate-200" />
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white animate-pulse"
            >
              <div className="aspect-[4/3] bg-slate-200" />
              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between">
                  <div className="h-5 w-28 rounded bg-slate-200" />
                  <div className="h-4 w-16 rounded bg-slate-200" />
                </div>
                <div className="h-6 w-3/4 rounded bg-slate-200" />
                <div className="h-4 w-full rounded bg-slate-200" />
                <div className="h-4 w-5/6 rounded bg-slate-200" />
                <div className="pt-4">
                  <div className="h-4 w-36 rounded bg-slate-200" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
