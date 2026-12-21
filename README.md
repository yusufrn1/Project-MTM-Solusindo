# MTM Solusindo — Technology Product Catalog

## Milestone 3 (v0.3)

**MTM Solusindo** melanjutkan prototipe katalog produk teknologi dari `v0.1` (antarmuka responsif) dan `v0.2` (PostgreSQL/Prisma CRUD + validasi Zod + HMAC-SHA-256) menjadi aplikasi web terintegrasi dengan **RESTful API v1 (RFC 9457)**, **integrasi layanan eksternal Open-Meteo**, **autentikasi Better Auth**, **otorisasi berbasis peran (RBAC) & kontrol kepemilikan objek (anti-IDOR)**, serta **mitigasi dan pengujian keamanan OWASP Top 10:2025**.

Seluruh fitur CRUD produk dan ulasan dari Milestone 2 tetap dipertahankan dan kini dilindungi oleh autentikasi, otorisasi sisi server, verifikasi integritas HMAC-SHA-256, serta pengujian otomatis Vitest.

---

### Perkembangan Produk (`v0.1` → `v0.2` → `v0.3`)

- **v0.1 (Milestone 1):** Katalog antarmuka responsif (Beranda, Katalog, Kontak) dengan komponen reusable, validasi form sisi klien, dan fondasi modul kriptografi HMAC-SHA-256.
- **v0.2 (Milestone 2):** Next.js App Router, Server Actions, validasi Zod server-side, PostgreSQL + Prisma ORM 7, relasi satu-ke-banyak `Product`–`Review`, CRUD kedua entitas, integrasi HMAC-SHA-256 pada `Product.integrityTag`, serta 11 tes integrasi DB.
- **v0.3 (Milestone 3):**
  - **RESTful API `/api/v1/*`** (7 endpoint / operasi lintas 5 resource) dengan paginasi, pencarian terparameter `?q=`, caching Next.js (`use cache` + `revalidateTag("produk", "max")`), dan respons galat standar **RFC 9457 Problem Details** (`application/problem+json`).
  - **Dokumentasi OpenAPI 3.1** pada [`docs/api/openapi.yaml`](docs/api/openapi.yaml) (tervalidasi Redocly) dan halaman HTML [`docs/api/index.html`](docs/api/index.html).
  - **Integrasi layanan eksternal Open-Meteo** (`lib/eksternal/cuaca.ts`, `GET /api/v1/cuaca`, `components/KartuCuaca.tsx`) untuk menampilkan kondisi suhu lingkungan operasional perangkat beserta rekomendasi kategori pada halaman katalog, lengkap dengan indikator loading (`Suspense`), timeout 3 detik, dan penanganan galat anggun (`503` + fallback UI).
  - **Autentikasi & Otorisasi Server-Side:** Better Auth (`1.7.30`) + PostgreSQL, dua peran (`PENGGUNA` dan `ADMIN`), *Data Access Layer* (`lib/dal.ts`), matriks izin *deny-by-default* (`lib/otorisasi.ts`), dan kontrol kepemilikan objek (`cakupanItem()`) pada API dan Server Actions.
  - **Keamanan OWASP Top 10:2025:** Mitigasi dan bukti sebelum/sesudah untuk 6 kategori (`A01`, `A02`, `A03`, `A05` SQLi & XSS, `A07`, `A09`) terdokumentasi di [`docs/keamanan.md`](docs/keamanan.md) dan [`docs/bukti/`](docs/bukti/).
  - **Pengujian Otomatis Vitest:** 16 berkas uji (95 tes lulus) mencakup endpoint API, kasus kesalahan RFC 9457, integrasi layanan eksternal, kontrol akses (tanpa sesi, peran salah, anti-IDOR), validasi, dan kriptografi.

---

### Arsitektur Aplikasi (`v0.3`)

