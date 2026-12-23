# Dokumentasi Keamanan — Matriks Akses, Kontrol Otorisasi & Audit OWASP Top 10:2025 (v0.3)

Dokumen ini mendokumentasikan arsitektur autentikasi, matriks kontrol akses berbasis peran (*Role-Based Access Control* / RBAC), kontrol kepemilikan objek (*object-level authorization*), pemetaan risiko **OWASP Top 10:2025**, bukti pengujian keamanan, serta keterbatasan dan risiko residual pada aplikasi **MTM Solusindo (v0.3)**.

> **Catatan Pemetaan Entitas:** Entitas utama produk dipetakan ke model Prisma `Product` (`name`, `category`, `description`, `features`, `active`, `integrityTag`, `pemilikId` -> `User(id)`) dengan REST API `/api/v1/products`, `/api/v1/products/[id]`, `/api/v1/products/[id]/reviews`, `/api/v1/pengguna`, dan `/api/v1/cuaca`. Seluruh pengujian keamanan dilakukan secara etis hanya pada lingkungan lokal (`http://localhost:3000` dan basis data uji `produk_test`) menggunakan data dan akun sintetis berdomain `@contoh.test` / `@uji.invalid`.

---

## 1. Konfigurasi Autentikasi, Otorisasi, dan Pertahanan Berlapis

1. **Autentikasi & Pengelolaan Sesi (`lib/auth.ts`, `app/api/auth/[...all]/route.ts`, `app/(auth)/actions.ts`):**
   - Menggunakan **Better Auth (`1.7.30`)** dengan adapter PostgreSQL (`prismaAdapter`) dan autentikasi email + kata sandi (panjang 8–128 karakter, divalidasi Zod di server).
   - Cookie sesi diterbitkan secara aman (`HttpOnly`, `SameSite=Lax`, `Secure` di produksi) melalui plugin `nextCookies()`.
   - Pembatasan percobaan masuk (*rate limiting*) aktif pada `/api/auth/sign-in/email`: maksimal **5 percobaan per 60 detik per IP** (`429 Too Many Requests` + `X-Retry-After`), dengan pesan galat seragam (`Email atau kata sandi salah.`) untuk mencegah enumerasi akun.
   - Kolom `role` pada Better Auth dikunci dengan `input: false` dan nilai default `"PENGGUNA"`. Skema `SkemaDaftar` membuang seluruh field ekstra guna mencegah *privilege escalation* saat registrasi. Promosi ke `ADMIN` hanya dapat dilakukan melalui skrip server `prisma/jadikan-admin.ts`.
2. **Verifikasi Server-Side melalui DAL (`lib/dal.ts`, `proxy.ts`):**
   - `proxy.ts` hanya menjalankan pengalihan optimistik berbasis keberadaan cookie sesi (`getSessionCookie`) untuk rute `/dasbor/:path*`, `/admin/:path*`, `/katalog/tambah`, dan `/katalog/:id/ubah`.
   - Keputusan autentikasi dan otorisasi sesungguhnya selalu diverifikasi ulang ke basis data di sisi server melalui `ambilSesi()` / `sesiWajib()` di `lib/dal.ts` (`import "server-only"`), bukan mengandalkan tampilan antarmuka.
3. **RBAC & Kontrol Kepemilikan Objek (`lib/otorisasi.ts`, `lib/layanan/item.ts`):**
   - Prinsip **deny-by-default** melalui `boleh(pengguna, izin)`.
   - Kontrol kepemilikan objek (anti-IDOR / BOLA) diterapkan melalui `cakupanItem(pengguna)` (`{}` untuk `ADMIN`, `{ pemilikId: pengguna.id }` untuk `PENGGUNA`) langsung pada klausa `where` query Prisma (`updateMany`, `deleteMany`, `findFirst`), baik pada REST API maupun Server Actions.
   - Percobaan akses ke objek milik pengguna lain mengembalikan `404 Not Found` (pada API) atau pesan netral tanpa membocorkan keberadaan objek, sekaligus dicatat sebagai kejadian `akses_ditolak`.
