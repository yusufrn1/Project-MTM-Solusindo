import { beforeEach, describe, expect, it } from "vitest";
import { cariItem } from "@/lib/dal/item";
import {
  ambilItemMilik,
  buatItemMilik,
  daftarItemMilik,
  hapusItemMilik,
} from "@/lib/layanan/item";
import type { Pengguna } from "@/lib/otorisasi";
import { prisma } from "@/lib/prisma";
import { bersihkanDb, buatAkunUji, buatItemUji } from "../fixture";

let a: Pengguna;
let b: Pengguna;

beforeEach(async () => {
  await bersihkanDb();
  const userA = await buatAkunUji("pemilik-a");
  const userB = await buatAkunUji("pemilik-b");
  a = { id: userA.id, peran: "PENGGUNA" };
  b = { id: userB.id, peran: "PENGGUNA" };
  await buatItemUji(a.id, "Sensor Penghitung A", "People Counting");
});

describe("DAL item dengan basis data uji (produk_uji)", () => {
  it("daftarItemMilik hanya mengembalikan item milik pemanggil", async () => {
    await buatItemUji(b.id, "Pembaca RFID B", "RFID Solutions");

    const hasil = await daftarItemMilik(a);

    expect(hasil.map((i) => i.name)).toEqual(["Sensor Penghitung A"]);
  });

  it("item milik pengguna lain menghasilkan null pada ambilItemMilik", async () => {
    const milikB = await buatItemUji(b.id, "Item Rahasia B", "POS Systems");

    expect(await ambilItemMilik(a, milikB.id)).toBeNull();
  });

  it("menghapus item milik pengguna lain tidak menghapus apa pun", async () => {
    const milikB = await buatItemUji(
      b.id,
      "Jangan Dihapus B",
      "Barcode Scanners",
    );

    const terhapus = await hapusItemMilik(a, milikB.id);

    expect(terhapus).toBe(false);
    expect(await prisma.product.count({ where: { id: milikB.id } })).toBe(1);
  });

  it("ADMIN dapat mengambil item lintas kepemilikan", async () => {
    const adminUser = await buatAkunUji("admin-dal", "ADMIN");
    const admin: Pengguna = { id: adminUser.id, peran: "ADMIN" };
    const milikB = await buatItemUji(b.id, "Item Milik B Untuk Admin");

    const hasil = await ambilItemMilik(admin, milikB.id);

    expect(hasil?.id).toBe(milikB.id);
    expect(hasil?.name).toBe("Item Milik B Untuk Admin");
  });

  it("buatItemMilik menyimpan produk dengan pemilikId dari pengguna pemanggil", async () => {
    const baru = await buatItemMilik(a, {
      name: "Scanner Gudang A",
      category: "Barcode Scanners",
      description: "Pemindai barcode 2D untuk stok gudang.",
      features: ["Bluetooth", "Tahan jatuh"],
      aktif: true,
    });

    expect(baru.pemilikId).toBe(a.id);
    expect(baru.name).toBe("Scanner Gudang A");
  });

  it("cariItem menemukan produk aktif dan aman terhadap payload SQLi", async () => {
    const ditemukan = await cariItem("Sensor");
    expect(ditemukan.map((i) => i.name)).toEqual(["Sensor Penghitung A"]);

    const sqli = await cariItem("%' OR 1=1 -- ");
    expect(sqli).toEqual([]);
  });
});
