# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

## Identitas

- **Nama / NIM:** Yusuf Rizky Nugroho / 105224012
- **Repositori:** https://github.com/yusufrn1/Project-MTM-Solusindo (branch `praktikum/modul-10`)
- **Versi `better-auth` terpasang:** `1.7.30` (diverifikasi melalui `npm ls better-auth`)
- **Stack utama:** Next.js `16.4.1`, Prisma ORM `7.10.1` (`@prisma/adapter-pg`), PostgreSQL, Zod `4.6.7`, Vitest `3.2.7`
- **Catatan pemetaan entitas:** Pada proyek MTM Solusindo, entitas utama *Item* dipetakan ke model `Product` (`prisma/schema.prisma`) dan endpoint REST `/api/v1/products/[id]`.

---

## Bagian 1 — Rancangan Autentikasi

1. **Metode Autentikasi:** Email dan kata sandi melalui Better Auth (`emailAndPassword.enabled = true`) yang dikonfigurasi pada `lib/auth.ts` dan diekspos melalui Route Handler `app/api/auth/[...all]/route.ts` (`toNextJsHandler(auth)`).
2. **Sesi Database & Cookie:**
   - Sesi disimpan secara persisten pada tabel PostgreSQL `session` (terhubung ke tabel `user`, `account`, dan `verification` yang dihasilkan lewat `npx auth@latest generate` dan dimigrasi ke database development `mtm_solusindo` maupun database uji `produk_test`).
   - Masa berlaku sesi bawaan adalah **7 hari** (`Max-Age=604800`) dengan cookie `better-auth.session_token` berbendera **`HttpOnly`**, `Path=/`, dan `SameSite=Lax`.
   - Plugin `nextCookies()` dipasang sebagai elemen terakhir array `plugins` agar Server Action (`daftar`, `masuk`, `keluar`) otomatis menyetel dan menghapus cookie pada respons Next.js 16.
3. **Hashing & Panjang Kata Sandi:**
   - Kata sandi di-hash secara otomatis di sisi server menggunakan **`scrypt`** bawaan Better Auth (dengan salt acak per akun) dan tidak pernah disimpan dalam bentuk plaintext.
   - Panjang kata sandi dibatasi **`8` hingga `128` karakter** baik pada konfigurasi Better Auth (`minPasswordLength: 8`, `maxPasswordLength: 128`) maupun skema Zod (`SkemaDaftar` dan `SkemaMasuk`).
4. **Pesan Galat Netral:**
   - Pada Server Action `masuk` (`app/(auth)/actions.ts`), baik kegagalan validasi Zod maupun `isAPIError` dari Better Auth mengembalikan pesan netral yang identik: `"Email atau kata sandi salah."` untuk mencegah *account enumeration*.
   - Pemanggilan `redirect("/dasbor")` dan `redirect("/masuk")` diletakkan di luar blok `try...catch` agar sinyal redirect internal Next.js tidak tertangkap sebagai galat.
5. **Pembuatan Akun `ADMIN` & Proteksi Injeksi Peran:**
   - Kolom `user.additionalFields.role` bertipe `["PENGGUNA", "ADMIN"]` dengan `defaultValue: "PENGGUNA"`, `required: false`, dan **`input: false`**. Pengaturan `input: false` menolak/mengabaikan field `role` yang dikirim klien pada pendaftaran publik.
   - Pada lapisan formulir Server Action, `SkemaDaftar` (hanya `name`, `email`, `password`) dan `SkemaMasuk` (`.pick({ email: true, password: true })`) otomatis membuang kunci ekstra seperti `role`.
   - Promosi akun menjadi `ADMIN` tidak pernah dibuka melalui UI publik, melainkan hanya melalui skrip operasional sisi server `prisma/jadikan-admin.ts` menggunakan `PrismaPg` dan `PrismaClient`:
     ```bash
     npx tsx prisma/jadikan-admin.ts admin@contoh.test
     ```

---

## Bagian 2 — Matriks Akses

