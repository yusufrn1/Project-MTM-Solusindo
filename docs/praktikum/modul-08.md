# Dokumen Teknis Modul 8 — RESTful API dengan Route Handlers

Nama/NIM: Yusuf Rizky Nugroho / 105224012

Repositori: (https://github.com/yusufrn1/Project-MTM-Solusindo/tree/week-8)

Branch kerja: `praktikum/modul-08`

## 1. Daftar Endpoint

| Metode | Path | Kebutuhan | Status yang mungkin |
|---|---|---|---|
| GET | `/api/v1/products` | K-01 | 200, 400 |
| POST | `/api/v1/products` | K-02 | 201, 400, 422, 409, 500 |
| GET | `/api/v1/products/{id}` | K-01 | 200, 400, 404, 500 |
| PATCH | `/api/v1/products/{id}` | K-03 | 200, 400, 404, 422, 409, 500 |
| DELETE | `/api/v1/products/{id}` | K-04 | 204, 400, 404, 409, 500 |
| GET | `/api/v1/products/{id}/reviews` | K-01 | 200, 400, 404, 500 |

Resource utama adalah `Product` dan relasinya adalah `Review`. Model Prisma memakai ID `Int`, onDelete `Restrict`, serta kolom integritas `integrityTag` dari modul sebelumnya.

## 2. Implementasi Route Handler dan Validasi

Route Handler berada di `app/api/v1/products/route.ts`, `app/api/v1/products/[id]/route.ts`, dan `app/api/v1/products/[id]/reviews/route.ts`.

- `skemaProdukApi` memvalidasi POST JSON dengan tipe Prisma.
- `skemaPatchProdukApi` bersifat parsial, ketat, dan menolak body kosong.
- `skemaQueryProdukApi` memvalidasi `halaman`, `batas` maksimum 50, `category`, dan `active`.
- `skemaIdApi` memvalidasi ID sebagai integer positif dengan batas aman.
- `params` Next.js 16 berupa Promise sehingga dibaca dan divalidasi setelah `await`.
- `lib/api/problem.ts` menghasilkan RFC 9457 dengan `application/problem+json`.

Pemetaan hasil:

- 400 untuk JSON rusak, parameter kueri invalid, atau ID/path malformed.
- 422 untuk JSON valid yang tidak lolos aturan field Zod.
- 404 untuk resource tidak ditemukan, termasuk P2025 Prisma.
- 409 untuk konflik data, seperti nama produk duplikat atau penghapusan produk berulasan.
- 204 untuk DELETE sukses tanpa body.

## 3. Format Galat Problem Details

Contoh 400 query:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "Parameter kueri tidak valid.",
  "instance": "/api/v1/products",
  "errors": { "batas": ["Too big: expected number to be <=50"] }
}
```

Contoh 404:

```http
HTTP/1.1 404 Not Found
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Produk tidak ditemukan.",
  "instance": "/api/v1/products/999999"
}
```

Contoh 409:

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Produk tidak dapat dihapus karena masih memiliki ulasan.",
  "instance": "/api/v1/products/10"
}
```

Contoh 422:

```http
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Data yang dikirim tidak memenuhi aturan validasi.",
  "instance": "/api/v1/products",
  "errors": {
    "name": ["Too small: expected string to have >=3 characters"],
    "category": ["Invalid option: expected one of ..."]
  }
}
```

## 4. Spesifikasi OpenAPI

- Spesifikasi: `docs/api/openapi.yaml`
- Versi: OpenAPI 3.1.0
- Server: `http://localhost:3000/api/v1`
- Dokumen HTML: `docs/api/index.html`
- Konfigurasi lint: `redocly.yaml`

Hasil lint aktual:

```text
Woohoo! Your API description is valid.
```

OpenAPI memuat enam operasi aktual: GET/POST koleksi, GET/PATCH/DELETE detail, dan GET ulasan. Path, field, enum, lokasi header `Location`, serta respons Problem diselaraskan dengan Route Handler.

## 5. Hasil Pengujian Manual

Pengujian dijalankan pada 4 Desember 2026 terhadap database dummy lokal.

### Bukti Screenshot

