# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

Nama/NIM : Yusuf Rizky Nugroho / 105224012  
Repositori : https://github.com/yusufrn1/Project-MTM-Solusindo (branch `praktikum/modul-09`)

## 1. Layanan Eksternal

- **Nama layanan**: Open-Meteo Forecast API
- **URL dokumentasi**: https://open-meteo.com/en/docs
- **Data yang diambil**: Suhu udara terkini (`current.temperature_2m`) dalam °C dan stempel waktu pengukuran (`current.time`) pada zona waktu `Asia/Jakarta` untuk koordinat sekitar kampus Universitas Pertamina (`latitude=-6.23`, `longitude=106.78`).
- **Ketentuan pemakaian**: Open-Meteo dapat digunakan gratis untuk kebutuhan non-komersial/akademik tanpa kunci API dengan mencantumkan atribusi sumber (Open-Meteo). Variabel `CUACA_API_KEY` tetap disiapkan sebagai contoh pola konfigurasi bila kelak berpindah ke layanan berkunci.
- **Nama environment variable (tanpa nilai rahasia)**: `CUACA_API_URL`, `CUACA_API_KEY`, `DATABASE_URL`, `POSTGRES_DB`, `POSTGRES_ADMIN_PASSWORD`, `APP_DB_PASSWORD`, `DEMO_EMAIL`, `DEMO_KATA_SANDI_HASH`, `PRODUCT_INTEGRITY_KEY`. Seluruh variabel sensitif tidak memakai awalan `NEXT_PUBLIC_` dan tidak di-commit (`.env`, `.env.local`, `.env.test` diabaikan oleh `.gitignore`, sedangkan `!.env.example` dikecualikan agar dapat di-commit).
- **Isi `.env.example`**:

```env
DATABASE_URL=
POSTGRES_DB=
POSTGRES_ADMIN_PASSWORD=
APP_DB_PASSWORD=
DEMO_EMAIL=
DEMO_KATA_SANDI_HASH=
PRODUCT_INTEGRITY_KEY=
CUACA_API_URL=
CUACA_API_KEY=
```

- **Timeout, validasi, dan fallback** (`lib/eksternal/cuaca.ts` & `app/api/v1/cuaca/route.ts`):
  - Modul diawali `import "server-only";` agar build gagal bila terimpor ke Client Component.
  - Permintaan `fetch()` menggunakan `signal: AbortSignal.timeout(3000)` (batas tunggu 3 detik).
  - Pemeriksaan `if (!res.ok)` mencatat status ke `console.error("cuaca: status", res.status)` lalu mengembalikan `null`.
  - Validasi bentuk respons menggunakan Zod `SkemaCuaca.safeParse(...)`; bila format berubah, dicatat `console.error("cuaca: format respons berubah")` lalu mengembalikan `null`.
  - Kegagalan jaringan, DNS, atau timeout ditangkap pada blok `catch` (`console.error("cuaca: gagal", (e as Error).name)`) dan mengembalikan `null` tanpa melempar galat.
  - Endpoint `GET /api/v1/cuaca` membalas `200 OK` dengan header `Cache-Control: no-store` saat berhasil, dan membalas `503 Service Unavailable` (`application/problem+json`) memakai helper `problem()` saat fungsi mengembalikan `null`.

- **Keluaran `curl -i` kasus 200**:

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Fri, 11 Dec 2026 02:51:21 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":31.7,"waktu":"2026-12-11T09:45"}
```

- **Keluaran `curl -i` kasus 503** (dengan `CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast` sementara):

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Fri, 11 Dec 2026 02:51:25 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat.","instance":"/api/v1/cuaca"}
```

Log server pada simulasi kegagalan 503: `cuaca: gagal TypeError`.

## 2. Strategi Cache

- **Konfigurasi `next.config.ts`**:

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

- **Klasifikasi Data Bersama vs Data Per Pengguna / Real-time**:

| Data / Sumber | Sifat Data | Di-cache? | Mekanisme & Profil `cacheLife` | Tag (`cacheTag`) | Pembatalan Cache |
|---|---|---|---|---|---|
| Katalog produk publik (`lib/layanan/produk.ts` -> `daftarProdukPublik`) | Data bersama (publik) | Ya | `"use cache"` + `cacheLife("hours")` | `"produk"` | `revalidateTag("produk", "max")` pada Route Handler `POST`, `PATCH`, dan `DELETE` `/api/v1/products` |
| Data suhu kampus (`components/KartuCuaca.tsx` -> `ambilCuaca`) | Data real-time eksternal | Tidak | Dirender saat permintaan di dalam `<Suspense>` terpisah; API memakai `Cache-Control: no-store` | — | — |
| Sesi login pengelola & halaman kelola (`/katalog/tambah`, `/katalog/[id]/ubah`) | Data per pengguna (privat) | Tidak | Dibaca dinamis via `connection()` dan `bacaSesi()` di dalam `<Suspense>` | — | — |

- **Hasil Pengamatan Empat Waktu `"Data diambil pukul"` di Browser** (diamati langsung pada `http://localhost:3000/katalog` sebelum dan sesudah `PATCH /api/v1/products/1`):

| Tahap Pengamatan | Waktu `"Data diambil pukul ... WIB"` | Deskripsi Produk ID 1 (`People Counting Device`) | Keterangan |
|---|---|---|---|
| Muat awal halaman `/katalog` | `10.01.20 WIB` | `...memahami pola kunjungan.` | Data diambil dari basis data lalu disimpan di cache |
| Muat ulang 1, 2, dan 3 sebelum mutasi | `10.01.20 WIB` (tetap sama pada ketiga muat ulang) | `...memahami pola kunjungan.` | Tetap menyajikan hasil cache (*cache hit*) |
| Muat ulang pertama setelah `PATCH /api/v1/products/1` (`200 OK`) | `10.01.20 WIB` (masih data lama) | `...memahami pola kunjungan.` | *Stale-while-revalidate* (`revalidateTag("produk", "max")`): menampilkan data lama sambil menyegarkan cache di latar belakang |
| Muat ulang kedua setelah `PATCH /api/v1/products/1` | `10.04.47 WIB` (waktu baru) | `...memahami pola kunjungan toko.` | Menampilkan data dan waktu pengambilan terbaru hasil revalidasi |

*(Setelah pengamatan selesai, deskripsi produk ID 1 dikembalikan ke nilai semula melalui `PATCH` agar data pengembangan tetap konsisten.)*

## 3. Kondisi Antarmuka

| Kondisi | Berkas Implementasi | Bukti Tangkapan Layar |
|---|---|---|
| Kondisi normal (referensi katalog + kartu suhu berhasil) | `app/katalog/page.tsx`, `components/KartuCuaca.tsx` | `ss-modul-09/00-katalog-normal.png` |
| Kondisi memuat (skeleton katalog dengan `aria-busy="true"` + fallback `<Suspense>` suhu) | `app/katalog/loading.tsx`, `app/katalog/page.tsx` | `ss-modul-09/01-kondisi-memuat.png` |
| Kondisi sebagian (kartu suhu gagal `.invalid` dengan `role="status"`, daftar produk tetap tampil) | `components/KartuCuaca.tsx` | `ss-modul-09/02-kondisi-sebagian.png` |
| Kondisi galat (error boundary dengan tombol `"Coba lagi"` memanggil `retry()`) | `app/katalog/error.tsx` | `ss-modul-09/03-kondisi-galat.png` |

### 3.1 Kondisi Normal (Referensi Katalog & Kartu Suhu)

![Kondisi Normal Katalog dan Kartu Suhu](ss-modul-09/00-katalog-normal.png)

### 3.2 Kondisi Memuat (`app/katalog/loading.tsx`)

![Kondisi Memuat Katalog](ss-modul-09/01-kondisi-memuat.png)

### 3.3 Kondisi Sebagian (`components/KartuCuaca.tsx` saat Layanan Cuaca Gagal)

![Kondisi Sebagian Cuaca Gagal](ss-modul-09/02-kondisi-sebagian.png)

### 3.4 Kondisi Galat (`app/katalog/error.tsx`)

![Kondisi Galat Katalog](ss-modul-09/03-kondisi-galat.png)

Saat baris uji galat sementara dihapus lalu tombol **"Coba lagi"** (`retry()`) diklik, halaman `/katalog` langsung pulih menampilkan daftar 6 produk dan kartu suhu (`31.9 °C`) tanpa perlu *hard refresh*.

## 4. Pengujian API