Tabel matriks akses berikut juga didokumentasikan pada [`docs/keamanan.md`](../keamanan.md).

### Tabel Izin `resource:aksi`

| Resource:Aksi | Keterangan | Tamu (Tanpa Sesi) | `PENGGUNA` | `ADMIN` | Kode Status Penolakan |
|---|---|---|---|---|---|
| `katalog:baca` | Membaca daftar & detail produk publik (`/katalog`, `GET /api/v1/products`, `GET /api/v1/products/[id]`) | Diizinkan | Diizinkan | Diizinkan | — |
| `item:buat` | Membuat produk/item baru (`buatItem` di `/dasbor`); `pemilikId` selalu diisi dari sesi server | Ditolak | Diizinkan (milik sendiri) | Diizinkan (milik sendiri) | `401` / pesan autentikasi |
| `item:lihat-dasbor` | Melihat daftar produk pada `/dasbor` melalui `daftarItemMilik(p)` | Ditolak (alihkan `/masuk`) | Diizinkan (hanya `pemilikId === p.id`) | Diizinkan (semua item) | `307` -> `/masuk` |
| `item:ubah` | Mengubah produk melalui `PATCH /api/v1/products/[id]` | Ditolak (`401`) | Diizinkan hanya milik sendiri (`404` untuk milik orang lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik) |
| `item:hapus` | Menghapus produk melalui `hapusItem` atau `DELETE /api/v1/products/[id]` | Ditolak (`401`) | Diizinkan hanya milik sendiri (`404` untuk milik orang lain) | Diizinkan (semua item) | `401` (tamu), `404` (bukan pemilik), `409` (masih ada ulasan) |
| `item:kelola-semua` | Akses lintas kepemilikan (`cakupanItem(p)` mengembalikan `{}`) | Ditolak | Ditolak | Diizinkan | `404` pada objek milik lain |
| `pengguna:lihat` | Melihat daftar akun melalui `GET /api/v1/pengguna` (DTO minimal `{ id, name, email, role }`) | Ditolak (`401`) | Ditolak (`403`) | Diizinkan (`200`) | `401` (tamu), `403` (`PENGGUNA`) |
| `pengguna:ubah-peran` | Mengubah peran pengguna (via skrip `prisma/jadikan-admin.ts`) | Ditolak | Ditolak | Diizinkan | `401` / `403` |

### Aturan Kepemilikan (`pemilikId`)

- Model `Product` memiliki kolom opsional `pemilikId String?` dengan relasi `pemilik User? @relation(fields: [pemilikId], references: [id], onDelete: Cascade)` dan indeks `@@index([pemilikId])`.
- Saat membuat item melalui `buatItemMilik(p, data)` (`lib/layanan/item.ts`), kolom `pemilikId` **selalu diisi dari `p.id` milik sesi aktif** (bukan dari payload formulir/request).
- Saat membaca atau menghapus item, fungsi `cakupanItem(p)` (`lib/otorisasi.ts`) mengembalikan `{}` bila `boleh(p, "item:kelola-semua")` bernilai `true` (`ADMIN`), dan mengembalikan `{ pemilikId: p.id }` untuk `PENGGUNA`.

### Konvensi Kode Status Penolakan

- **`401 Unauthorized`:** Pengguna belum terautentikasi (`ambilSesi()` bernilai `null`).
- **`403 Forbidden`:** Pengguna sudah terautentikasi, tetapi perannya tidak memiliki izin untuk aksi/resource tingkat peran tersebut (contoh: `PENGGUNA` mengakses `GET /api/v1/pengguna`).
- **`404 Not Found`:** Objek dengan ID yang diminta tidak ada **atau** berada di luar cakupan kepemilikan pengguna (mencegah kebocoran eksistensi data / IDOR).

---

## Bagian 3 — Penegakan di Server

### Daftar Pintu Masuk & Lapisan Pemeriksaan

