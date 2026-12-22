# Dokumen Teknis Modul 12 — Pengujian Otomatis

Nama/NIM   : Yusuf Rizky Nugroho / 105224012  
Repositori : https://github.com/yusufrn1/Project-MTM-Solusindo (branch `praktikum/modul-12`)

---

## 1. Strategi Pengujian

### Pemetaan Entitas Produk
Entitas `Item` pada modul dipetakan ke model Prisma `Product` (`name`, `category`, `description`, `features`, `active`, `integrityTag`, `pemilikId` → `User.id`) pada produk **MTM Solusindo** dengan lapisan DAL di `lib/layanan/item.ts` dan `lib/dal/item.ts`, Server Actions di `app/dasbor/actions.ts`, `app/katalog/actions.ts`, dan `app/(auth)/actions.ts`, serta REST API di `/api/v1/products`, `/api/v1/products/[id]`, dan `/api/v1/pengguna`.

### Tabel Strategi Fitur Inti Berdasarkan Piramida Pengujian

| Fitur Inti | Unit Test (Vitest — `project: unit`) | Integration Test (Vitest + PostgreSQL `produk_uji` — `project: integrasi`) | End-to-End Test (Playwright + `next build/start`) | Skenario Negatif |
|---|---|---|---|---|
| **1. Pembuatan & Pengelolaan Produk (`Product`)** | Validasi `skemaProduk` & `skemaProdukApi` (`lib/skema.test.ts`: data sah, nilai batas 3/80 karakter & deskripsi 10 karakter, spasi saja, kategori palsu, field tambahan `pemilikId`), serta mocking Server Action `buatItem` & `hapusItem` (`app/dasbor/actions.test.ts`). | `buatItemMilik`, `daftarItemMilik`, `ambilItemMilik`, dan `hapusItemMilik` terhadap PostgreSQL `produk_uji` (`tests/integrasi/dal-item.test.ts`) untuk membuktikan query filter `pemilikId` & integritas HMAC. | Login sebagai `pengguna1` lalu mengisi formulir `/katalog/tambah`, redirect ke detail `/katalog/[id]`, dan memverifikasi produk baru tampil di halaman `/katalog` (`e2e/item.spec.ts`). | Mass assignment `pemilikId` ditolak skema (`z.strictObject`) & diabaikan Server Action; tanpa login ke `/katalog/tambah` dialihkan ke `/masuk`; `POST /api/v1/products` tanpa sesi → `401` dan tidak menambah baris; IDOR `pengguna1` ke item `9002` milik `pengguna2` (`PATCH`/`DELETE /api/v1/products/9002` → `404` & `/katalog/9002/ubah` → halaman 404 tanpa membocorkan data). |
| **2. Matriks Akses (RBAC) & Endpoint Admin Pengguna** | Tabel `it.each` 14 kasus pada `boleh(pengguna, izin)` dan `cakupanItem(pengguna)` di `lib/otorisasi.test.ts` (mencakup seluruh 6 izin untuk `PENGGUNA`, `ADMIN`, dan tamu `null`). | Verifikasi `ambilItemMilik` lintas kepemilikan oleh peran `ADMIN` terhadap item milik `pemilik-b` (`tests/integrasi/dal-item.test.ts`). | Kontrol positif `ADMIN` membaca `GET /api/v1/pengguna` → `200` memuat seluruh email sintetis (`e2e/akses.spec.ts`). | `PENGGUNA` (`pengguna1`) mengakses `GET /api/v1/pengguna` → `403` dan respons tidak mengandung `@uji.local` (`e2e/akses.spec.ts`). |
| **3. Autentikasi & Sesi (Better Auth)** | Mocking `auth.api.signInEmail`, `signUpEmail`, dan `signOut` pada `app/(auth)/actions.test.ts` untuk validasi input, galat seragam, dan redirect. | Pembuatan akun sintetis melalui `auth.api.signUpEmail` dan promosi peran via `prisma.user.update` pada `tests/fixture.ts`. | Setup project `e2e/auth.setup.ts` melakukan login nyata melalui halaman `/masuk` untuk 3 akun (`pengguna1`, `pengguna2`, `admin`) dan menyimpan sesi ke `storageState`. | Kredensial salah/input tidak valid selalu menghasilkan pesan seragam `"Email atau kata sandi salah."`; akses tanpa cookie sesi ditolak di middleware `proxy.ts` dan DAL `ambilSesi()`. |
| **4. Pencarian Katalog, RFC 9457, & Hardening HTTP** | Unit test helper RFC 9457 `problem()`, `badRequest()`, `validationProblem()`, `readJson()` (`lib/api/problem.test.ts`) serta logging keamanan `catatKejadian`/`samarkanEmail` (`lib/log-keamanan.test.ts`). | Uji `cariItem()` pada `tests/integrasi/dal-item.test.ts` terhadap basis data nyata. | Uji header keamanan HTTP pada `GET /` (`e2e/akses.spec.ts`). | Payload SQLi `%' OR 1=1 -- ` pada `cariItem()` mengembalikan `[]`; JSON rusak / `Content-Type` salah → `400`; `GET /` wajib memuat `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, dan tanpa `X-Powered-By`. |

### Alasan Pemilihan Lapisan untuk Setiap Fitur
- **Lapisan Unit (bawah piramida):** Dipilih untuk logika murni (`skemaProduk`, `boleh`, `cakupanItem`, `problem`, `samarkanEmail`) dan alur cabang Server Action (`buatItem`, `hapusItem`, `masuk`, `daftar`, `keluar`) dengan `vi.mock`. Uji berjalan dalam hitungan milidetik (total ~0,7 detik untuk 127 uji) tanpa ketergantungan jaringan atau basis data, sehingga langsung menunjuk baris kode yang rusak.
- **Lapisan Integrasi (tengah piramida):** Dipilih untuk fungsi DAL (`lib/layanan/item.ts`, `lib/dal/item.ts`) karena filter kepemilikan (`where: { id, ...cakupanItem(pengguna) }`), constraint PostgreSQL, dan kueri pencarian terparameter tidak dapat dibuktikan secara meyakinkan hanya dengan mocking Prisma.
- **Lapisan End-to-End (puncak piramida):** Dipilih secara selektif untuk alur inti pengguna lintas halaman async Server Component (`/katalog/tambah` → `/katalog/[id]` → `/katalog`), sesi cookie Better Auth nyata (`storageState`), serta pembuktian skenario akses tidak sah pada tingkat HTTP (`307 -> /masuk`, `401`, `403`, `404`) karena Vitest belum mendukung async Server Component Next.js dan penyerang dapat memanggil endpoint secara langsung.

---

## 2. Konfigurasi dan Data Uji

### Konfigurasi Vitest Dua Project (`vitest.config.mts`)
- **Project `unit`:** Menjalankan `{lib,app,components}/**/*.test.{ts,tsx}` serta suite unit non-DB yang sudah ada di `tests/` (`access-control`, `password`, `produk-validation`, `session-store`, `skema`, `ubah-produk-action`, `ubah-ulasan-action`, `crypto/*`, `eksternal/*`, `api/cuaca`). Tidak memuat `.env.test` dan tidak menyentuh basis data.
- **Project `integrasi`:** Menjalankan `tests/integrasi/**/*.test.ts`, memuat variabel lingkungan uji melalui `env: loadEnv(mode, process.cwd(), "")`, mendaftarkan `setupFiles: ["./tests/setup-integrasi.ts"]`, dan menyetel **`fileParallelism: false`**.
- **Alasan `fileParallelism: false`:** Seluruh berkas integration test berbagi satu basis data PostgreSQL uji (`produk_uji`). Bila beberapa berkas uji dijalankan paralel dan memanggil `bersihkanDb()` / `buatAkunUji()` secara bersamaan, akan terjadi *race condition* dan galat *unique constraint* pada `email` maupun data yang terhapus di tengah uji lain. Menyetel `fileParallelism: false` menjamin berkas integration test dieksekusi berurutan secara deterministik.

### Basis Data Uji, Penjaga `DATABASE_URL`, Fixture, dan Seed Sintetis
- **Basis data terpisah (`produk_uji`):** Disimpan pada `.env.test` (tidak di-commit; template contoh ada di `.env.test.example`). Pemisahan ini mencegah penghapusan/reset data pengembangan (`DATABASE_URL` di `.env`) ketika `bersihkanDb()` atau `prisma migrate reset --force` dijalankan.
- **Penjaga berlapis (`_uji`):**
  1. `scripts/cek-db-uji.ts` dijalankan paling awal di skrip `npm run db:uji`: keluar dengan kode `1` bila `.env.test` tidak ada atau nama basis data pada `DATABASE_URL` tidak memuat `_uji` (tanpa mencetak URL/kredensial).
  2. `tests/setup-integrasi.ts`: melempar galat sebelum uji berjalan bila `DATABASE_URL` tidak memuat `_uji`, meniru `server-only` (`vi.mock("server-only", () => ({}))`), dan memutus koneksi `prisma.$disconnect()` di `afterAll`.
  3. `bersihkanDb()` di `tests/fixture.ts`: memverifikasi kembali bahwa nama basis data memuat `_uji` sebelum menghapus tabel secara berurutan (`review` → `product` → `session` → `account` → `verification` → `user`).
- **Fixture & Seed Sintetis (`tests/fixture.ts` & `prisma/seed-uji.ts`):**
  - Seluruh akun memakai domain sintetis `@uji.local` dan sandi dari variabel lingkungan `SANDI_UJI` (bukan data nyata atau akun pribadi).
  - Karena produk memakai **Better Auth**, `buatAkunUji()` membuat akun melalui `auth.api.signUpEmail` di sisi server agar hashing sandi dan rekaman tabel `account` identik dengan produksi, lalu memperbarui kolom `role` via `prisma.user.update` untuk `ADMIN`.
  - `buatItemUji()` menghitung `integrityTag` HMAC-SHA-256 yang sah agar lolos `verifikasiIntegritasProduk()`.
  - `prisma/seed-uji.ts` mengisi 3 akun (`pengguna1@uji.local`, `pengguna2@uji.local`, `admin@uji.local`) dan 2 produk dengan ID tetap: `9001` (`Sensor Penghitung Pintu Utama`, milik `pengguna1`) dan `9002` (`Pembaca RFID Gudang Rahasia`, milik `pengguna2`), serta menyinkronkan *sequence* PostgreSQL `Product_id_seq` agar pembuatan produk baru saat E2E tidak bentrok ID.

### Konfigurasi Playwright (`playwright.config.ts`)
- Memuat `.env.test` via `dotenv` (`config({ path: ".env.test" })`) sebelum membangun dan menyalakan server uji pada **`PORT = 3100`** (terpisah dari `next dev` di port `3000`).
- **`setup` project (`e2e/auth.setup.ts`) & `storageState`:** Login dilakukan sekali untuk setiap akun (`pengguna1`, `pengguna2`, `admin`) dan cookie sesi disimpan ke `playwright/.auth/<akun>.json` (folder `playwright/.auth/` masuk `.gitignore`). Project `chromium` bergantung pada `setup` (`dependencies: ["setup"]`), dan uji tanpa login memakai `storageState: { cookies: [], origins: [] }`.
- **`webServer`:** Menjalankan `npm run build && npx next start -p 3100` dengan `timeout: 180_000` dan `reuseExistingServer: !process.env.CI` sehingga E2E selalu menguji build produksi dan menyalakan server baru pada mode CI (`CI=1`). `workers: 1` dan `fullyParallel: false` menjaga konsistensi satu basis data uji bersama.

---

## 3. Hasil Vitest

### Keluaran `npm run test:unit` (18 berkas lulus, 127 uji lulus)
```text
> mtm-solusindo@0.1.0 test:unit
> vitest run --project unit

 RUN  v5.1.2 D:/Yusuf/UPER/Semester5/Project_3_MataKuliah/Project-MTM-Solusindo

 ✓  unit  tests/crypto/product-attestation.test.ts (8 tests) 21ms
 ✓  unit  tests/crypto/key-lifecycle.test.ts (5 tests) 25ms
 ✓  unit  tests/eksternal/cuaca.test.ts (4 tests) 45ms
 ✓  unit  lib/api/problem.test.ts (6 tests) 54ms
 ✓  unit  tests/api/cuaca.test.ts (2 tests) 46ms
 ✓  unit  tests/crypto/product-integrity.test.ts (6 tests) 7ms
 ✓  unit  tests/ubah-produk-action.test.ts (1 test) 35ms
 ✓  unit  tests/ubah-ulasan-action.test.ts (4 tests) 40ms
 ✓  unit  lib/skema.test.ts (12 tests) 13ms
 ✓  unit  app/dasbor/actions.test.ts (9 tests) 44ms
 ✓  unit  tests/access-control.test.ts (13 tests) 54ms
 ✓  unit  tests/produk-validation.test.ts (18 tests) 13ms
 ✓  unit  tests/password.test.ts (5 tests) 287ms
 ✓  unit  tests/skema.test.ts (4 tests) 9ms
 ✓  unit  lib/otorisasi.test.ts (16 tests) 5ms
 ✓  unit  tests/session-store.test.ts (5 tests) 4ms
 ✓  unit  lib/log-keamanan.test.ts (2 tests) 4ms
 ✓  unit  app/(auth)/actions.test.ts (7 tests) 18ms

 Test Files  18 passed (18)
      Tests  127 passed (127)
   Duration  724ms
