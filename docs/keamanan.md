# Dokumentasi Keamanan — Matriks Akses, Kontrol Otorisasi & Audit OWASP Top 10:2025

Dokumen ini merangkum matriks kontrol akses berbasis peran (*Role-Based Access Control* / RBAC), kepemilikan objek (*object-level authorization*), serta tabel evaluasi risiko dan bukti pengujian keamanan OWASP Top 10:2025 pada aplikasi **MTM Solusindo**.

> **Catatan Pemetaan Entitas:** Pada proyek MTM Solusindo, entitas utama *Item* dipetakan ke model Prisma `Product` (`name` = judul, `description` = deskripsi, `active` = tersedia, `pemilikId` = ID pemilik yang berelasi ke `User(id)`) dengan endpoint REST `/api/v1/products` dan `/api/v1/products/[id]`.

---

## 1. Matriks Akses (`resource:aksi`)

Prinsip yang diterapkan adalah **deny-by-default**: setiap izin yang tidak terdaftar eksplisit untuk peran tertentu otomatis ditolak oleh fungsi `boleh(pengguna, izin)` di `lib/otorisasi.ts`.

| Resource:Aksi | Keterangan | Tamu (Tanpa Sesi) | `PENGGUNA` | `ADMIN` | Kode Status Penolakan |
|---|---|---|---|---|---|
| `katalog:baca` | Membaca daftar, pencarian (`GET /api/v1/products?q=`), dan detail produk aktif publik (`/katalog`, `/katalog/[id]`, `GET /api/v1/products`, `GET /api/v1/products/[id]`) | Diizinkan | Diizinkan | Diizinkan | `400` (`q` > 50 karakter / ID tak valid) |
| `item:buat` | Membuat produk/item baru (`buatItem` di `/dasbor`); `pemilikId` selalu diambil dari sesi server | Ditolak | Diizinkan (milik sendiri) | Diizinkan (milik sendiri) | `401` / pesan autentikasi |
| `item:lihat-dasbor` | Melihat daftar produk pada `/dasbor` melalui `daftarItemMilik(p)` | Ditolak (alihkan `/masuk`) | Diizinkan (hanya `pemilikId === p.id`) | Diizinkan (semua item) | `307` -> `/masuk` |
| `item:ubah` | Mengubah produk melalui `PATCH /api/v1/products/[id]` (`updateMany` + `cakupanItem(p)` + log `akses_ditolak`) | Ditolak (`401`) | Diizinkan hanya milik sendiri (`404` untuk milik orang lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik), `422` (payload tak valid) |
| `item:hapus` | Menghapus produk melalui `hapusItem` atau `DELETE /api/v1/products/[id]` (`deleteMany` + `cakupanItem(p)` + log `akses_ditolak`) | Ditolak (`401`) | Diizinkan hanya milik sendiri (`404` untuk milik orang lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik), `409` (masih ada ulasan) |
| `item:kelola-semua` | Akses lintas kepemilikan (`cakupanItem(p)` mengembalikan `{}`) | Ditolak | Ditolak | Diizinkan | `404` pada objek milik lain |
| `pengguna:lihat` | Melihat daftar akun melalui `GET /api/v1/pengguna` (DTO minimal `{ id, name, email, role }`) | Ditolak (`401`) | Ditolak (`403`) | Diizinkan (`200`) | `401` (tamu), `403` (`PENGGUNA`) |
| `pengguna:ubah-peran` | Mengubah peran pengguna (promosi `ADMIN` hanya melalui skrip server `prisma/jadikan-admin.ts`) | Ditolak | Ditolak | Diizinkan | `401` / `403` |
| `auth:masuk` | Autentikasi email + kata sandi melalui `POST /api/auth/sign-in/email` dengan rate limiting (5 percobaan / 60 detik per IP) & log `login_gagal` | Diizinkan (dibatasi rate limit) | Diizinkan | Diizinkan | `401` (kredensial salah, pesan seragam), `429` + `X-Retry-After` (melewati batas) |

---

## 2. Tabel Risiko, Kontrol, dan Bukti OWASP Top 10:2025

Seluruh pengujian dilakukan secara etis hanya pada lingkungan lokal (`http://localhost:3000`) menggunakan data dan akun sintetis berdomain `@contoh.test`.