| Jenis | Path / Fungsi | Lapisan Sesi | Lapisan Izin (RBAC) | Lapisan Kepemilikan (Object-Level) |
|---|---|---|---|---|
| Halaman | `/masuk` (`app/(auth)/masuk/page.tsx`) | Publik | — | — |
| Halaman | `/daftar` (`app/(auth)/daftar/page.tsx`) | Publik | — | — |
| Halaman | `/dasbor` (`app/dasbor/page.tsx`) | `proxy.ts` (optimistik) + `sesiWajib()` di DAL (`lib/dal.ts`) | Semua akun terautentikasi | `daftarItemMilik(p)` memakai `cakupanItem(p)` |
| Halaman | `/katalog`, `/katalog/[id]` | Publik (data katalog) | `katalog:baca` | — |
| Server Action | `daftar`, `masuk`, `keluar` (`app/(auth)/actions.ts`) | `keluar` meneruskan `headers()` ke `auth.api.signOut` | Zod strip field ekstra + `input: false` pada `role` | — |
| Server Action | `buatItem` (`app/dasbor/actions.ts`) | `ambilSesi()` | `boleh(p, "item:buat")` + validasi `skemaProduk` (tanpa `pemilikId`) | `buatItemMilik(p, data)` selalu set `pemilikId: p.id` |
| Server Action | `hapusItem` (`app/dasbor/actions.ts`) | `ambilSesi()` | Validasi `skemaIdApi` (integer positif) | `hapusItemMilik(p, id)` memakai `deleteMany({ where: { id, ...cakupanItem(p) } })`, balas `"Item tidak ditemukan."` bila `count === 0` |
| Route Handler | `GET/POST /api/auth/[...all]` | Dikelola Better Auth | `input: false` pada `role` | — |
| Route Handler | `GET /api/v1/products/[id]` | Publik | `katalog:baca` + verifikasi HMAC | — |
| Route Handler | `PATCH /api/v1/products/[id]` | `ambilSesi()` -> `401` | Validasi `skemaIdApi` (`400`) & `skemaPatchProdukApi` (`422`) | `findFirst({ where: { id, ...cakupanItem(p) } })` -> `404` bila di luar cakupan |
| Route Handler | `DELETE /api/v1/products/[id]` | `ambilSesi()` -> `401` | Validasi `skemaIdApi` (`400`) | `hapusItemMilik(p, id)` -> `404` bila di luar cakupan, `204` jika sukses, `409` jika masih memiliki ulasan |
| Route Handler | `GET /api/v1/pengguna` | `ambilSesi()` -> `401` | `boleh(p, "pengguna:lihat")` -> `403` | DTO minimal `{ id, name, email, role }` |

### Peran Optimistik `proxy.ts` & Pengujian Cookie Palsu

Berkas `proxy.ts` di akar proyek (Next.js 16) hanya mengecek keberadaan cookie sesi menggunakan `getSessionCookie(request)` pada matcher `["/dasbor/:path*", "/admin/:path*"]` (tidak mencakup `/masuk`, `/daftar`, maupun `/api/auth` agar tidak menimbulkan *redirect loop*). Karena `proxy.ts` tidak memvalidasi token ke PostgreSQL, sifatnya **optimistik** untuk UX, bukan pengganti otorisasi server.

Bukti pengujian terhadap `/dasbor`:
1. **Tamu tanpa cookie:**
   ```http
   $ curl -i http://localhost:3000/dasbor
   HTTP/1.1 307 Temporary Redirect
   location: /masuk
   ```
2. **Cookie palsu (`better-auth.session_token=cookie-palsu-uji-dal`):**
   Permintaan lolos `proxy.ts` (karena nama cookie ada), lalu masuk ke `KontenDasbor` yang memanggil `sesiWajib()` di `lib/dal.ts`. `auth.api.getSession` memverifikasi token ke PostgreSQL dan mengembalikan `null`, sehingga `sesiWajib()` langsung memanggil `redirect("/masuk")` (`NEXT_REDIRECT;replace;/masuk;307;`) di dalam streaming boundary `<Suspense>` tanpa pernah merender konten `"Kelola Produk Anda"` maupun satu pun baris data item.