```

### Keluaran `npm run test:integrasi` (1 berkas lulus, 6 uji lulus)
```text
> mtm-solusindo@0.1.0 test:integrasi
> vitest run --project integrasi

 RUN  v5.1.2 D:/Yusuf/UPER/Semester5/Project_3_MataKuliah/Project-MTM-Solusindo

 ✓  integrasi  tests/integrasi/dal-item.test.ts (6 tests) 968ms
   ✓ DAL item dengan basis data uji (produk_uji) (6)
     ✓ daftarItemMilik hanya mengembalikan item milik pemanggil 335ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Duration  1.43s
```

### Bukti Uji Berubah Merah Ketika Kontrol Dirusak Dengan Sengaja

#### Uji Merah 1 — Sumber Pemilik Diubah ke `formData.get("pemilikId")` pada `app/dasbor/actions.ts`
Saat baris pemanggilan `buatItemMilik(pengguna, hasil.data)` diubah sementara menjadi `buatItemMilik({ ...pengguna, id: String(formData.get("pemilikId")) }, hasil.data)`, uji negatif anti *mass assignment* langsung gagal dengan selisih nilai ID persis:
```text
 FAIL   unit  app/dasbor/actions.test.ts > buatItem (Server Action dasbor) > pemilik diambil dari sesi, bukan dari formulir (anti mass assignment)