4. **Hardening HTTP, Validasi, & Integritas Data (`next.config.ts`, `lib/skema.ts`, `lib/crypto/product-integrity.ts`):**
   - `poweredByHeader: false` serta header keamanan `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy`.
   - Seluruh input API/form divalidasi di server menggunakan skema Zod `.strict()`, error API diseragamkan memakai **RFC 9457 Problem Details** (`application/problem+json`), dan data produk dilindungi verifikasi integritas **HMAC-SHA-256** (`Product.integrityTag`).
   - Seluruh rahasia (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `PRODUCT_INTEGRITY_KEY`, dll.) disimpan di environment variable lokal dan tidak pernah di-commit ke repository (template tanpa nilai rahasia tersedia di `.env.example`).

---

## 2. Matriks Akses (`resource:aksi`)

| Resource:Aksi | Rute / Endpoint / Server Action | Tamu (Tanpa Sesi) | `PENGGUNA` | `ADMIN` | Respons Penolakan |
|---|---|---|---|---|---|
| `katalog:baca` | `/katalog`, `/katalog/[id]`, `GET /api/v1/products`, `GET /api/v1/products?q=`, `GET /api/v1/products/[id]`, `GET /api/v1/products/[id]/reviews` | Diizinkan | Diizinkan | Diizinkan | `400` (`q` > 50 karakter / ID tidak valid), `404` |
| `cuaca:baca` | `GET /api/v1/cuaca` (Open-Meteo) | Diizinkan | Diizinkan | Diizinkan | `503` Problem Details saat layanan eksternal gagal |
| `ulasan:buat` | Server Action `simpanUlasan` | Diizinkan (validasi Zod) | Diizinkan (validasi Zod) | Diizinkan (validasi Zod) | Galat validasi field |
| `item:buat` | `POST /api/v1/products`, Server Action `buatItem` (`/dasbor`), `simpanProduk` (`/katalog/tambah`) | Ditolak (`401` / pesan masuk) | Diizinkan (`pemilikId` dari sesi) | Diizinkan (`pemilikId` dari sesi) | `401` (tamu), `403` (tanpa izin), `422` (validasi), `409` (duplikat) |
| `item:lihat-dasbor` | `/dasbor` (`daftarItemMilik`) | Ditolak (`307` -> `/masuk`) | Diizinkan (hanya `pemilikId === p.id`) | Diizinkan (semua item) | `307` -> `/masuk` |
| `item:ubah` | `PATCH /api/v1/products/[id]`, `/katalog/[id]/ubah`, Server Action `ubahProduk` | Ditolak (`401` / pesan masuk) | Diizinkan hanya milik sendiri (`404` / ditolak untuk milik lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik), `422` (payload tak valid) |
| `item:hapus` | `DELETE /api/v1/products/[id]`, Server Action `hapusItem`, `hapusProduk` | Ditolak (`401` / redirect `/masuk`) | Diizinkan hanya milik sendiri | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik), `409` (masih ada ulasan pada API) |
| `item:kelola-semua` | Akses lintas kepemilikan (`cakupanItem(p)` mengembalikan `{}`) | Ditolak | Ditolak | Diizinkan | `404` pada objek milik pengguna lain |
| `ulasan:kelola` | Server Action `ubahUlasan`, `hapusUlasan` | Ditolak (pesan masuk / redirect `/masuk`) | Ditolak (pesan tanpa izin / redirect detail + log `akses_ditolak`) | Diizinkan | Pesan penolakan / redirect tanpa mutasi DB |
| `pengguna:lihat` | `GET /api/v1/pengguna` (DTO minimal `{ id, name, email, role }`) | Ditolak (`401`) | Ditolak (`403`) | Diizinkan (`200`) | `401` (tamu), `403` (`PENGGUNA`) |
| `pengguna:ubah-peran` | Skrip server `prisma/jadikan-admin.ts` | Ditolak | Ditolak | Diizinkan (CLI server) | Tidak diekspos ke publik |
| `auth:masuk` | `POST /api/auth/sign-in/email`, Server Action `masuk` | Diizinkan (rate limit 5/60 dtk) | Diizinkan | Diizinkan | `401` (pesan seragam), `429` + `X-Retry-After` |