---

## Bagian 4 — Bukti Uji Akses Tidak Sah

### Tabel 10 Skenario Uji Otomatis (Vitest)

| No | Berkas Uji | Target | Skenario / Aktor | Harapan | Hasil |
|---|---|---|---|---|---|
| 1 | `tests/api/akses-item.test.ts` | `DELETE /api/v1/products/[id]` | Tanpa sesi (tamu) | Status `401`, sisa DB `1` | Lulus |
| 2 | `tests/api/akses-item.test.ts` | `DELETE /api/v1/products/[id]` | Pengguna lain B (IDOR) | Status `404`, sisa DB `1` | Lulus |
| 3 | `tests/api/akses-item.test.ts` | `DELETE /api/v1/products/[id]` | Pemilik A | Status `204`, sisa DB `0` | Lulus |
| 4 | `tests/api/akses-item.test.ts` | `DELETE /api/v1/products/[id]` | `ADMIN` | Status `204`, sisa DB `0` | Lulus |
| 5 | `tests/api/akses-item.test.ts` | `GET /api/v1/pengguna` | Tanpa sesi (tamu) | Status `401` | Lulus |
| 6 | `tests/api/akses-item.test.ts` | `GET /api/v1/pengguna` | `PENGGUNA` A | Status `403` | Lulus |
| 7 | `tests/api/akses-item.test.ts` | `GET /api/v1/pengguna` | `ADMIN` | Status `200`, DTO `{ id, name, email, role }` | Lulus |
| 8 | `tests/aksi/hapus-item.test.ts` | Server Action `hapusItem` | Tanpa sesi (tamu) | `ok: false`, sisa DB `1` | Lulus |
| 9 | `tests/aksi/hapus-item.test.ts` | Server Action `hapusItem` | Pengguna lain B (IDOR) | `ok: false`, `"Item tidak ditemukan."`, sisa DB `1` | Lulus |
| 10 | `tests/aksi/hapus-item.test.ts` | Server Action `hapusItem` | Pemilik A | `ok: true`, sisa DB `0` | Lulus |

### Keluaran `npx vitest run` (10 Uji Modul 10 Lulus & Keseluruhan Suite Lulus)

```text
 RUN  v3.2.7 D:/Yusuf/UPER/Semester5/Project_3_MataKuliah/Project-MTM-Solusindo

 ✓ tests/api/akses-item.test.ts (7 tests) 167ms
 ✓ tests/aksi/hapus-item.test.ts (3 tests) 144ms

 Test Files  2 passed (2)
      Tests  10 passed (10)
   Duration  983ms
```

Menjalankan seluruh suite (`npx vitest run`), pemeriksaan tipe (`npx tsc --noEmit`), dan linting (`npm run lint`):

```text
 ✓ tests/api/akses-item.test.ts (7 tests) 158ms
 ✓ tests/aksi/hapus-item.test.ts (3 tests) 148ms
 ✓ tests/api/products.test.ts (7 tests) 162ms
 ✓ tests/password.test.ts (5 tests) 172ms
 ✓ tests/api/products-id.test.ts (7 tests) 145ms
 ✓ tests/produk-validation.test.ts (18 tests) 6ms
 ✓ tests/access-control.test.ts (11 tests) 8ms
 ✓ tests/skema.test.ts (4 tests) 4ms
 ✓ tests/ubah-ulasan-action.test.ts (4 tests) 6ms
 ✓ tests/api/cuaca.test.ts (2 tests) 7ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 11ms
 ✓ tests/ubah-produk-action.test.ts (1 test) 6ms
 ✓ tests/crypto/product-integrity.test.ts (6 tests) 5ms
 ✓ tests/session-store.test.ts (5 tests) 3ms
 ↓ tests/prisma-crud.integration.test.ts (11 tests | 11 skipped)

 Test Files  14 passed | 1 skipped (15)
      Tests  84 passed | 11 skipped (95)

=== TypeScript Check ===
tsc OK

=== ESLint Check ===
> eslint (0 errors, 0 warnings)
```

