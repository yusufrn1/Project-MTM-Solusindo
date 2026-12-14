# Dokumentasi Keamanan — Matriks Akses & Kontrol Otorisasi

Dokumen ini merangkum matriks kontrol akses berbasis peran (*Role-Based Access Control* / RBAC) dan kepemilikan objek (*object-level authorization*) pada aplikasi **MTM Solusindo**.

> **Catatan Pemetaan Entitas:** Pada proyek MTM Solusindo, entitas utama *Item* dipetakan ke model Prisma `Product` dengan kolom kepemilikan opsional `pemilikId` yang berelasi ke `User(id)`.

## Matriks Akses (`resource:aksi`)

Prinsip yang diterapkan adalah **deny-by-default**: setiap izin yang tidak terdaftar eksplisit untuk peran tertentu otomatis ditolak oleh fungsi `boleh(pengguna, izin)` di `lib/otorisasi.ts`.

| Resource:Aksi | Keterangan | Tamu (Tanpa Sesi) | `PENGGUNA` | `ADMIN` | Kode Status Penolakan |
|---|---|---|---|---|---|
| `katalog:baca` | Membaca daftar & detail produk publik (`/katalog`, `GET /api/v1/products`, `GET /api/v1/products/[id]`) | Diizinkan | Diizinkan | Diizinkan | — |
| `item:buat` | Membuat produk/item baru (`buatItem` di `/dasbor`); `pemilikId` selalu diambil dari sesi server | Ditolak | Diizinkan (milik sendiri) | Diizinkan (milik sendiri) | `401` / pesan autentikasi |
| `item:lihat-dasbor` | Melihat daftar produk pada `/dasbor` melalui `daftarItemMilik(p)` | Ditolak (alihkan `/masuk`) | Diizinkan (hanya `pemilikId === p.id`) | Diizinkan (semua item) | `307` -> `/masuk` |
| `item:ubah` | Mengubah produk melalui `PATCH /api/v1/products/[id]` | Ditolak (`401`) | Diizinkan hanya milik sendiri (`404` untuk milik orang lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik) |
| `item:hapus` | Menghapus produk melalui `hapusItem` atau `DELETE /api/v1/products/[id]` | Ditolak (`401`) | Diizinkan hanya milik sendiri (`404` untuk milik orang lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik), `409` (masih ada ulasan) |
| `item:kelola-semua` | Akses lintas kepemilikan (`cakupanItem(p)` mengembalikan `{}`) | Ditolak | Ditolak | Diizinkan | `404` pada objek milik lain |
| `pengguna:lihat` | Melihat daftar akun melalui `GET /api/v1/pengguna` (DTO minimal `{ id, name, email, role }`) | Ditolak (`401`) | Ditolak (`403`) | Diizinkan (`200`) | `401` (tamu), `403` (`PENGGUNA`) |
| `pengguna:ubah-peran` | Mengubah peran pengguna (promosi `ADMIN` saat ini dilakukan melalui skrip server `prisma/jadikan-admin.ts`) | Ditolak | Ditolak | Diizinkan | `401` / `403` |

## Aturan Kepemilikan & Lapisan Pertahanan

1. **Anti Privilege Escalation:** Kolom `role` pada Better Auth dikunci dengan `input: false` dan default `"PENGGUNA"`. Skema Zod `SkemaDaftar` membuang seluruh kunci ekstra seperti `role`.
2. **Sesi & Verifikasi Server (DAL):** `proxy.ts` hanya melakukan pengalihan optimistik berbasis keberadaan cookie (`getSessionCookie`). Keputusan otorisasi sesungguhnya selalu diverifikasi ke database melalui `ambilSesi()` / `sesiWajib()` di `lib/dal.ts` (`import "server-only"`).
3. **Anti IDOR (BOLA):** Operasi baca/ubah/hapus item selalu menyisipkan filter `cakupanItem(pengguna)` ke klausa `where` Prisma (`deleteMany({ where: { id, ...cakupanItem(p) } })`), dan mengembalikan `404 Not Found` (atau pesan netral `"Item tidak ditemukan."`) ketika objek berada di luar cakupan pengguna.