---

## 3. Identifikasi Risiko, Mitigasi, dan Bukti OWASP Top 10:2025

Enam kategori **OWASP Top 10:2025** yang relevan dengan MTM Solusindo telah diidentifikasi, dimitigasi, dan diverifikasi:

| Kategori OWASP Top 10:2025 | Ancaman pada Produk | Kontrol Mitigasi & Alasan Pemilihan | Bukti Sebelum | Bukti Sesudah |
|---|---|---|---|---|
| **A01 Broken Access Control** | (1) Budi (`PENGGUNA`) mengubah/menghapus produk milik Ani (`id=7`) lewat `PATCH`/`DELETE /api/v1/products/[id]` atau Server Action; (2) `PENGGUNA` mengakses `GET /api/v1/pengguna` atau mengubah ulasan. | Filter kepemilikan `cakupanItem(p)` langsung di `where` (`updateMany`/`deleteMany`), guard `ambilSesi()` + `boleh()` di semua endpoint mutasi (`POST`, `PATCH`, `DELETE`), API admin, dan Server Actions. Memilih `404` untuk IDOR mencegah enumerasi ID objek milik pengguna lain. | [`bukti/a01-sebelum.txt`](bukti/a01-sebelum.txt) (`HTTP/1.1 200 OK`) | [`bukti/a01-sesudah.txt`](bukti/a01-sesudah.txt) (`HTTP/1.1 404 Not Found`), `tests/api/item-idor.test.ts`, `tests/api/akses-item.test.ts`, `tests/access-control.test.ts` |
| **A02 Security Misconfiguration** | Header keamanan (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) tidak terpasang dan `X-Powered-By: Next.js` membocorkan fingerprint framework. | Menonaktifkan `poweredByHeader: false` dan menetapkan header keamanan global di `next.config.ts` untuk `/(.*)` + audit `.gitignore`/`.env.example` agar rahasia tidak bocor. Dipilih karena berlaku seragam di seluruh rute tanpa overhead tambahan. | [`bukti/a02-sebelum.txt`](bukti/a02-sebelum.txt) (4 `HILANG`, 1 `BOCOR`, exit `1`) | [`bukti/a02-sesudah.txt`](bukti/a02-sesudah.txt) (4 `OK`, tanpa `X-Powered-By`, exit `0`, diverifikasi via `scripts/cek-header.mjs`) |
| **A03 Software Supply Chain Failures** | Dependensi rentan pada rantai pasok (termasuk `cross-spawn` berstatus critical dan temuan CVE paket pihak ketiga). | Komitmen lockfile `package-lock.json`, pembaruan non-breaking (`npm audit fix`), verifikasi `npm ci` + `npm audit signatures`, serta triase temuan tersisa agar tidak merusak kompatibilitas Prisma 7/Next.js 16. | [`bukti/a03-sebelum.txt`](bukti/a03-sebelum.txt) (8 temuan: 2 moderate, 3 high, 3 critical) | [`bukti/a03-sesudah.txt`](bukti/a03-sesudah.txt) (`cross-spawn` tertutup; 567 paket terverifikasi signature; triase lengkap di `docs/praktikum/modul-11.md`) |
| **A05 Injection (SQL & XSS)** | (1) SQLi: payload `%' OR 1=1 -- ` pada `GET /api/v1/products?q=` membocorkan produk nonaktif; (2) Stored XSS: payload `<img src=x onerror=...>` pada deskripsi dieksekusi di `/katalog/7`. | Query builder terparameter Prisma (`contains`, `mode: "insensitive"`, `take: 50`) + validasi Zod `q` maks 50 karakter di `lib/dal/item.ts`; menghapus `dangerouslySetInnerHTML` dan memakai auto-escaping standar React (`{product.description}`). Dipilih karena meniadakan interpolasi mentah secara struktural. | [`bukti/a05-sql-sebelum.txt`](bukti/a05-sql-sebelum.txt), [`bukti/a05-xss-sebelum.png`](bukti/a05-xss-sebelum.png) | [`bukti/a05-sql-sesudah.txt`](bukti/a05-sql-sesudah.txt) (`[]`), [`bukti/a05-xss-sesudah.png`](bukti/a05-xss-sesudah.png) (teks biasa, 0 pelanggaran CSP) |
| **A07 Authentication Failures** | Percobaan *brute-force* login berulang ke `POST /api/auth/sign-in/email` tanpa pembatasan serta potensi enumerasi email. | Mengaktifkan `rateLimit` di `lib/auth.ts` (`window: 60`, `max: 5` untuk `/sign-in/email`), kebijakan panjang kata sandi 8–128 karakter, dan respons galat login seragam. Dipilih karena langsung terintegrasi di lapisan autentikasi Better Auth. | [`bukti/a07-sebelum.txt`](bukti/a07-sebelum.txt) (`8×401`, tanpa pembatasan) | [`bukti/a07-sesudah.txt`](bukti/a07-sesudah.txt) (`5×401`, `3×429` dengan header `X-Retry-After: 60`) |
| **A09 Security Logging and Alerting Failures** | Kegagalan login dan percobaan akses tidak sah (`PATCH`/`DELETE`/Server Actions IDOR) tidak terekam secara terstruktur sehingga insiden sulit dideteksi. | Implementasi `catatKejadian()` dan `samarkanEmail()` di `lib/log-keamanan.ts` (JSON satu baris terstruktur tanpa password/cookie/token), dipasang pada hook `after` Better Auth, Route Handlers produk, dan Server Actions. | Tidak ada log kejadian keamanan terstruktur | [`bukti/a09-sesudah.txt`](bukti/a09-sesudah.txt) (baris JSON `login_gagal` dengan email tersamar `b***@contoh.test` & `akses_ditolak` dengan `userId`, `itemId`, `rute`) |