AssertionError: expected "vi.fn()" to be called with arguments: [ ObjectContaining{…}, …(1) ]

Received:

  1st vi.fn() call:

@@ -1,9 +1,9 @@
  [
    {
      "email": "pengguna1@uji.local",
-     "id": "u-1",
+     "id": "u-2",
      "name": "Pengguna Satu",
      "peran": "PENGGUNA",
    },
    {
      "aktif": true,

 ❯ app/dasbor/actions.test.ts:59:27
 Test Files  1 failed | 14 passed (15)
      Tests  1 failed | 110 passed (111)
```
Setelah kode dikembalikan ke `buatItemMilik(pengguna, hasil.data)`, seluruh unit test kembali hijau 100%.

#### Uji Merah 2 — Filter `...cakupanItem(pengguna)` Dihapus Sementara pada `ambilItemMilik` di `lib/layanan/item.ts`
Saat klausa `...cakupanItem(pengguna)` dihapus sementara dari `where` di `ambilItemMilik`, uji kepemilikan IDOR langsung gagal karena data milik `pemilik-b` terkembalikan ke `pemilik-a`:
```text
 FAIL   integrasi  tests/integrasi/dal-item.test.ts > DAL item dengan basis data uji (produk_uji) > item milik pengguna lain menghasilkan null pada ambilItemMilik
AssertionError: expected { id: 9014, …(7) } to be null

- Expected:
null

+ Received:
{
  "active": true,
  "category": "POS Systems",
  "createdAt": 2026-12-22T08:52:17.263Z,
  "description": "Data sintetis untuk pengujian otomatis Modul 12.",
  "features": [
    "Fitur sintetis uji",
  ],
  "id": 9014,
  "name": "Item Rahasia B",
  "pemilikId": "4widzFMxfagpFMECIJwqK1KCxIbwxCXY",
}

 ❯ tests/integrasi/dal-item.test.ts:35:48
 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
```
Setelah `...cakupanItem(pengguna)` dikembalikan, seluruh integration test kembali hijau 100%.

---

## 4. Hasil Playwright

### Keluaran `npx playwright test` (12 uji lulus: 3 setup + 9 chromium)
```text
Running 12 tests using 1 worker

  ok  1 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai pengguna1 (1.1s)
  ok  2 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai pengguna2 (276ms)
  ok  3 [setup] › e2e\auth.setup.ts:6:3 › masuk sebagai admin (270ms)
  ok  4 [chromium] › e2e\akses.spec.ts:6:3 › tanpa login › halaman tambah produk dialihkan ke /masuk (158ms)
  ok  5 [chromium] › e2e\akses.spec.ts:11:3 › tanpa login › POST /api/v1/products ditolak 401 dan tidak menambah item baru (177ms)
  ok  6 [chromium] › e2e\akses.spec.ts:37:3 › sebagai pengguna1 › peran salah: daftar pengguna ditolak 403 tanpa membocorkan email (60ms)
  ok  7 [chromium] › e2e\akses.spec.ts:45:3 › sebagai pengguna1 › objek milik pengguna2: PATCH /api/v1/products/9002 menghasilkan 404 tanpa data (57ms)
  ok  8 [chromium] › e2e\akses.spec.ts:55:3 › sebagai pengguna1 › objek milik pengguna2: DELETE /api/v1/products/9002 menghasilkan 404 tanpa data (62ms)
  ok  9 [chromium] › e2e\akses.spec.ts:63:3 › sebagai pengguna1 › objek milik pengguna2: halaman ubah /katalog/9002/ubah menampilkan 404 tanpa data (191ms)
  ok 10 [chromium] › e2e\akses.spec.ts:79:3 › sebagai admin (kontrol positif) › daftar pengguna dapat dibaca dengan status 200 (59ms)
  ok 11 [chromium] › e2e\akses.spec.ts:93:3 › header keamanan HTTP › GET / mengirim header keamanan dan tidak membocorkan X-Powered-By (55ms)
  ok 12 [chromium] › e2e\item.spec.ts:5:1 › pengguna menambah item melalui formulir dan melihatnya di katalog (842ms)

  12 passed (11.3s)
```

### Tabel Skenario Akses Tidak Sah dan Kontrol Positif

| Skenario | Permintaan | Akun | Status Diharapkan | Status Aktual | Asersi Tambahan & Alasan Status (RFC 9110) |
|---|---|---|---|---|---|
| Tanpa login (halaman) | `GET /katalog/tambah` | Tamu (`cookies: []`) | Dialihkan ke `/masuk` | Dialihkan ke `/masuk` | URL akhir cocok `/\/masuk/`; pengguna tanpa kredensial diarahkan untuk autentikasi. |
| Tanpa login (API) | `POST /api/v1/products` | Tamu (`cookies: []`) | `401` | `401` | `GET /api/v1/products?q=Produk%20Tanpa%20Sesi%20E2E` mengembalikan `[]` (tidak ada baris baru). `401 Unauthorized` dipakai sesuai RFC 9110 untuk permintaan tanpa kredensial sah. |
| Peran salah | `GET /api/v1/pengguna` | `pengguna1` (`PENGGUNA`) | `403` | `403` | Isi respons tidak memuat `@uji.local`. `403 Forbidden` dipakai karena pengguna terautentikasi tetapi tidak memiliki izin `pengguna:lihat`. |
| Objek milik pengguna lain (IDOR ubah) | `PATCH /api/v1/products/9002` | `pengguna1` (`PENGGUNA`) | `404` | `404` | Respons tidak memuat `"Pembaca RFID Gudang Rahasia"` dan server mencatat log `akses_ditolak`. `404 Not Found` dipilih (bukan `403`) agar keberadaan ID objek milik pengguna lain tidak dapat dienumerasi. |
| Objek milik pengguna lain (IDOR hapus) | `DELETE /api/v1/products/9002` | `pengguna1` (`PENGGUNA`) | `404` | `404` | Respons tidak memuat `"Pembaca RFID Gudang Rahasia"` dan produk `9002` tidak terhapus. |
| Objek milik pengguna lain (halaman ubah) | `GET /katalog/9002/ubah` | `pengguna1` (`PENGGUNA`) | Halaman 404 | UI `Produk Tidak Ditemukan` | Heading `"Produk Tidak Ditemukan"` tampil dan body tidak memuat `"Pembaca RFID Gudang Rahasia"`. |
| Kontrol positif admin | `GET /api/v1/pengguna` | `admin` (`ADMIN`) | `200` | `200` | Daftar memuat `pengguna1@uji.local`, `pengguna2@uji.local`, dan `admin@uji.local` — membuktikan uji `403` lulus bukan karena endpoint rusak. |

> **Catatan Kontrak Katalog Publik:** Pada produk MTM Solusindo, `GET /api/v1/products/[id]` memang bersifat publik untuk katalog (sesuai matriks akses `docs/keamanan.md`), sehingga kontrol IDOR diuji pada endpoint mutasi (`PATCH`/`DELETE /api/v1/products/9002`) dan halaman ubah (`/katalog/9002/ubah`).

### Tangkapan Layar Laporan HTML Playwright
Jalankan `npx playwright show-report` untuk membuka `playwright-report/index.html`, lalu simpan tangkapan layar ke `docs/praktikum/ss-modul-12/playwright-report.png` dan ganti placeholder berikut:

<!-- TODO: Tambahkan tangkapan layar laporan HTML Playwright di sini -->
`![Laporan HTML Playwright Modul 12](./ss-modul-12/playwright-report.png)`

---

## 5. Cakupan Kode dan Audit Dependensi

### Ringkasan Laporan Cakupan (`npm run test:cakupan`)
Pada eksekusi awal, cakupan global berada di **68,99% Lines** (di bawah ambang 70%) sehingga Vitest keluar dengan kode `1`. Alih-alih menurunkan ambang, ditambahkan uji bermakna untuk cabang fitur inti (`lib/api/problem.test.ts`, `lib/log-keamanan.test.ts`, `app/(auth)/actions.test.ts`, `buatItemMilik` + `cariItem` di `tests/integrasi/dal-item.test.ts`, serta cabang `P2003` pada `app/dasbor/actions.test.ts`). Hasil akhir lulus seluruh ambang (`lines >= 70%`, `branches >= 60%`):

| Berkas / Grup | % Stmts | % Branch | % Funcs | % Lines | Baris Belum Tercakup |
|---|---:|---:|---:|---:|---|
| **All files (Global)** | **76.74** | **65.99** | **80.00** | **77.51** | — (Memenuhi ambang Lines ≥ 70%, Branches ≥ 60%) |
| `app/(auth)/actions.ts` | 91.30 | 66.66 | 100.00 | 91.30 | `64, 92` (re-throw galat non-APIError tak terduga) |
| `app/dasbor/actions.ts` | 88.63 | 71.87 | 100.00 | 88.63 | `51, 79-80, 121-122` (cabang fallback error 500 & izin tak dikenal) |
| `app/katalog/actions.ts` | 73.33 | 45.45 | 85.71 | 73.97 | Cabang error tak terduga & `P2025` pada `ubahProduk`/`hapusProduk` |
| `lib/otorisasi.ts` | 100.00 | 100.00 | 100.00 | 100.00 | — |
| `lib/layanan/item.ts` | 100.00 | 100.00 | 100.00 | 100.00 | — |
| `lib/log-keamanan.ts` | 100.00 | 100.00 | 100.00 | 100.00 | — |
| `lib/api/problem.ts` | 100.00 | 71.42 | 100.00 | 100.00 | `16, 56` (branch opsional `instance` kosong / header kosong) |
| `lib/skema.ts` | 86.66 | 100.00 | 50.00 | 86.66 | `114, 124` (transform `skemaQueryProdukApi` & refine `skemaPatchProdukApi`) |
| `lib/dal/item.ts` | 33.33 | 100.00 | 50.00 | 33.33 | `23-24` (`cariItemRaw` tidak dipakai oleh endpoint aktif) |
| `lib/dal.ts`, `lib/sesi.ts`, `lib/layanan/produk.ts` | 0.00 | — | 0.00 | 0.00 | Wrapper `next/headers` (`headers()`, `cookies()`) & `"use cache"` Next.js yang diverifikasi di lapisan E2E Playwright |

**Analisis baris yang belum tercakup:** Sebagian besar baris yang belum tersentuh di Vitest adalah (1) pembungkus runtime Next.js (`headers()`, `cookies()`, `cacheLife`/`cacheTag` `"use cache"`) di `lib/dal.ts` dan `lib/layanan/produk.ts` yang justru diuji secara nyata melalui Playwright pada build produksi, (2) blok `catch` fallback galat tak terduga (500), serta (3) fungsi alternatif `cariItemRaw` di `lib/dal/item.ts`. Seluruh jalur kontrol akses inti (`lib/otorisasi.ts`, `lib/layanan/item.ts`, `lib/log-keamanan.ts`, `lib/api/problem.ts`) telah mencapai 100% baris.

### Keluaran `npm audit --omit=dev --audit-level=high` dan Tindak Lanjut
Keluaran lengkap tersimpan di [`docs/bukti/audit-modul-12.txt`](../bukti/audit-modul-12.txt) dengan **kode keluar `1`** (`6 vulnerabilities: 2 moderate, 4 high`):

| Paket | Tingkat | Advisory & Akar Masalah | Tindak Lanjut & Mitigasi |
|---|---|---|---|
| `effect <=3.22.0` | **High** | `GHSA-7589-6fvf-x4pw` (ReDoS pada `Schema.TemplateLiteral`), dependensi transitif `@prisma/config` → `prisma@7.10.1`. | Tidak menjalankan `npm audit fix --force` karena akan menurunkan `prisma` ke `6.19.3` (*breaking change*). Produk tidak mengekspos input pengguna ke `Schema.TemplateLiteral` `effect`; dipantau mingguan via Dependabot menunggu patch Prisma 7. |
| `mysql2 <=3.24.6` | **High** | `GHSA-f763-mv98-7rv9` (SQLi pada mode MySQL `NO_BACKSLASH_ESCAPES`), dependensi transitif `prisma@7.10.1`. | Tidak menjalankan `npm audit fix --force` (menurunkan ke Prisma 6). **Tidak tereksploitasi** pada produk karena basis data yang dipakai adalah **PostgreSQL** (`@prisma/adapter-pg`), bukan MySQL. |
| `next 16.0.0 - 16.4.4` | Moderate | 7 advisory moderate pada `next@16.4.1`; perbaikan di `next@16.5.3`. | Di bawah ambang `high`; pembaruan minor `next` dijadwalkan terpisah setelah verifikasi *Cache Components* dan dipantau via Dependabot. |
| `semver 7.0.0 - 7.8.5` | Moderate | ReDoS pada range parsing (`sharp/node_modules/semver`). | Di bawah ambang `high`; tidak menerima rentang semver dari input pengguna. |

Seluruh triase dan mitigasi ini juga telah disinkronkan pada [`docs/keamanan.md`](../keamanan.md).

### Isi `.github/dependabot.yml`
```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
```

---

## 6. Kendala dan Penyelesaian

1. **Bentrok binary `dotenv` antara `dotenv@18` dan `dotenv-cli`:** Paket `dotenv@18.0.9` di `dependencies` turut mendaftarkan binary `dotenv` sehingga `dotenv -e .env.test -- ...` menampilkan usage milik `dotenv@18`, bukan `dotenv-cli`. **Penyelesaian:** Memakai binary eksplisit `dotenv-cli -e .env.test -- ...` (yang juga disediakan oleh `dotenv-cli`) pada skrip `db:uji` di `package.json`.
2. **Konflik *peer dependency* saat menaikkan Vitest 3 ke Vitest 5:** `vitest@5.1.2` mensyaratkan `@types/node@^22 || >=24` sementara `package.json` sebelumnya mengunci `@types/node@^20`, dan `@vitejs/plugin-react@6` mensyaratkan `vite@^8`. **Penyelesaian:** Memperbarui `@types/node@^24` (selaras dengan Node.js `v24.24.0`), `vite@^8`, `vitest@^5.1.2`, dan `@vitest/coverage-v8@^5.1.2` terlebih dahulu, baru memasang `@vitejs/plugin-react`, `jsdom`, Testing Library, dan `@playwright/test`.
3. **Galat `server-only` saat menjalankan `prisma/seed-uji.ts` dengan `tsx`:** `lib/prisma.ts` dan `lib/data.ts` mengimpor `"server-only"` yang melempar error di luar Next.js. **Penyelesaian:** Menjalankan seed dengan `tsx --conditions=react-server prisma/seed-uji.ts` sehingga Node memilih export `./empty.js` pada `server-only` tanpa menghapus `import "server-only"` dari kode produk.
4. **`z.strictObject` berinteraksi dengan field internal React Server Action (`$ACTION_ID_...`):** Mengubah `skemaProduk` menjadi `z.strictObject` dapat menolak field tersembunyi bawaan Next.js jika Server Action memakai `Object.fromEntries(formData.entries())`. **Penyelesaian:** Menambahkan helper `masukanFormProduk(formData)` di `app/dasbor/actions.ts` dan `app/katalog/actions.ts` yang hanya memetik field formulir sah (`name`, `category`, `description`, `features`, `aktif`), sehingga `pemilikId` dari formulir diabaikan oleh Server Action sekaligus tetap ditolak langsung oleh `skemaProduk.safeParse(...)`.
5. **Streaming `<Suspense>` + `notFound()` pada `/katalog/9002/ubah`:** Karena `notFound()` dipanggil di dalam boundary `<Suspense>`, status HTTP awal sudah terkirim `200` sebelum fallback selesai, lalu Next.js merender halaman 404 (`Produk Tidak Ditemukan`). **Penyelesaian:** Status HTTP `404` persis dibuktikan pada endpoint REST `PATCH /api/v1/products/9002` dan `DELETE /api/v1/products/9002`, sedangkan halaman `/katalog/9002/ubah` diverifikasi menampilkan heading `"Produk Tidak Ditemukan"` tanpa membocorkan nama produk `pengguna2`.
6. **Penolakan Prisma 7 AI Guard pada `prisma migrate reset --force`:** Prisma 7 mendeteksi pemanggilan dari agen AI dan menolak menjalankan `migrate reset`. **Penyelesaian:** Tidak mengakali pengamanan; perintah `npm run db:uji` dijalankan langsung oleh mahasiswa di terminal lokal terhadap basis data `produk_uji`.
7. **Peringatan ESLint pada folder `coverage/` hasil laporan v8:** Setelah `npm run test:cakupan`, `eslint` sempat memindai `coverage/init.js` dan `coverage/theme.js`. **Penyelesaian:** Menambahkan `coverage/**`, `playwright-report/**`, `test-results/**`, dan `generated/**` ke `globalIgnores` pada `eslint.config.mjs`.

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan:** Antigravity (model Gemini).
- **Perintah utama:** Meminta pemetaan struktur repo MTM Solusindo terhadap Modul 12, konfigurasi Vitest 5 (dua project `unit` & `integrasi`) dan Playwright, penulisan unit test (`skema`, `otorisasi`, mocking Server Actions, RFC 9457, logging), integration test DAL + fixture Better Auth, E2E test Playwright (alur inti & skenario akses tidak sah), laporan cakupan v8, audit dependensi, konfigurasi Dependabot, dan penyusunan Dokumen Teknis.
- **Bagian yang dibuat/dibantu AI:** Konfigurasi `vitest.config.mts`, `playwright.config.ts`, `.github/dependabot.yml`, `.env.test.example`, skrip penjaga `scripts/cek-db-uji.ts`, penambahan fungsi DAL `ambilItemMilik`, penyesuaian `z.strictObject` pada `lib/skema.ts`, seluruh berkas uji baru (`lib/skema.test.ts`, `lib/otorisasi.test.ts`, `lib/api/problem.test.ts`, `lib/log-keamanan.test.ts`, `app/dasbor/actions.test.ts`, `app/(auth)/actions.test.ts`, `tests/setup-integrasi.ts`, `tests/fixture.ts`, `tests/integrasi/dal-item.test.ts`, `prisma/seed-uji.ts`, `e2e/auth.setup.ts`, `e2e/item.spec.ts`, `e2e/akses.spec.ts`), serta draf `docs/praktikum/modul-12.md`.
- **Cara verifikasi:**
  1. Menjalankan `npm run db:uji` secara manual di terminal lokal mahasiswa terhadap basis data `produk_uji` dan memeriksa seluruh migrasi + seed 3 akun dan 2 item sintetis.
  2. Membuktikan dua **uji merah** dengan merusak kontrol secara sengaja: (a) mengubah pemilik pada `app/dasbor/actions.ts` menjadi `formData.get("pemilikId")` hingga gagal di `app/dasbor/actions.test.ts`, dan (b) menghapus `...cakupanItem(pengguna)` pada `ambilItemMilik` di `lib/layanan/item.ts` hingga gagal di `tests/integrasi/dal-item.test.ts`, lalu mengembalikan keduanya dan memastikan seluruh uji hijau kembali.
  3. Menjalankan nyata `npm run lint`, `npx tsc --noEmit`, `npm run test:unit`, `npm run test:integrasi`, `npm run test:cakupan`, `npx playwright test`, dan `npm audit --omit=dev --audit-level=high`, serta memverifikasi `git status`, `git diff`, dan `git check-ignore` agar `.env.test` dan `playwright/.auth/` tidak ikut ter-commit.