```text
Browser (UI Responsif + Form + Suspense Loading)
   │
   ├──► proxy.ts (pengalihan optimistik berbasis cookie sesi)
   │
   ├──► Halaman App Router & Server Actions
   │       ├── /katalog, /katalog/[id], /katalog/tambah, /katalog/[id]/ubah
   │       ├── /dasbor (CRUD item milik sendiri / semua untuk ADMIN)
   │       ├── /masuk, /daftar (Better Auth Server Actions)
   │       └── /kontak, /tentang
   │
   ├──► REST API v1 (/api/v1/*) & Auth (/api/auth/[...all])
   │       ├── GET, POST   /api/v1/products        (paginasi, filter, ?q=, create berotorisasi)
   │       ├── GET, PATCH, DELETE /api/v1/products/[id] (detail HMAC, update/delete anti-IDOR)
   │       ├── GET         /api/v1/products/[id]/reviews (daftar ulasan produk)
   │       ├── GET         /api/v1/pengguna        (daftar akun DTO minimal, khusus ADMIN)
   │       └── GET         /api/v1/cuaca           (proxy Open-Meteo, Cache-Control: no-store)
   │
   ├──► Lapisan Keamanan & Layanan Server (`server-only`)
   │       ├── lib/dal.ts & lib/otorisasi.ts       (verifikasi sesi DB, RBAC, cakupanItem)
   │       ├── lib/api/problem.ts                  (respons kesalahan RFC 9457)
   │       ├── lib/log-keamanan.ts                 (log JSON login_gagal & akses_ditolak)
   │       ├── lib/crypto/product-integrity.ts     (HMAC-SHA-256 fail-closed)
   │       └── lib/eksternal/cuaca.ts              (fetch Open-Meteo + timeout 3s + Zod)
   │
   └──► PostgreSQL (Prisma ORM 7: Product, Review, User, Session, Account, Verification)
```

---

### Alasan Desain API & Integrasi Layanan

- **Resource-oriented & Konsisten:** URI memakai kata benda jamak (`/api/v1/products`, `/api/v1/products/{id}/reviews`, `/api/v1/pengguna`) dengan versi prefix `/api/v1` dan envelope JSON `{ data, meta }`.
- **Standar Kesalahan RFC 9457:** Seluruh kesalahan (`400`, `401`, `403`, `404`, `409`, `422`, `500`, `503`) dikirim melalui helper `problem()` dengan `Content-Type: application/problem+json` agar klien dapat memproses galat secara seragam tanpa membocorkan stack trace internal.
- **Integrasi Open-Meteo:** Menggunakan layanan eksternal gratis tanpa kunci rahasia wajib (`CUACA_API_URL` dapat dikonfigurasi via env untuk pengujian kegagalan). Data suhu lingkungan Jakarta ditampilkan langsung di `/katalog` bersama panduan kategori perangkat (indoor vs industrial tahan panas), dibungkus `<Suspense>` untuk indikator *loading*, dibatasi timeout 3 detik, dan jatuh anggun ke pesan status informatif apabila layanan eksternal gagal.

---

### Konfigurasi & Menjalankan Aplikasi

**Prasyarat:** Node.js (disarankan v20+/v24), npm, dan PostgreSQL yang dapat diakses melalui `DATABASE_URL`.

1. Salin berkas contoh environment (jangan pernah commit `.env` atau `.env.local` yang berisi rahasia):

```bash
cp .env.example .env
```

2. Isi variabel konfigurasi pada `.env` lokal sesuai template `.env.example`:
   - `DATABASE_URL`: URL koneksi PostgreSQL pengembangan.
   - `BETTER_AUTH_SECRET`: secret acak minimal 32 karakter untuk penandatanganan sesi Better Auth.
   - `BETTER_AUTH_URL`: URL dasar aplikasi (mis. `http://localhost:3000`).
   - `PRODUCT_INTEGRITY_KEY`: kunci Base64 kanonis 32 byte untuk HMAC-SHA-256 (lihat Bagian 9.3).
   - `CUACA_API_URL` *(opsional)*: override endpoint Open-Meteo (default `https://api.open-meteo.com/v1/forecast`).
   - `DEMO_EMAIL` & `DEMO_KATA_SANDI_HASH` *(opsional untuk skrip hardening Tugas 2)*: dihasilkan melalui `npm run security:hash-demo`.

3. Pasang dependensi, siapkan basis data, dan jalankan server:

```bash
npm install
npm run db:generate
npm run db:migrate
npm run security:sign-products -- --trust-current-data
npm run db:seed
npm run dev
```

Untuk mempromosikan akun sintetis yang sudah terdaftar menjadi peran `ADMIN`:

```bash
npx tsx prisma/jadikan-admin.ts <email-pengguna>
```

---

### Menjalankan Pengujian & Validasi Dokumentasi

Siapkan basis data uji terisolasi (`.env.test` menunjuk ke database `produk_test`) agar pengujian otomatis tidak menyentuh data pengembangan:

```bash
# Migrasi database uji (sekali atau saat ada migrasi baru)
npm run db:test

# Menjalankan seluruh pengujian otomatis Vitest (API, layanan eksternal, RBAC, IDOR, validasi, kripto)
npm run test:run

# Menjalankan tes integrasi CRUD PostgreSQL Milestone 2 (11 skenario)
npm run db:test:integration

# Menjalankan tes kontrol akses & password
npm run security:test

# Validasi spesifikasi OpenAPI 3.1
npx @redocly/cli lint docs/api/openapi.yaml

# Pemeriksaan lint & build produksi
npm run lint
npm run build
```

**Ringkasan Hasil Pengujian Terbaru (`v0.3`):**
- `npm run test:run`: **16 berkas uji lulus (95 tes lulus, 0 gagal)** mencakup:
  - API & RFC 9457: `tests/api/products.test.ts` (10), `tests/api/products-id.test.ts` (7), `tests/api/products-reviews.test.ts` (3), `tests/api/cuaca.test.ts` (2), `tests/api/akses-item.test.ts` (7), `tests/api/item-idor.test.ts` (3).
  - Layanan eksternal: `tests/eksternal/cuaca.test.ts` (4).
  - Server Actions, RBAC, & anti-IDOR: `tests/aksi/hapus-item.test.ts` (3), `tests/access-control.test.ts` (13), `tests/ubah-produk-action.test.ts` (1), `tests/ubah-ulasan-action.test.ts` (4).
  - Validasi, sesi, password, & kriptografi: `tests/produk-validation.test.ts` (18), `tests/skema.test.ts` (4), `tests/password.test.ts` (5), `tests/session-store.test.ts` (5), `tests/crypto/product-integrity.test.ts` (6).
- Dokumentasi & bukti lengkap:
  - Spesifikasi OpenAPI 3.1: [`docs/api/openapi.yaml`](docs/api/openapi.yaml) & [`docs/api/index.html`](docs/api/index.html)
  - Dokumentasi Keamanan, Matriks Akses, & OWASP Top 10:2025: [`docs/keamanan.md`](docs/keamanan.md)
  - Bukti Pengujian Keamanan (sebelum/sesudah): [`docs/bukti/`](docs/bukti/)
  - Bukti Pengujian Milestone 2: [`docs/pengujian-milestone-2.md`](docs/pengujian-milestone-2.md)
  - Bukti Hardening Tugas 2 Keamanan (`sec-0.2`): [`security/README.md`](security/README.md)

---

## 1. Deskripsi Proyek

MTM Solusindo Technology Product Catalog merupakan website katalog produk teknologi untuk kebutuhan bisnis yang dikembangkan berkelanjutan dari Milestone 1 (`v0.1`), Milestone 2 (`v0.2`), hingga Milestone 3 (`v0.3`).

Website membantu calon pelanggan mengenali kategori dan detail produk, membaca serta mengirim ulasan, memantau konteks suhu lingkungan operasional perangkat (Open-Meteo), dan menyampaikan kebutuhan konsultasi, sekaligus menyediakan dasbor pengelolaan katalog dan RESTful API yang terlindungi autentikasi serta otorisasi.

## 2. Tujuan dan Target Pengguna

Tujuan:
- Menampilkan katalog produk teknologi dalam antarmuka yang responsif dan aksesibel.
- Menyediakan RESTful API terstruktur dengan dokumentasi OpenAPI 3.1 dan penanganan galat RFC 9457.
- Mengintegrasikan layanan eksternal secara relevan dengan penanganan kondisi *loading* dan kegagalan.
- Melindungi data dan fungsi utama melalui autentikasi Better Auth, RBAC, kontrol kepemilikan objek, serta mitigasi OWASP Top 10:2025.

Target pengguna:
- Perusahaan yang membutuhkan perangkat teknologi (*People Counting*, *RFID Solutions*, *POS Systems*, *Barcode Scanners*, *Data Collection*).
- Tim operasional, pengadaan, dan pengelola katalog produk.
- Calon pelanggan yang mencari informasi dan ulasan produk teknologi.

## 3. Fitur Utama

