import { ambilCuaca } from "@/lib/eksternal/cuaca";

function formatJamWib(waktu: string): string {
  const cocok = waktu.match(/T(\d{2}:\d{2})/);
  if (cocok) {
    return cocok[1];
  }

  const tanggal = new Date(waktu);
  if (Number.isNaN(tanggal.getTime())) {
    return waktu;
  }

  return tanggal.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Jakarta",
  });
}

export default async function KartuCuaca() {
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return (
      <p
        role="status"
        className="mt-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
      >
        Informasi kondisi suhu operasional dari Open-Meteo sedang tidak tersedia.
        Katalog produk tetap dapat digunakan secara normal.
      </p>
    );
  }

  const jam = formatJamWib(cuaca.waktu);
  const rekomendasi =
    cuaca.suhuC > 32
      ? "Suhu tinggi — pertimbangkan perangkat kelas industrial tahan panas (RFID Solutions / Data Collection)."
      : "Suhu normal — sesuai untuk perangkat operasional indoor (People Counting, POS Systems, Barcode Scanners).";

  return (
    <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-slate-700">
      <p>
        Kondisi lingkungan operasional (Jakarta):{" "}
        <span className="font-semibold text-slate-900">{cuaca.suhuC} °C</span>{" "}
        (pukul {jam} WIB, sumber Open-Meteo)
      </p>
      <p className="mt-1 text-xs text-slate-600">{rekomendasi}</p>
    </div>
  );
}