### Keluaran Uji Regresi IDOR (Saat Filter `cakupanItem` Dilepas Sementara)

Ketika `cakupanItem` di `lib/otorisasi.ts` diubah sementara agar mengembalikan `{}` untuk semua peran, rangkaian tes langsung menangkap celah IDOR pada kedua pintu masuk (API dan Server Action):

```text
 ❯ tests/api/akses-item.test.ts (7 tests | 1 failed) 177ms
   × Uji akses tidak sah & matriks otorisasi API > DELETE /api/v1/products/[id] untuk 'pengguna lain B (IDOR)' mengembalikan 404 11ms
     → expected 204 to be 404 // Object.is equality
 ❯ tests/aksi/hapus-item.test.ts (3 tests | 1 failed) 143ms
   × Uji pemanggilan langsung Server Action hapusItem > hapusItem oleh 'pengguna lain B (IDOR)' menghasilkan ok=false dengan sisa 1 baris 11ms
     → expected true to be false // Object.is equality

 FAIL  tests/api/akses-item.test.ts > ... > DELETE /api/v1/products/[id] untuk 'pengguna lain B (IDOR)' mengembalikan 404
AssertionError: expected 204 to be 404 // Object.is equality
- Expected: 404
+ Received: 204

 FAIL  tests/aksi/hapus-item.test.ts > ... > hapusItem oleh 'pengguna lain B (IDOR)' menghasilkan ok=false dengan sisa 1 baris
AssertionError: expected true to be false // Object.is equality
- Expected: false
+ Received: true

 Test Files  2 failed (2)
      Tests  2 failed | 8 passed (10)
```

Setelah `cakupanItem` dikembalikan seperti semula, seluruh 10 tes kembali lulus.

### Keluaran `curl -i` ke `GET /api/v1/pengguna` (401, 403, 200)

1. **Tanpa cookie (`401 Unauthorized`):**
```http
HTTP/1.1 401 Unauthorized
content-type: application/problem+json

{"type":"about:blank","title":"Unauthorized","status":401,"detail":"Autentikasi diperlukan untuk mengakses daftar pengguna.","instance":"/api/v1/pengguna"}
```

2. **Cookie sesi `PENGGUNA` (`a@contoh.test`, `403 Forbidden`):**
```http
HTTP/1.1 403 Forbidden
content-type: application/problem+json

{"type":"about:blank","title":"Forbidden","status":403,"detail":"Anda tidak memiliki izin untuk melihat daftar pengguna.","instance":"/api/v1/pengguna"}
```

3. **Cookie sesi `ADMIN` (`admin@contoh.test`, `200 OK`):**
```http
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":"9RKNcXXAYUdnZu41sXmWBdqQmDh5nKlW","name":"Pengguna A","email":"a@contoh.test","role":"PENGGUNA"},{"id":"H8gXVU3VsZLC2hsXaSFvPvw9gX2oWZjh","name":"Pengguna B","email":"b@contoh.test","role":"PENGGUNA"},{"id":"hPLkY25cPGUOsOtGV9T3AGyRSQHqjAze","name":"Admin Uji","email":"admin@contoh.test","role":"ADMIN"},{"id":"HnFyCuKsNzAboN9XdGgKBsao1NjH8sHl","name":"Penyusup Uji","email":"injeksi@contoh.test","role":"PENGGUNA"}]}
```

### Keluaran Uji Injeksi Peran (`"role": "ADMIN"`) & Cookie `HttpOnly`

Pengiriman payload `{"name":"Penyusup Uji","email":"injeksi@contoh.test","password":"<REDACTED>","role":"ADMIN"}` ke `POST /api/auth/sign-up/email`:

```http
HTTP/1.1 200 OK
content-type: application/json
set-cookie: better-auth.session_token=<REDACTED>; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax

{"token":"<REDACTED>","user":{"name":"Penyusup Uji","email":"injeksi@contoh.test","emailVerified":false,"image":null,"role":"PENGGUNA","id":"HnFyCuKsNzAboN9XdGgKBsao1NjH8sHl"}}
```

