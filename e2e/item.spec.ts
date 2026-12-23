import { expect, test } from "@playwright/test";

test.use({ storageState: "playwright/.auth/pengguna1.json" });

test("pengguna menambah item melalui formulir dan melihatnya di katalog", async ({
  page,
}) => {
  const namaProduk = "Sensor Taman Pintar E2E";

  await page.goto("/katalog/tambah");
  await page.getByLabel("Nama produk").fill(namaProduk);
  await page.getByLabel("Kategori").selectOption("People Counting");
  await page
    .getByLabel("Deskripsi")
    .fill("Perangkat sensor sintetis hasil uji end-to-end Playwright.");
  await page
    .getByLabel("Fitur produk")
    .fill("Deteksi otomatis\nLaporan harian");
  await page.getByLabel("Tampilkan produk di katalog").check();
  await page.getByRole("button", { name: "Simpan produk" }).click();

  await expect(page).toHaveURL(/\/katalog\/\d+/);
  await expect(
    page.getByRole("heading", { name: namaProduk }),
  ).toBeVisible();

  await page.goto("/katalog");
  await expect(
    page.getByRole("heading", { name: namaProduk }),
  ).toBeVisible();
});