- **Tabel Rencana dan Hasil Uji** (nilai harapan diturunkan dari `docs/api/openapi.yaml`):

| Endpoint / Modul | Skenario | Status & Header Harapan (`openapi.yaml`) | Hasil |
|---|---|---|---|
| `GET /api/v1/products` | Daftar produk sintetis (1 data + metadata) | `200 OK`, JSON `{ data, meta }` | Lulus |
| `GET /api/v1/products?batas=500` | Parameter kueri melebihi batas maksimum (`50`) | `400 Bad Request`, `application/problem+json` | Lulus |
| `POST /api/v1/products` | Membuat produk baru yang valid | `201 Created`, header `Location: /api/v1/products/{id}`, `revalidateTag("produk", "max")` | Lulus |
| `POST /api/v1/products` | Body JSON rusak | `400 Bad Request`, `application/problem+json`, tanpa `revalidateTag` | Lulus |
| `POST /api/v1/products` | Field wajib kosong (`name: ""`) | `422 Unprocessable Content`, `application/problem+json`, tanpa `revalidateTag` | Lulus |
| `POST /api/v1/products` | Nilai `category` di luar enum `KategoriProduk` | `422 Unprocessable Content`, `application/problem+json`, tanpa `revalidateTag` | Lulus |
| `POST /api/v1/products` | Nama produk duplikat (konflik `P2002`) | `409 Conflict`, `application/problem+json`, tanpa `revalidateTag` | Lulus |
| `GET /api/v1/products/{id}` | Detail produk dengan ID valid | `200 OK`, JSON `{ data }` | Lulus |
| `GET /api/v1/products/{id}` | Detail produk tidak ditemukan (`999999`) | `404 Not Found`, `application/problem+json` | Lulus |
| `GET /api/v1/products/{id}` | ID tidak valid (`abc`) | `400 Bad Request`, `application/problem+json` | Lulus |
| `PATCH /api/v1/products/{id}` | Pembaruan sebagian field valid | `200 OK`, JSON `{ data }`, `revalidateTag("produk", "max")` | Lulus |
| `PATCH /api/v1/products/{id}` | Body kosong (`{}`) melanggar `minProperties: 1` | `422 Unprocessable Content`, `application/problem+json`, tanpa `revalidateTag` | Lulus |
| `DELETE /api/v1/products/{id}` | Hapus produk tanpa ulasan lalu `GET` ulang | `204 No Content`, `revalidateTag("produk", "max")`, lalu `GET` `404` | Lulus |
| `DELETE /api/v1/products/{id}` | Hapus ID tidak ditemukan (`999999`) | `404 Not Found`, `application/problem+json`, tanpa `revalidateTag` | Lulus |
| `GET /api/v1/cuaca` | Layanan cuaca tiruan mengembalikan data valid | `200 OK`, `Cache-Control: no-store`, JSON `{ suhuC, waktu }` | Lulus |
| `GET /api/v1/cuaca` | Layanan cuaca tiruan mengembalikan `null` | `503 Service Unavailable`, `application/problem+json` | Lulus |
| `lib/eksternal/cuaca.ts` | Respons valid (cek parameter `current=temperature_2m`) | Mengembalikan `{ suhuC: 31.2, waktu: "2026-10-16T15:30" }` | Lulus |
| `lib/eksternal/cuaca.ts` | Layanan mengembalikan HTTP `503` | Mengembalikan `null` | Lulus |
| `lib/eksternal/cuaca.ts` | Format JSON berubah (`{ current: { temp: "panas" } }`) | Mengembalikan `null` | Lulus |
| `lib/eksternal/cuaca.ts` | `fetch` melempar `DOMException("habis", "TimeoutError")` | Mengembalikan `null` | Lulus |

Total uji Modul 9 baru: **20 uji lulus** (total seluruh suite proyek: **74 uji lulus** pada 12 berkas uji, 11 uji integrasi opsional dilewati). Jumlah baris tabel `Product` di basis data pengembangan `mtm_solusindo` tetap **6** sebelum dan sesudah pengujian.

- **Keluaran terbaru `npm run test:run`**:

```text
 RUN  v3.2.7 D:/Yusuf/UPER/Semester5/Project_3_MataKuliah/Project-MTM-Solusindo

 ✓ tests/api/products.test.ts (7 tests) 256ms
 ✓ tests/api/products-id.test.ts (7 tests) 204ms
 ✓ tests/password.test.ts (5 tests) 242ms
 ✓ tests/access-control.test.ts (11 tests) 14ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 9ms
 ✓ tests/produk-validation.test.ts (18 tests) 9ms
 ✓ tests/ubah-ulasan-action.test.ts (4 tests) 7ms
 ✓ tests/api/cuaca.test.ts (2 tests) 6ms
 ✓ tests/skema.test.ts (4 tests) 7ms
 ✓ tests/ubah-produk-action.test.ts (1 test) 7ms
 ✓ tests/crypto/product-integrity.test.ts (6 tests) 4ms
 ✓ tests/session-store.test.ts (5 tests) 4ms
 ↓ tests/prisma-crud.integration.test.ts (11 tests | 11 skipped)

 Test Files  12 passed | 1 skipped (13)
      Tests  74 passed | 11 skipped (85)
```

- **Keluaran terbaru `npx @redocly/cli lint docs/api/openapi.yaml`**:

```text
validating docs\api\openapi.yaml...
[1] docs\api\openapi.yaml:159:7 at #/paths/~1cuaca/get/responses
Operation must have at least one `4XX` response.
Warning was generated by the operation-4xx-response rule.

docs\api\openapi.yaml: validated in 49ms
Woohoo! Your API description is valid.
You have 1 warning.
```

- **Tautan koleksi Postman**: `[ISI: Tautan koleksi Postman yang diekspor/dibagikan]`

- **Bukti Uji Mutasi**:
  - **Sebelum dikembalikan** (status `422` pada `validationProblem` di `lib/api/problem.ts` diubah sementara menjadi `400`):

```text
   × API /api/v1/products (daftar & buat) > POST galat ('field wajib kosong') mengembalikan 422 Problem Details tanpa memanggil revalidateTag 9ms
     → expected 400 to be 422 // Object.is equality
   × API /api/v1/products (daftar & buat) > POST galat ('nilai kategori di luar enum') mengembalikan 422 Problem Details tanpa memanggil revalidateTag 4ms
     → expected 400 to be 422 // Object.is equality
   × API /api/v1/products/[id] (detail, ubah, hapus) > PATCH dengan body kosong mengembalikan 422 Problem Details tanpa memanggil revalidateTag 11ms
     → expected 400 to be 422 // Object.is equality

 Test Files  2 failed | 10 passed | 1 skipped (13)
      Tests  3 failed | 71 passed | 11 skipped (85)
```

  - **Sesudah dikembalikan** ke `422` dan dikonfirmasi kosong dengan `git diff lib/api/problem.ts`: seluruh 12 berkas uji (**74 tests**) kembali lulus.

## 5. Keputusan Teknis

- **Alasan profil `cacheLife("hours")`**: Data katalog produk publik jarang berubah dalam hitungan detik, sehingga masa berlaku jam (`"hours"`) mengurangi beban kueri basis data berulang sambil tetap mudah diperbarui secara on-demand lewat tag saat ada mutasi produk.
- **Alasan `revalidateTag("produk", "max")` dan bukan `{ expire: 0 }`**: Profil `"max"` menerapkan pola *stale-while-revalidate* yang direkomendasikan Next.js 16.4 pada Route Handler—pengguna tetap memperoleh respons cepat dari cache lama saat permintaan pertama pasca-mutasi, sembari server menyegarkan cache di latar belakang untuk permintaan berikutnya. Sebaliknya, `{ expire: 0 }` memaksa permintaan berikutnya memblokir hingga kueri baru selesai (hanya diperlukan bila konsistensi seketika mutlak wajib), sedangkan `updateTag` hanya tersedia untuk Server Action.
- **Teknik tiruan yang dipakai**:
  - `vi.stubGlobal("fetch", vi.fn(...))` untuk mengganti fungsi `fetch` global pada uji unit `lib/eksternal/cuaca.ts` (skenario 200, 503, skema berubah, dan `TimeoutError`).
  - `vi.mock("@/lib/eksternal/cuaca", ...)` untuk mengganti modul layanan cuaca pada uji Route Handler `GET /api/v1/cuaca` (kasus 200 dan 503).
  - `vi.mock("next/cache", ...)` untuk mengganti `revalidateTag`, `cacheLife`, dan `cacheTag` di luar runtime Next.js sekaligus membuktikan pemanggilan `revalidateTag("produk", "max")` hanya pada mutasi yang berhasil.
  - `vi.mock("server-only", () => ({}))` karena paket `server-only` sengaja melempar galat saat diimpor di luar lingkungan server Next.js.
  - Uji otomatis tidak boleh memanggil layanan eksternal asli agar pengujian tetap cepat, deterministik, tidak bergantung koneksi internet/kuota API pihak ketiga, dan mampu menyimulasikan kegagalan (seperti status 503 dan timeout) secara terkendali.

