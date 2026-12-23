import { describe, expect, it } from "vitest";
import { boleh, cakupanItem, type Izin, type Peran } from "./otorisasi";

describe("matriks akses boleh(pengguna, izin)", () => {
  const kasus: readonly (readonly [Peran | null, Izin, boolean])[] = [
    ["PENGGUNA", "item:buat", true],
    ["PENGGUNA", "item:kelola-semua", false],
    ["PENGGUNA", "ulasan:kelola", false],
    ["PENGGUNA", "pengguna:lihat", false],
    ["PENGGUNA", "pengguna:ubah-peran", false],
    ["PENGGUNA", "kunci:kelola", false],
    ["ADMIN", "item:buat", true],
    ["ADMIN", "item:kelola-semua", true],
    ["ADMIN", "ulasan:kelola", true],
    ["ADMIN", "pengguna:lihat", true],
    ["ADMIN", "pengguna:ubah-peran", true],
    ["ADMIN", "kunci:kelola", true],
    [null, "item:buat", false],
    [null, "pengguna:lihat", false],
  ];

  it.each(kasus)("%s, izin %s: %s", (peran, izin, hasil) => {
    const pengguna = peran ? { id: "u-1", peran } : null;
    expect(boleh(pengguna, izin)).toBe(hasil);
  });
});

describe("cakupanItem(pengguna)", () => {
  it("membatasi PENGGUNA hanya pada pemilikId miliknya", () => {
    expect(cakupanItem({ id: "u-1", peran: "PENGGUNA" })).toEqual({
      pemilikId: "u-1",
    });
  });

  it("memberikan cakupan penuh (tanpa filter pemilikId) untuk ADMIN", () => {
    expect(cakupanItem({ id: "u-admin", peran: "ADMIN" })).toEqual({});
  });
});