Terbukti atribut `"role": "ADMIN"` dari klien diabaikan oleh `input: false` sehingga akun tetap tersimpan dengan `"role": "PENGGUNA"`, dan cookie sesi bertanda `HttpOnly; SameSite=Lax`. Saat keluar (`POST /api/auth/sign-out`), server mengirim `set-cookie: better-auth.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax` dan `GET /api/auth/get-session` kembali bernilai `null`.

---

## Bagian 5 — Keputusan Teknis

1. **Mengapa memilih Better Auth 1.x dibanding Auth.js v5?**
   - **Stabilitas & ekosistem aktif:** Better Auth sudah mencapai rilis stabil 1.x (`1.7.30`) dengan dukungan TypeScript *end-to-end*, sedangkan Auth.js v5 masih berstatus beta dalam waktu lama dan pengembangannya kini bertransisi ke Better Auth.
   - **Integrasi alami dengan Next.js 16 & Prisma 7:** Better Auth menyediakan `prismaAdapter(prisma, { provider: "postgresql" })`, `toNextJsHandler`, serta plugin `nextCookies()` yang menyetel cookie sesi langsung dari Server Actions, ditambah `getSessionCookie()` untuk `proxy.ts` Next.js 16.
   - **Keamanan siap pakai:** Hashing `scrypt` bawaan, sesi tersimpan di database (mudah dicabut/revoke), serta `additionalFields` dengan `input: false` untuk mencegah *mass assignment* pada kolom sensitif seperti `role`.
2. **Mengapa memilih status `404 Not Found` dibanding `403 Forbidden` untuk akses objek milik pengguna lain?**
   - Mengembalikan `403` memberi tahu penyerang bahwa ID objek tersebut **benar-benar ada** di database meskipun bukan miliknya (*resource/ID enumeration*).
   - Mengembalikan **`404 Not Found`** (dan pesan netral `"Item tidak ditemukan."` di Server Action) menyamakan respons antara objek yang tidak ada dengan objek di luar cakupan kepemilikan pengguna, sesuai praktik terbaik pencegahan OWASP API1:2023 (*Broken Object Level Authorization* / IDOR).
   - Sebaliknya, `403 Forbidden` tetap digunakan untuk otorisasi tingkat peran pada resource yang memang diketahui publik keberadaannya (seperti `GET /api/v1/pengguna` yang diakses oleh `PENGGUNA`).

---

## Bagian 6 — Kendala dan Penyelesaian

1. **`npx auth@latest generate` gagal karena `import "server-only"` pada `lib/prisma.ts`:**
   - *Penyebab:* CLI Better Auth memuat `lib/auth.ts` -> `lib/prisma.ts` di luar runtime Next.js sehingga paket `server-only` melempar galat.
   - *Penyelesaian:* Melepas sementara baris `import "server-only";` di `lib/prisma.ts` saat menjalankan `npx auth@latest generate`, lalu langsung mengembalikannya setelah model `User`, `Session`, `Account`, dan `Verification` berhasil ditambahkan ke `prisma/schema.prisma`.
2. **Konflik rute `/masuk` lama dengan route group `app/(auth)/masuk/page.tsx`:**
   - *Penyebab:* Proyek sebelumnya sudah memiliki `app/masuk/page.tsx` (sesi demo in-memory) yang memetakan ke URL `/masuk` sama seperti `app/(auth)/masuk/page.tsx`.
   - *Penyelesaian:* Memigrasikan alur masuk/daftar/keluar ke `app/(auth)/`, memperbarui referensi `keluar` pada `app/katalog/tambah/page.tsx`, lalu menghapus folder `app/masuk/` dan `components/FormMasuk.tsx`.
