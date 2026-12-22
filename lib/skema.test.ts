import { describe, expect, it } from "vitest";
import { skemaProduk, skemaProdukApi } from "./skema";

const sah = {
  name: "Sensor Penghitung Pengunjung",
  category: "People Counting",
  description: "Pemantauan jumlah pengunjung ritel secara real-time.",
  features: "Akurasi tinggi\nIntegrasi dashboard",
  aktif: "on",
};

describe("skemaProduk", () => {
  it.each([
    ["data lengkap", sah],
    ["nama tepat 3 karakter (nilai batas bawah)", { ...sah, name: "abc" }],
    [
      "nama tepat 80 karakter (nilai batas atas)",
      { ...sah, name: "A".repeat(80) },
    ],
    [
      "deskripsi tepat 10 karakter (nilai batas bawah)",
      { ...sah, description: "1234567890" },
    ],
  ])("menerima %s", (_, data) => {
    const hasil = skemaProduk.safeParse(data);
    expect(hasil.success).toBe(true);
  });

  it.each([
    ["nama 2 karakter", { ...sah, name: "ab" }, "name"],
    ["nama hanya spasi", { ...sah, name: "   " }, "name"],
    ["nama 81 karakter", { ...sah, name: "A".repeat(81) }, "name"],
    [
      "kategori di luar pilihan",
      { ...sah, category: "Transportasi" },
      "category",
    ],
    ["deskripsi 9 karakter", { ...sah, description: "123456789" }, "description"],
    ["fitur hanya spasi", { ...sah, features: "   " }, "features"],
  ])("menolak %s pada field yang tepat", (_, data, field) => {
    const hasil = skemaProduk.safeParse(data);
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.path).toEqual([field]);
  });

  it("menolak field tambahan pemilikId (mass assignment)", () => {
    const hasil = skemaProduk.safeParse({ ...sah, pemilikId: "u-lain" });
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.code).toBe("unrecognized_keys");
  });
});

describe("skemaProdukApi", () => {
  const apiSah = {
    name: "RFID Reader Pro",
    category: "RFID Solutions",
    description: "Pembaca RFID UHF untuk gudang industri.",
    features: ["Jarak baca 8 meter"],
    active: true,
  };

  it("menolak field tambahan pemilikId pada payload JSON API", () => {
    const hasil = skemaProdukApi.safeParse({ ...apiSah, pemilikId: "u-lain" });
    expect(hasil.success).toBe(false);
    expect(hasil.error?.issues[0]?.code).toBe("unrecognized_keys");
  });
});
