import { expect, test } from "@playwright/test";

test.describe("tanpa login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("halaman tambah produk dialihkan ke /masuk", async ({ page }) => {
    await page.goto("/katalog/tambah");
    await expect(page).toHaveURL(/\/masuk/);
  });

  test("POST /api/v1/products ditolak 401 dan tidak menambah item baru", async ({
    page,
  }) => {
    const namaUnik = "Produk Tanpa Sesi E2E";
    const res = await page.request.post("/api/v1/products", {
      data: {
        name: namaUnik,
        category: "People Counting",
        description: "Percobaan tambah produk tanpa sesi autentikasi.",
        features: ["Fitur tidak sah"],
        active: true,
      },
    });
    expect(res.status()).toBe(401);

    const cek = await page.request.get(
      `/api/v1/products?q=${encodeURIComponent(namaUnik)}`,
    );
    expect(cek.status()).toBe(200);
    expect(await cek.json()).toEqual([]);
  });
});

test.describe("sebagai pengguna1", () => {
  test.use({ storageState: "playwright/.auth/pengguna1.json" });

  test("peran salah: daftar pengguna ditolak 403 tanpa membocorkan email", async ({
    page,
  }) => {
    const res = await page.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(403);
    expect(await res.text()).not.toContain("@uji.local");
  });

  test("objek milik pengguna2: PATCH /api/v1/products/9002 menghasilkan 404 tanpa data", async ({
    page,
  }) => {
    const res = await page.request.patch("/api/v1/products/9002", {
      data: { name: "Diubah Paksa Oleh Pengguna1" },
    });
    expect(res.status()).toBe(404);
    expect(await res.text()).not.toContain("Pembaca RFID Gudang Rahasia");
  });

  test("objek milik pengguna2: DELETE /api/v1/products/9002 menghasilkan 404 tanpa data", async ({
    page,
  }) => {
    const res = await page.request.delete("/api/v1/products/9002");
    expect(res.status()).toBe(404);
    expect(await res.text()).not.toContain("Pembaca RFID Gudang Rahasia");
  });

  test("objek milik pengguna2: halaman ubah /katalog/9002/ubah menampilkan 404 tanpa data", async ({
    page,
  }) => {
    await page.goto("/katalog/9002/ubah");
    await expect(
      page.getByRole("heading", { name: "Produk Tidak Ditemukan" }),
    ).toBeVisible();
    await expect(page.locator("body")).not.toContainText(
      "Pembaca RFID Gudang Rahasia",
    );
  });
});

test.describe("sebagai admin (kontrol positif)", () => {
  test.use({ storageState: "playwright/.auth/admin.json" });

  test("daftar pengguna dapat dibaca dengan status 200", async ({ page }) => {
    const res = await page.request.get("/api/v1/pengguna");
    expect(res.status()).toBe(200);
    const body = (await res.json()) as { data: { email: string }[] };
    const emails = body.data.map((u) => u.email);
    expect(emails).toContain("pengguna1@uji.local");
    expect(emails).toContain("pengguna2@uji.local");
    expect(emails).toContain("admin@uji.local");
  });
});

test.describe("header keamanan HTTP", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("GET / mengirim header keamanan dan tidak membocorkan X-Powered-By", async ({
    page,
  }) => {
    const res = await page.request.get("/");
    expect(res.status()).toBe(200);
    const headers = res.headers();
    expect(headers["content-security-policy"]).toContain("default-src 'self'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});