---

## 4. Laporan Pengujian Keamanan dan Endpoint Otomatis

Seluruh pengujian otomatis dijalankan melalui `npm run test:run` (Vitest `3.2.7`) terhadap basis data uji terisolasi `produk_test` dan data sintetis (`@contoh.test` / `@uji.invalid`). Hasil eksekusi terakhir (`19 Desember 2026`): **16 berkas tes lulus (95 tes lulus, 0 gagal; 1 berkas integrasi DB opsional `prisma-crud.integration.test.ts` dijalankan terpisah dengan `RUN_DB_TESTS=1`).**

| No. | Kategori Uji | Skenario Pengujian | Hasil yang Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|
| 1 | Tanpa Sesi (API) | `POST /api/v1/products`, `PATCH /api/v1/products/[id]`, `DELETE /api/v1/products/[id]`, `GET /api/v1/pengguna` tanpa sesi | Ditolak `401 Unauthorized` (`application/problem+json`), tidak ada mutasi DB / `revalidateTag` | Seluruhnya mengembalikan `401` RFC 9457, jumlah baris DB tidak berubah (`tests/api/products.test.ts`, `tests/api/item-idor.test.ts`, `tests/api/akses-item.test.ts`) | Lulus |
| 2 | Tanpa Sesi (Server Action) | Pemanggilan langsung `simpanProduk`, `ubahProduk`, `hapusProduk`, `hapusItem`, `ubahUlasan`, `hapusUlasan` tanpa sesi | Ditolak dengan pesan login atau redirect `/masuk`; mutasi Prisma tidak dipanggil | Seluruh 6 aksi ditolak tanpa memanggil mutasi Prisma (`tests/access-control.test.ts`, `tests/aksi/hapus-item.test.ts`) | Lulus |
| 3 | Peran Tidak Sesuai (RBAC) | Akun `PENGGUNA` mengakses `GET /api/v1/pengguna`, `ubahUlasan`, dan `hapusUlasan` (khusus `ADMIN`) | `403 Forbidden` pada API pengguna; penolakan tanpa mutasi DB pada aksi ulasan | `GET /api/v1/pengguna` mengembalikan `403`; `ubahUlasan`/`hapusUlasan` ditolak tanpa menyentuh DB (`tests/api/akses-item.test.ts`, `tests/access-control.test.ts`) | Lulus |
| 4 | Akses Objek Pengguna Lain (IDOR) | `PENGGUNA` B mencoba `PATCH`/`DELETE /api/v1/products/[id]`, `hapusItem`, `ubahProduk`, dan `hapusProduk` terhadap item milik `PENGGUNA` A | Ditolak (`404 Not Found` di API + log `akses_ditolak`; pesan netral/redirect di Server Action); item milik A tetap utuh | Semua percobaan IDOR gagal mengubah/menghapus item milik A dan merekam `akses_ditolak`; `ADMIN` tetap diizinkan lintas kepemilikan (`tests/api/item-idor.test.ts`, `tests/api/akses-item.test.ts`, `tests/aksi/hapus-item.test.ts`, `tests/access-control.test.ts`) | Lulus |
| 5 | Validasi & Kesalahan API (RFC 9457) | Pengujian minimal 6 endpoint REST (`GET/POST /products`, `GET/PATCH/DELETE /products/[id]`, `GET /products/[id]/reviews`, `GET /pengguna`, `GET /cuaca`) pada kasus normal & galat (`400`, `401`, `403`, `404`, `409`, `422`, `503`) | Status code sesuai kontrak OpenAPI, format galat `application/problem+json`, validasi `Location` & `Cache-Control: no-store` | Seluruh skenario normal & kesalahan lulus (`tests/api/products.test.ts`, `tests/api/products-id.test.ts`, `tests/api/products-reviews.test.ts`, `tests/api/cuaca.test.ts`, `tests/api/akses-item.test.ts`) | Lulus |
| 6 | Integrasi Layanan Eksternal | `ambilCuaca()` & `GET /api/v1/cuaca` saat Open-Meteo normal (`200`), gagal (`503`), format berubah, dan `TimeoutError` (>3 detik) | Mengembalikan `{ suhuC, waktu }` saat valid; gagal anggun (`null` -> `503` Problem Details + fallback UI) saat error | Seluruh 6 tes (`tests/eksternal/cuaca.test.ts` & `tests/api/cuaca.test.ts`) lulus | Lulus |
| 7 | Kontrol OWASP Lainnya | SQLi `?q=`, Stored XSS deskripsi, header keamanan, brute-force login, logging JSON, & verifikasi HMAC produk | SQLi terblokir, XSS di-escape, 4 header aktif tanpa `X-Powered-By`, rate limit `429`, log tersamar, tag palsu ditolak | Seluruh bukti sebelum/sesudah terverifikasi di `docs/bukti/` dan `tests/access-control.test.ts` + `tests/crypto/product-integrity.test.ts` | Lulus |