## 6. Kendala dan Penyelesaian

1. **Kompatibilitas parameter `Request` pada Route Handler di Vitest**: Handler Modul 8 semula memakai tipe `NextRequest` (`request.nextUrl`), yang tidak dimiliki oleh objek standar `new Request(...)` di Vitest. Penyelesaian: mengganti pembacaan URL menjadi `new URL(request.url)` dengan tipe standar `Request` agar berjalan identik di runtime Next.js maupun pengujian Vitest.
2. **Verifikasi integritas produk (`integrityTag`) pada data uji sintetis**: Rute `GET/PATCH/DELETE /api/v1/products/{id}` memverifikasi tanda tangan HMAC `integrityTag` dari modul keamanan sebelumnya. Penyelesaian: helper seed di `beforeEach` menghitung `integrityTag` menggunakan `createProductSignature` dan `PRODUCT_INTEGRITY_KEY` dari `.env.test`.
3. **Pengamanan `.env.example`**: Berkas `.env.example` sempat terisi nilai kredensial lokal yang belum di-commit. Penyelesaian: seluruh nilai kredensial dibersihkan sehingga `.env.example` hanya memuat nama variabel kosong sebelum commit.
4. `[ISI: Tambahkan kendala pribadi lain yang dialami selama pengamatan browser atau pengujian manual]`

## 7. Catatan Pemanfaatan AI

- **Alat**: Antigravity AI Coding Agent (model Gemini)
- **Perintah utama yang digunakan**:
  - Inspeksi struktur proyek, spesifikasi OpenAPI (`docs/api/openapi.yaml`), basis data uji `produk_test`, dan dokumentasi Next.js 16.4 (`node_modules/next/dist/docs/`).
  - Penyelesaian Bagian 1 (pembersihan `.env.example`, penambahan endpoint `/cuaca` di `docs/api/openapi.yaml`, verifikasi `curl -i` 200/503 dan Redocly lint).
  - Implementasi Bagian 2 (`lib/layanan/produk.ts` dengan `"use cache"`, pembaruan `app/katalog/page.tsx`, dan penambahan `revalidateTag("produk", "max")` pada Route Handler POST/PATCH/DELETE).
  - Implementasi Bagian 3 (`components/KartuCuaca.tsx`, pembaruan `app/katalog/loading.tsx` dan `app/katalog/error.tsx` menggunakan prop `retry`).
  - Implementasi Bagian 4 & 5 (`vitest.config.mts`, 4 berkas uji Vitest untuk Route Handler dan tiruan layanan cuaca, uji mutasi `422 -> 400`, serta penyusunan catatan bukti dan draf dokumen teknis).
- **Bagian yang digunakan**: Kode layanan cache katalog, komponen `KartuCuaca`, halaman loading/error katalog, spesifikasi OpenAPI `/cuaca`, konfigurasi dan berkas uji Vitest, serta kerangka Dokumen Teknis.
- **Cara verifikasi**: Menjalankan `npm run test:run` (74 uji lulus), `npx tsc --noEmit`, `npm run lint`, `npx @redocly/cli lint docs/api/openapi.yaml`, verifikasi langsung `curl -i` 200 dan 503 pada dev server, pengamatan cache browser sebelum dan sesudah `PATCH` (4 waktu `"Data diambil pukul"`), pengambilan tangkapan layar tiga kondisi antarmuka (memuat, sebagian, galat) beserta uji pemulihan tombol `"Coba lagi"`, uji mutasi (gagal `expected 400 to be 422` lalu kembali lulus setelah dikembalikan), pengecekan `git diff` dan `git status`, serta pengecekan jumlah baris tabel `Product` di basis data pengembangan sebelum dan sesudah pengujian (tetap 6 baris).