- Halaman **Beranda**, **Katalog**, **Detail Produk**, **Tentang**, dan **Kontak**.
- **Autentikasi & Dasbor Pengelolaan (`/masuk`, `/daftar`, `/dasbor`, `/katalog/tambah`, `/katalog/[id]/ubah`):** pendaftaran, masuk/keluar berbasis Better Auth, pembatasan akses berbasis peran (`PENGGUNA`, `ADMIN`), dan isolasi kepemilikan produk.
- **RESTful API `/api/v1/*`:** CRUD produk, pencarian aman `?q=`, daftar ulasan per produk, informasi kondisi lingkungan operasional (`GET /api/v1/cuaca`), dan daftar pengguna khusus `ADMIN` (`GET /api/v1/pengguna`).
- **Integrasi Layanan Eksternal (Open-Meteo):** menampilkan suhu operasional terkini dan rekomendasi kategori perangkat di `/katalog` dengan `Suspense` loading dan fallback error anggun.
- **Keamanan & Integritas Data:** validasi Zod sisi server, verifikasi integritas produk HMAC-SHA-256, header keamanan HTTP (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), rate limiting login, serta pencatatan log keamanan JSON terstruktur.

## 4. Teknologi

- **Framework & UI:** Next.js 16 App Router (`16.4.1`), React 19, TypeScript, Tailwind CSS v4
- **Basis Data & ORM:** PostgreSQL, Prisma ORM 7 (`@prisma/adapter-pg`)
- **Autentikasi & Validasi:** Better Auth (`1.7.30`), Zod v4
- **Dokumentasi & Pengujian:** OpenAPI 3.1 (Redocly), Vitest (`3.2.7`), ESLint 9

## 5. Halaman Website

- **Beranda (`/`):** Memperkenalkan website, kategori teknologi, dan manfaat produk.
- **Katalog (`/katalog` & `/katalog/[id]`):** Membaca produk aktif dari PostgreSQL (di-cache dengan `use cache` + tag `produk`), menampilkan kartu kondisi lingkungan operasional (Open-Meteo), serta halaman detail produk dan ulasan.
- **Dasbor (`/dasbor`):** Area terautentikasi untuk menambah dan mengelola produk sesuai cakupan peran (`PENGGUNA` hanya milik sendiri, `ADMIN` seluruh produk).
- **Autentikasi (`/masuk` & `/daftar`):** Formulir masuk dan pendaftaran akun dengan validasi Zod dan perlindungan rate limit.
- **Kontak (`/kontak`):** Formulir konsultasi dengan pemilihan kategori otomatis melalui tautan dari detail produk dan validasi sisi klien.

## 6. Data Produk

Seluruh data produk, ulasan, dan akun uji bersifat sintetis (`prisma/seed.ts` dan domain `@contoh.test` / `@uji.invalid`). Nama, deskripsi, dan fitur ditujukan untuk demonstrasi akademik, bukan konfirmasi SKU, harga, atau ketersediaan resmi MTM Solusindo.

## 7. Validasi Formulir & API

- **Formulir Kontak:** validasi nama, format email, perusahaan, kategori kebutuhan, dan pesan minimal 10 karakter (simulasi sisi klien).
- **Formulir & API Produk/Ulasan/Auth:** seluruh masukan divalidasi di sisi server menggunakan skema Zod (`lib/skema.ts` dan `app/(auth)/actions.ts`). API menolak field asing (`.strict()`) dan mengembalikan status `400`/`422` dalam format RFC 9457 Problem Details.

## 8. Struktur Proyek

- `app/api/v1/`: Route Handlers REST API (`products`, `products/[id]`, `products/[id]/reviews`, `pengguna`, `cuaca`).
- `app/api/auth/[...all]/`: Handler Better Auth.
- `app/(auth)/`, `app/dasbor/`, `app/katalog/`: Halaman autentikasi, dasbor RBAC, katalog produk, dan Server Actions.
- `components/`: Komponen UI termasuk `KartuCuaca.tsx`, `FormProduk.tsx`, `FormUlasan.tsx`, `Navbar.tsx`.
- `lib/`: `auth.ts`, `dal.ts`, `dal/item.ts`, `otorisasi.ts`, `api/problem.ts`, `eksternal/cuaca.ts`, `layanan/`, `log-keamanan.ts`, `crypto/`, `skema.ts`, `prisma.ts`.
- `prisma/`: Skema, migrasi, `seed.ts`, dan `jadikan-admin.ts`.
- `docs/`: `api/openapi.yaml`, `api/index.html`, `keamanan.md`, `bukti/`, `pengujian-milestone-2.md`, dan laporan praktikum.
- `tests/`: Pengujian otomatis Vitest (API, layanan eksternal, otorisasi/IDOR, Server Actions, validasi, kriptografi).
- `security/`: Dokumentasi dan bukti hardening `sec-0.2`.