| Kategori | Ancaman pada produk | Kontrol | Bukti sebelum | Bukti sesudah |
|---|---|---|---|---|
| **A01 Broken Access Control** | Budi (`PENGGUNA`) mengubah item milik Ani (`id=7`) lewat `PATCH /api/v1/products/[id]` | `prisma.product.updateMany` dengan filter `cakupanItem(p)` (`pemilikId: p.id` untuk `PENGGUNA`, `{}` untuk `ADMIN`), validasi Zod, respons `404`, dan log `akses_ditolak` | [`bukti/a01-sebelum.txt`](bukti/a01-sebelum.txt) (`HTTP/1.1 200 OK`) | [`bukti/a01-sesudah.txt`](bukti/a01-sesudah.txt) (`HTTP/1.1 404 Not Found`), `tests/api/item-idor.test.ts` (3/3 lulus) |
| **A05 Injection (SQL)** | Payload `%' OR 1=1 -- ` pada `GET /api/v1/products?q=` membocorkan item nonaktif (`active=false`, `id=8`) | Query builder terparameter `prisma.product.findMany` (`contains`, `mode: "insensitive"`, `take: 50`), alternatif tagged template `prisma.$queryRaw`, dan validasi Zod `q` maks 50 karakter di `lib/dal/item.ts` | [`bukti/a05-sql-sebelum.txt`](bukti/a05-sql-sebelum.txt) (seluruh produk termasuk `id=8` `active: false` bocor) | [`bukti/a05-sql-sesudah.txt`](bukti/a05-sql-sesudah.txt) (`[]`, larik kosong) |
| **A05 Injection (XSS)** | Payload `<img src=x onerror="alert('XSS ' + document.domain)">` di deskripsi produk dieksekusi saat halaman detail `/katalog/7` dibuka | Hapus `dangerouslySetInnerHTML`; render deskripsi sebagai teks standar React (`{product.description}`) dengan CSS `whitespace-pre-line` | [`bukti/a05-xss-sebelum.png`](bukti/a05-xss-sebelum.png), [`bukti/a05-xss-sebelum.txt`](bukti/a05-xss-sebelum.txt) (`alert: XSS localhost` & `<img>` tersisip) | [`bukti/a05-xss-sesudah.png`](bukti/a05-xss-sesudah.png), [`bukti/a05-xss-sesudah.txt`](bukti/a05-xss-sesudah.txt) (tampil sebagai teks biasa, 0 pelanggaran CSP) |
| **A02 Security Misconfiguration** | Header keamanan (`CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) hilang dan `X-Powered-By: Next.js` bocor | `poweredByHeader: false` dan fungsi `headers()` pada `next.config.ts` untuk `/(.*)` + audit `.env`/secrets Git | [`bukti/a02-sebelum.txt`](bukti/a02-sebelum.txt) (4 `HILANG`, 1 `BOCOR`, exit `1`) | [`bukti/a02-sesudah.txt`](bukti/a02-sesudah.txt) (4 `OK`, tanpa `X-Powered-By`, exit `0`) |
| **A03 Software Supply Chain Failures** | Dependensi rentan pada rantai pasok (`cross-spawn` critical, dll.) | Lockfile `package-lock.json` ter-commit, `npm audit fix` (tanpa `--force`), `npm ci`, `npm audit signatures`, dan triase temuan tersisa | [`bukti/a03-sebelum.txt`](bukti/a03-sebelum.txt) (8 temuan: 2 moderate, 3 high, 3 critical termasuk `cross-spawn`) | [`bukti/a03-sesudah.txt`](bukti/a03-sesudah.txt) (`cross-spawn` tertutup; 567 paket terverifikasi signature; sisa hanya `--force` dev/minor terdokumentasi di `docs/praktikum/modul-11.md`) |
| **A07 Authentication Failures** | Brute-force / tebakan kata sandi berulang pada `POST /api/auth/sign-in/email` tanpa pembatasan | `rateLimit` aktif di `lib/auth.ts` (`enabled: true`, `customRules["/sign-in/email"]: { window: 60, max: 5 }`) + pesan galat seragam | [`bukti/a07-sebelum.txt`](bukti/a07-sebelum.txt) (`8×401`, tanpa pembatasan) | [`bukti/a07-sesudah.txt`](bukti/a07-sesudah.txt) (`5×401`, `3×429` dengan header `X-Retry-After: 60`) |
| **A09 Security Logging and Alerting Failures** | Kegagalan login dan percobaan akses tidak sah (`PATCH`/`DELETE` IDOR) tidak tercatat secara terstruktur | `catatKejadian()` dan `samarkanEmail()` di `lib/log-keamanan.ts` (JSON satu baris via `JSON.stringify`), dipasang di hook `after` Better Auth dan Route Handler produk | Tidak ada baris log JSON kejadian keamanan pada terminal server | [`bukti/a09-sesudah.txt`](bukti/a09-sesudah.txt) (baris JSON `login_gagal` dengan email tersamar `b***@contoh.test` & `akses_ditolak` dengan `userId`, `itemId`, `rute`, tanpa data sensitif) |

---

## 3. Aturan Kepemilikan, Lapisan Pertahanan & Risiko Tersisa

1. **Anti Privilege Escalation:** Kolom `role` pada Better Auth dikunci dengan `input: false` dan default `"PENGGUNA"`. Skema Zod `SkemaDaftar` membuang seluruh kunci ekstra seperti `role`.
2. **Sesi & Verifikasi Server (DAL):** `proxy.ts` hanya melakukan pengalihan optimistik berbasis keberadaan cookie (`getSessionCookie`). Keputusan otorisasi sesungguhnya selalu diverifikasi ke database melalui `ambilSesi()` / `sesiWajib()` di `lib/dal.ts` (`import "server-only"`).
3. **Anti IDOR (BOLA):** Operasi ubah dan hapus item selalu menyisipkan filter `cakupanItem(pengguna)` langsung ke klausa `where` Prisma (`updateMany` / `deleteMany`), mengembalikan `404 Not Found` ketika `count === 0` agar keberadaan item milik orang lain tidak bocor, dan mencatat kejadian `akses_ditolak`.
4. **Risiko yang Belum Ditutup (Rencana Tindak Lanjut):**
   - **CSP statis dengan `'unsafe-inline'`:** Belum memblokir inline event handler secara penuh; peningkatan ke CSP berbasis *nonce* di `proxy.ts` direncanakan untuk tahap pengerasan produksi.
   - **Header `Strict-Transport-Security` (HSTS):** Baru aman dipasang setelah aplikasi diakses melalui HTTPS pada tahap *deployment* (pekan 14 / Final Project v1.0).
   - **Penyimpanan *rate limit* in-memory:** Hitungan percobaan login hilang saat server dimulai ulang dan tidak terbagi lintas *instance*; untuk produksi multi-instance diperlukan penyimpanan terpusat (mis. Redis atau tabel database).
   - **Upgrade dependensi berisiko *breaking change*:** Upgrade terencana `next` (`16.4.1` -> `16.5.x`), `vitest` (`3.2.7` -> `5.x`), dan pembaruan `prisma` menunggu rilis patch non-breaking agar tidak menurunkan versi Prisma 7.