---

## 5. Keterbatasan Implementasi dan Risiko Residual (Tindak Lanjut Final Project `v1.0`)

1. **CSP statis masih menggunakan `'unsafe-inline'`:** Belum memblokir seluruh *inline script/style* secara ketat. Rencana pada Final Project: migrasi ke CSP berbasis *nonce* dinamis per permintaan melalui `proxy.ts`.
2. **Header `Strict-Transport-Security` (HSTS) belum diaktifkan:** Pengujian masih berjalan pada `http://localhost:3000`. HSTS baru aman dipasang setelah aplikasi di-deploy di balik HTTPS dengan TLS valid pada Final Project.
3. **Penyimpanan *rate limit* masih *in-memory*:** Hitungan batas percobaan login hilang saat server dimulai ulang dan tidak terbagi lintas *instance*. Untuk deployment produksi multi-instance diperlukan penyimpanan terpusat (Redis atau tabel database).
4. **Agregasi log keamanan masih ke `stdout`/`stderr`:** Log JSON terstruktur sudah siap dikirim ke agregator log terpusat (mis. syslog/Loki/SIEM) dan aturan peringatan otomatis pada tahap pengerasan operasi.
5. **Formulir konsultasi `/kontak` belum dipersistensikan ke database:** Validasi masih berjalan di sisi klien; apabila dijadikan alur bisnis nyata pada Final Project perlu endpoint server-side, validasi Zod, proteksi spam/rate limit, serta kontrol kerahasiaan data pelanggan.
6. **Upgrade dependensi mayor berisiko *breaking change*:** Pembaruan mayor untuk `next`, `vitest`, atau `prisma` dijadwalkan dengan pengujian regresi penuh sebelum rilis produksi `v1.0`.