## 9. Fondasi Kriptografi

### 9.1 Deskripsi dan Tujuan Keamanan

Data produk diberi tag HMAC-SHA-256 saat dibuat atau diubah (melalui Server Actions maupun REST API), lalu tag diverifikasi secara *fail-closed* sebelum produk dikeluarkan dari lapisan data.

### 9.2 Kebutuhan Keamanan

| Data | Tujuan Keamanan | Prioritas |
|---|---|---|
| Nama, kategori, deskripsi, fitur, status, dan gambar produk | Mendeteksi perubahan pada field katalog yang ditandatangani | Tinggi |
| ID dan timestamp database | Tidak termasuk payload HMAC saat ini | Sedang |
| Informasi kontak pelanggan jika kelak disimpan | Memerlukan kontrol kerahasiaan terpisah; HMAC tidak mengenkripsi | Tinggi |

### 9.3 Desain Komponen

**Mekanisme:** HMAC-SHA-256 dari modul bawaan `node:crypto`. Kunci berupa Base64 kanonis yang mendekode tepat menjadi 32 byte. Gunakan `generateProductIntegrityKey()` atau Node.js `randomBytes(32)` untuk membuat kunci dengan CSPRNG.

Buat kunci sekali, lalu simpan sebagai `PRODUCT_INTEGRITY_KEY` di `.env` lokal atau secret manager deployment. `.env*` diabaikan Git; jangan menaruh nilai kunci pada `.env.example`, log, browser, atau payload request:

```bash
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64') + '\n')"
```

| Parameter | Nilai |
|---|---|
| Panjang kunci | 32 byte (256 bit), Base64 kanonis |
| Nonce/IV | Tidak berlaku; HMAC deterministik dan tidak memakai nonce |
| AAD | Tidak berlaku; seluruh data yang perlu diautentikasi harus dimasukkan ke payload UTF-8 |
| Tag | HMAC-SHA-256 penuh, 32 byte atau 64 karakter heksadesimal |
| Perbandingan | `timingSafeEqual` setelah validasi format dan panjang |

Tag disimpan pada kolom `Product.integrityTag`. Payload kanonis memuat nama, kategori, deskripsi, fitur, status aktif, path gambar, dan teks alternatif. Aksi dan endpoint create/update menandatangani nilai sebelum simpan; lapisan baca memverifikasi tag dan melempar error, tanpa mengembalikan produk, jika tag tidak ada atau gagal.

### 9.4 Batasan Keamanan

HMAC memberikan integritas dan autentikasi, bukan kerahasiaan: payload tetap terbaca. Informasi katalog yang perlu dirahasiakan memerlukan enkripsi AEAD terpisah. Kunci yang hilang atau berubah membuat verifikasi gagal; rotasi kunci memerlukan penandatanganan ulang semua produk setelah datanya dipercaya. Integritas tag juga tidak melindungi dari kompromi server aplikasi yang memiliki akses ke kunci.

### 9.5 Pengujian Otomatis

```bash
npx vitest run tests/crypto/product-integrity.test.ts tests/ubah-produk-action.test.ts
```

### 9.6 Tanda Tangan Digital Ed25519 & Manajemen Siklus Hidup Kunci (Tugas 3 Kriptografi)

Melengkapi HMAC-SHA-256 internal (v0.2), MTM Solusindo mengintegrasikan **tanda tangan digital kunci publik Ed25519 (RFC 8032)** pada alur utama detail & API katalog produk (`GET`/`POST /api/v1/products/[id]/attestation`, `GET`/`POST /api/v1/crypto/public-keys`, dan panel verifikasi di `/katalog/[id]`) beserta manajemen siklus hidup kunci (pembangkitan, penyimpanan aman terpisah dari repo, rotasi berkala `rotated`, dan penanganan kompromi *fail-closed* `revoked`).

- Catatan keputusan desain & benchmark aktual: [`KEPUTUSAN.md`](KEPUTUSAN.md)
- Dokumentasi lengkap Bagian A & B + panduan demo: [`docs/kriptografi/tugas-3-kriptografi.md`](docs/kriptografi/tugas-3-kriptografi.md)
- Pengujian & utilitas CLI:

```bash
npm run crypto:test
npm run crypto:benchmark
npm run crypto:keys -- status
```
