export type Peran = "PENGGUNA" | "ADMIN";

export type Pengguna = {
  id: string;
  peran: Peran;
};

export const IZIN = {
  "item:buat": ["PENGGUNA", "ADMIN"],
  "item:kelola-semua": ["ADMIN"],
  "ulasan:kelola": ["ADMIN"],
  "pengguna:lihat": ["ADMIN"],
  "pengguna:ubah-peran": ["ADMIN"],
  "kunci:kelola": ["ADMIN"],
} as const satisfies Record<string, readonly Peran[]>;

export type Izin = keyof typeof IZIN;

export function boleh(
  pengguna: Pengguna | null | undefined,
  izin: Izin,
): boolean {
  if (!pengguna) return false;
  return (IZIN[izin] as readonly Peran[]).includes(pengguna.peran);
}

export function cakupanItem(
  pengguna: Pengguna,
): { pemilikId?: string } {
  return boleh(pengguna, "item:kelola-semua")
    ? {}
    : { pemilikId: pengguna.id };
}