---

## 6. Pembaruan Pengujian Otomatis & Audit Dependensi (Modul 12)

1. **Suite Pengujian Berlapis (Vitest 5.1.2 + Playwright 1.66.1):**
   - **Unit Test (`npm run test:unit`):** 18 berkas uji (127 uji lulus) mencakup skema Zod `z.strictObject` (anti *mass assignment* `pemilikId`), matriks akses `boleh()` dan `cakupanItem()`, mocking Server Actions (`buatItem`, `hapusItem`, `daftar`, `masuk`, `keluar`), RFC 9457 Problem Details, serta logging keamanan.
   - **Integration Test (`npm run test:integrasi`):** 6 uji DAL terhadap basis data khusus `produk_uji` yang dilindungi guard `_uji` (`scripts/cek-db-uji.ts`, `tests/setup-integrasi.ts`, `bersihkanDb()`), memverifikasi `daftarItemMilik`, `ambilItemMilik`, `hapusItemMilik`, `buatItemMilik`, dan `cariItem` anti-SQLi.
   - **End-to-End Test (`npm run e2e`):** 12 uji Playwright (3 setup autentikasi + 9 uji Chromium pada build produksi port `3100`) mencakup alur tambah produk hingga tampil di `/katalog`, pengalihan `/katalog/tambah -> /masuk` tanpa sesi, penolakan `401` pada `POST /api/v1/products`, penolakan `403` pada `GET /api/v1/pengguna` untuk `PENGGUNA` (+ kontrol positif `200` untuk `ADMIN`), penolakan IDOR `404` pada `PATCH`/`DELETE /api/v1/products/9002` + UI 404 pada `/katalog/9002/ubah`, serta verifikasi header keamanan HTTP.
   - **Cakupan Kode (`npm run test:cakupan`):** Lines **77,51%** (ambang 70%), Branches **65,99%** (ambang 60%), Statements **76,74%**, Functions **80,00%**.
2. **Triase Audit Dependensi (`docs/bukti/audit-modul-12.txt`):**
   - Eksekusi `npm audit --omit=dev --audit-level=high` mengembalikan kode keluar `1` dengan 6 temuan (4 high, 2 moderate).
   - **Temuan High (`effect <=3.22.0` GHSA-7589-6fvf-x4pw dan `mysql2 <=3.24.6` GHSA-f763-mv98-7rv9):** Keduanya merupakan dependensi transitif dari `prisma@7.10.1` (`@prisma/config` -> `effect`, serta driver `mysql2`). `npm audit fix --force` tidak dijalankan karena akan menurunkan `prisma` ke `6.19.3` (*breaking change* pada adapter PostgreSQL & konfigurasi Prisma 7). **Mitigasi:** Produk hanya memakai PostgreSQL (`@prisma/adapter-pg`, bukan `mysql2`), tidak mengeksekusi input pengguna ke `Schema.TemplateLiteral` milik `effect`, dan `.github/dependabot.yml` telah diaktifkan untuk memantau rilis patch Prisma 7 secara mingguan.
   - **Temuan Moderate (`next 16.4.1` dan `semver` via `sharp`):** Di bawah ambang `high`; pembaruan `next` ke `16.5.3+` dijadwalkan setelah verifikasi kompatibilitas *Cache Components* dan dipantau melalui Dependabot.