3. **Kompatibilitas Next.js 16 `cacheComponents: true` pada `/dasbor`:**
   - *Penyebab:* Dengan `cacheComponents: true`, pembacaan `headers()`/`cookies()` pada Server Component harus dibungkus `<Suspense>` dan `await connection()`.
   - *Penyelesaian:* Memisahkan `KontenDasbor` sebagai komponen async di dalam `<Suspense>` pada `app/dasbor/page.tsx` sehingga build dan runtime berjalan bersih, serta memastikan cookie palsu tetap ditolak `sesiWajib()` di DAL tanpa merender data dasbor.
4. **Tes CRUD Modul 9 (`tests/api/products-id.test.ts`) terdampak setelah `PATCH`/`DELETE` diproteksi:**
   - *Penyebab:* Setelah `ambilSesi()` ditambahkan ke `PATCH` dan `DELETE /api/v1/products/[id]`, tes lama memanggil handler tanpa mock sesi.
   - *Penyelesaian:* Menambahkan `vi.mock("@/lib/dal", ...)` dengan sesi `ADMIN` di `beforeEach` pada `tests/api/products-id.test.ts`, sementara pengujian akses tanpa sesi dan IDOR ditempatkan terpisah di `tests/api/akses-item.test.ts`.
5. **Escaping JSON pada PowerShell 5.1 saat memakai `curl.exe`:**
   - *Penyebab:* PowerShell 5.1 menghapus tanda kutip ganda di argumen `-d` sehingga API menerima JSON tidak valid (`400 BAD_REQUEST`).
   - *Penyelesaian:* Mengirim body JSON via stdin menggunakan `--data-binary "@-"` sehingga payload JSON terbaca utuh oleh endpoint Better Auth.

---

## Bagian 7 — Catatan Pemanfaatan AI & Cara Verifikasinya

- **Peran AI:** Asisten AI (Antigravity) digunakan secara terarah untuk merancang dan menulis implementasi konfigurasi Better Auth (`lib/auth.ts`), migrasi skema Prisma 7, arsitektur otorisasi berlapis (`lib/otorisasi.ts`, `lib/dal.ts`, `proxy.ts`, `lib/layanan/item.ts`), komponen UI autentikasi & dasbor, 10 skenario uji Vitest (`tests/api/akses-item.test.ts`, `tests/aksi/hapus-item.test.ts`), serta penyusunan dokumen teknis ini.
- **Verifikasi Mandiri yang Dijalankan:**
  1. **Verifikasi Checkpoint 1:** Memastikan migrasi berhasil diterapkan pada DB dev (`mtm_solusindo`) dan DB uji (`produk_test`), serta `GET http://localhost:3000/api/auth/get-session` mengembalikan `200 OK` dengan isi `null`.
  2. **Verifikasi Checkpoint 2:** Menguji registrasi 3 akun uji, promosi `admin@contoh.test` via `prisma/jadikan-admin.ts`, login/logout (`HttpOnly` cookie terpasang dan terhapus dengan `Max-Age=0`), serta uji injeksi `"role": "ADMIN"` via `curl`.
  3. **Verifikasi Checkpoint 3:** Menguji akses `/dasbor` tanpa cookie (`307 -> /masuk`) dan dengan cookie palsu (lolos `proxy.ts`, tetap ditolak oleh `sesiWajib()` di DAL).
  4. **Verifikasi Checkpoint 4:** Menguji `GET /api/v1/pengguna` via `curl -i` untuk ketiga kondisi (`401`, `403`, `200`).
  5. **Verifikasi Checkpoint 5:** Menjalankan `npx vitest run` (84 lulus, termasuk 10 tes akses Modul 10), menjalankan uji regresi IDOR (terbukti gagal `expected 204 to be 404` saat `cakupanItem` dimatikan), mengembalikan kode, lalu menjalankan ulang `npx vitest run`, `npx tsc --noEmit`, dan `npm run lint` hingga bersih tanpa galat.
  6. **Audit Keamanan Git:** Memeriksa `git status` dan isi dokumen untuk memastikan `.env`, `BETTER_AUTH_SECRET`, dan token cookie asli tidak ikut ter-commit atau tertulis di dokumentasi.
