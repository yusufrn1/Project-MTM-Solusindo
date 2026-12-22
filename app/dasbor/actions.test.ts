import { describe, expect, it, vi } from "vitest";
import { revalidatePath, revalidateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";
import { buatItem, hapusItem } from "./actions";

vi.mock("@/lib/dal", () => ({
  ambilSesi: vi.fn(),
}));
vi.mock("@/lib/layanan/item", () => ({
  buatItemMilik: vi.fn(),
  hapusItemMilik: vi.fn(),
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

function form(isi: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(isi)) {
    fd.set(k, v);
  }
  return fd;
}

const awal = {};
const sah = {
  name: "Sensor Penghitung Pintu",
  category: "People Counting",
  description: "Perangkat penghitung pengunjung pintu masuk utama.",
  features: "Deteksi dua arah\nEkspor CSV",
  aktif: "on",
};

describe("buatItem (Server Action dasbor)", () => {
  it("tanpa sesi: ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await buatItem(awal, form(sah));

    expect(hasil).toEqual({ pesan: "Silakan masuk terlebih dahulu." });
    expect(buatItemMilik).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("pemilik diambil dari sesi, bukan dari formulir (anti mass assignment)", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });

    const hasil = await buatItem(awal, form({ ...sah, pemilikId: "u-2" }));

    expect(hasil).toEqual({ pesan: "Item berhasil ditambahkan." });
    expect(buatItemMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1", peran: "PENGGUNA" }),
      expect.objectContaining({
        name: sah.name,
        category: sah.category,
        description: sah.description,
        features: ["Deteksi dua arah", "Ekspor CSV"],
        aktif: true,
      }),
    );
    expect(revalidatePath).toHaveBeenCalledWith("/dasbor");
    expect(revalidatePath).toHaveBeenCalledWith("/katalog");
    expect(revalidateTag).toHaveBeenCalledWith("produk", "max");
  });

  it("masukan tidak valid ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });

    const hasil = await buatItem(awal, form({ ...sah, name: "ab" }));

    expect(hasil.pesan).toBe("Periksa kembali isian formulir.");
    expect(hasil.galat?.name).toEqual(["Nama produk minimal 3 karakter."]);
    expect(buatItemMilik).not.toHaveBeenCalled();
  });

  it("nama produk duplikat (P2002) mengembalikan galat field name", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });
    vi.mocked(buatItemMilik).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Unique constraint", {
        code: "P2002",
        clientVersion: "7.10.1",
      }),
    );

    const hasil = await buatItem(awal, form(sah));

    expect(hasil.pesan).toBe("Nama produk sudah digunakan.");
    expect(hasil.galat?.name).toEqual(["Nama produk sudah digunakan."]);
  });
});

describe("hapusItem (Server Action dasbor)", () => {
  it("tanpa sesi: ditolak dan DAL tidak dipanggil", async () => {
    vi.mocked(ambilSesi).mockResolvedValue(null);

    const hasil = await hapusItem({}, form({ id: "9001" }));

    expect(hasil).toEqual({
      ok: false,
      pesan: "Silakan masuk terlebih dahulu.",
    });
    expect(hapusItemMilik).not.toHaveBeenCalled();
  });

  it("ID tidak valid ditolak sebelum menyentuh DAL", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });

    const hasil = await hapusItem({}, form({ id: "abc" }));

    expect(hasil).toEqual({ ok: false, pesan: "ID item tidak valid." });
    expect(hapusItemMilik).not.toHaveBeenCalled();
  });

  it("menolak ketika item tidak ditemukan atau bukan milik pengguna", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });
    vi.mocked(hapusItemMilik).mockResolvedValueOnce(false);

    const hasil = await hapusItem({}, form({ id: "9002" }));

    expect(hasil).toEqual({ ok: false, pesan: "Item tidak ditemukan." });
    expect(hapusItemMilik).toHaveBeenCalledWith(
      expect.objectContaining({ id: "u-1", peran: "PENGGUNA" }),
      9002,
    );
  });

  it("berhasil menghapus item milik sendiri dan merevalidasi cache", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });
    vi.mocked(hapusItemMilik).mockResolvedValueOnce(true);

    const hasil = await hapusItem({}, form({ id: "9001" }));

    expect(hasil).toEqual({ ok: true, pesan: "Item berhasil dihapus." });
    expect(revalidatePath).toHaveBeenCalledWith("/dasbor");
    expect(revalidatePath).toHaveBeenCalledWith("/katalog");
    expect(revalidateTag).toHaveBeenCalledWith("produk", "max");
  });

  it("menolak penghapusan ketika item masih memiliki ulasan (P2003)", async () => {
    vi.mocked(ambilSesi).mockResolvedValue({
      id: "u-1",
      peran: "PENGGUNA",
      name: "Pengguna Satu",
      email: "pengguna1@uji.local",
    });
    vi.mocked(hapusItemMilik).mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError("Foreign key constraint", {
        code: "P2003",
        clientVersion: "7.10.1",
      }),
    );

    const hasil = await hapusItem({}, form({ id: "9001" }));

    expect(hasil).toEqual({
      ok: false,
      pesan: "Item tidak dapat dihapus karena masih memiliki ulasan.",
    });
  });
});