1. ![GET batas 2](ss-modul-08/01-get-batas-2.png)
2. ![GET batas 500](ss-modul-08/02-get-batas-500-400.png)
3. ![GET detail 10](ss-modul-08/03-get-detail-10-200.png)
4. ![POST valid](ss-modul-08/04-post-valid-201.png)
5. ![POST JSON rusak](ss-modul-08/05-post-json-rusak-400.png)
6. ![POST isi invalid](ss-modul-08/06-post-invalid-422.png)
7. ![PATCH valid](ss-modul-08/07-patch-valid-200.png)
8. ![PATCH body kosong](ss-modul-08/08-patch-empty-422.png)
9. ![DELETE tanpa relasi](ss-modul-08/09-delete-no-relasi-204.png)
10. ![DELETE ulang](ss-modul-08/10-delete-repeat-404.png)
11. ![DELETE dengan relasi](ss-modul-08/11-delete-relasi-409.png)
12. ![GET ulasan](ss-modul-08/12-get-reviews-200.png)
13. ![GET detail ID abc](ss-modul-08/13-get-detail-abc-400.png)
14. ![GET detail tidak ditemukan](ss-modul-08/14-get-detail-missing-404.png)
15. ![PUT tidak didukung](ss-modul-08/15-put-detail-405.png)

| No. | Permintaan | Status harapan | Status aktual | Hasil |
|---|---|---:|---:|---|
| 1 | `GET /products?batas=2` | 200 | 200 | Lulus |
| 2 | `GET /products?batas=500` | 400 | 400 | Lulus |
| 3 | `GET /products/10` | 200 | 200 | Lulus |
| 4 | `GET /products/abc` | 400 | 400 | Lulus |
| 5 | `GET /products/999999` | 404 | 404 | Lulus |
| 6 | `POST /products` dengan body valid | 201 | 201 | Lulus |
| 7 | `POST /products` dengan JSON rusak | 400 | 400 | Lulus |
| 8 | `POST /products` dengan isi invalid | 422 | 422 | Lulus |
| 9 | `PATCH /products/{idDummy}` dengan field valid | 200 | 200 | Lulus |
| 10 | `PATCH /products/{idDummy}` dengan `{}` | 422 | 422 | Lulus |
| 11 | `DELETE /products/{idDummy}` tanpa relasi | 204 | 204 | Lulus |
| 12 | DELETE ulang ID dummy tersebut | 404 | 404 | Lulus |
| 13 | `DELETE /products/10` yang berulasan | 409 | 409 | Lulus |
| 14 | `GET /products/10/reviews` | 200 | 200 | Lulus |
| 15 | `PUT /products/10` | 405 | 405 | Lulus |

Persentase lulus aktual: **15/15 = 100%**. Header `Allow` dari OPTIONS adalah `DELETE, GET, HEAD, OPTIONS, PATCH`.

Produk dummy ID 43 digunakan untuk uji POST/PATCH/DELETE dan kemudian dihapus. Data uji tidak dipertahankan.

## 6. Keputusan Teknis dan Kendala

- 400 dipakai untuk bentuk permintaan/query yang rusak; 422 dipakai untuk isi JSON yang sintaksnya valid tetapi tidak lolos Zod.
- Batas `batas=50` mencegah permintaan database berukuran berlebihan.
- DELETE menolak produk berulasan dengan 409 karena relasi Prisma memakai `onDelete: Restrict`.
- `params` dibuat Promise pada Next.js 16 dan selalu di-await sebelum digunakan.
- Tag integritas lama di-backfill lokal sehingga produk lama tidak gagal verifikasi secara tak sengaja. Pemeriksaan integritas tetap aktif; fallback hanya untuk backfill data yang sudah dipercaya.
- Autentikasi mutasi sengaja tidak ditambahkan pada Modul 8 dan ditunda Modul 10.

## 7. Catatan Pemanfaatan AI

AI digunakan untuk membaca panduan DOCX, PDF Modul 8, struktur workspace, Route Handler, skema Zod, dan log Next.js. Perubahan diverifikasi melalui:

- `npx tsc --noEmit`
- `npm run lint`
- `npx @redocly/cli lint docs/api/openapi.yaml`
- `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html`
- 15 permintaan `curl` aktual terhadap server lokal
- backfill integritas dengan `npx tsx scripts/sign-existing-products.ts`

Hasil pengujian dicatat sesuai respons aktual, bukan diprediksi atau direkayasa.
