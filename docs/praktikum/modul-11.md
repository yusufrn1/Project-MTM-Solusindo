# Dokumen Teknis Modul 11 — Laboratorium Keamanan Aplikasi Web

Nama/NIM   : Yusuf Rizky Nugroho / 105224012  
Repositori : https://github.com/yusufrn1/Project-MTM-Solusindo (branch `week-11`)

---

## 1. Pernyataan Batas Etis dan Lingkungan Uji

### Pernyataan Batas Etis Pengujian
1. **Target & Lingkungan:** Seluruh pengujian keamanan pada Modul 11 dilakukan **hanya** terhadap produk milik sendiri (**MTM Solusindo**) yang berjalan di lingkungan lokal `http://localhost:3000` dengan basis data PostgreSQL lokal. Tidak ada payload atau permintaan uji yang dikirim ke produk teman, situs kampus, deployment pihak lain, maupun layanan publik mana pun.
2. **Data Uji Sintetis:** Seluruh akun dan entitas pengujian menggunakan data rekaan dengan domain khusus pengujian `@contoh.test` (RFC 2606), tanpa menyentuh data nyata atau akun pribadi siapa pun.
3. **Pembersihan Kode Rentan:** Versi kode rentan yang dibuat sementara untuk keperluan reproduksi bukti sebelum (bertanda `// LAB, RENTAN`) langsung dihapus setelah bukti tersimpan dan diverifikasi hilang melalui `git grep` sebelum commit. Berkas cookie sesi di `.lab/` dan berkas rahasia `.env.local` tidak pernah dimasukkan ke repository Git.
4. **Responsible Disclosure:** Apabila di kemudian hari ditemukan celah keamanan pada produk atau repositori milik orang lain saat membaca kode, saya tidak akan mengeksploitasinya dan akan melaporkannya secara pribadi kepada pemilik repositori atau asisten/dosen pengampu.

### Lingkungan Uji & Versi Perangkat
Diverifikasi melalui `node -v` dan `npm ls next better-auth @prisma/client`:
- **Target lokal:** `http://localhost:3000` (Next.js dev server + PostgreSQL lokal)
- **Node.js:** `v24.24.0`
- **Next.js:** `16.4.1` (memenuhi syarat minimal `>= 16.3.8`)
- **Better Auth:** `1.7.30`
- **Prisma Client:** `7.10.1` (`@prisma/adapter-pg`)
- **Vitest:** `3.2.7`
- **Pemetaan entitas produk:** Entitas *Item* pada modul dipetakan ke model `Product` (`prisma/schema.prisma`: `name` = judul, `description` = deskripsi, `active` = tersedia, `pemilikId` = ID pemilik) dengan Route Handler `/api/v1/products` dan `/api/v1/products/[id]`.

### Akun & Data Sintetis yang Digunakan
| Nama | Email | Peran | Catatan Data Uji |
|---|---|---|---|
| Ani Lab | `ani@contoh.test` | `PENGGUNA` | Pemilik produk `id=7` (`Panel Sensor Lab Ani`, `active: true`) dan `id=8` (`Panel Rahasia Nonaktif Ani`, `active: false`) |
| Budi Lab | `budi@contoh.test` | `PENGGUNA` | Aktor penguji IDOR terhadap produk milik Ani (`id=7`) dan target simulasi brute-force login |
| Admin Lab | `admin@contoh.test` | `ADMIN` | Dipromosikan via `npx tsx prisma/jadikan-admin.ts admin@contoh.test`; memverifikasi akses lintas kepemilikan |

---

## 2. Matriks Akses dan Uji Akses Tidak Sah

### Matriks Akses (Diperbarui dari Modul 10)
Matriks lengkap juga disinkronkan di [`docs/keamanan.md`](../keamanan.md).

| Aksi / Izin | Rute / Server Action | Tamu | `PENGGUNA` | `ADMIN` | Aturan Kepemilikan & Kode Penolakan |
|---|---|---|---|---|---|
| `katalog:baca` | `GET /api/v1/products`, `GET /api/v1/products?q=`, `GET /api/v1/products/[id]`, `/katalog/[id]` | Boleh | Boleh | Boleh | Hanya produk `active: true` pada pencarian (`q` maks 50 karakter, `400` jika melebihi) |
| `item:buat` | Server Action `buatItem` (`/dasbor`) | Tolak | Boleh | Boleh | `pemilikId` selalu diambil dari `ambilSesi().id` (`401` jika tanpa sesi) |
| `item:lihat-dasbor` | Halaman `/dasbor` (`daftarItemMilik`) | `307 -> /masuk` | Hanya milik sendiri | Semua item | `proxy.ts` optimistik + `sesiWajib()` di DAL (`cakupanItem(p)`) |
| `item:ubah` | `PATCH /api/v1/products/[id]` | `401` | Hanya `pemilikId === p.id` | Semua item | `updateMany` + `cakupanItem(p)`; `404` & log `akses_ditolak` jika `count === 0`; `422` jika payload tidak valid |
| `item:hapus` | `DELETE /api/v1/products/[id]`, `hapusItem` | `401` | Hanya `pemilikId === p.id` | Semua item | `deleteMany` + `cakupanItem(p)`; `404` & log `akses_ditolak` jika di luar cakupan; `409` jika masih ada ulasan |
| `pengguna:lihat` | `GET /api/v1/pengguna` | `401` | `403` | `200` | DTO minimal `{ id, name, email, role }` |
| `auth:masuk` | `POST /api/auth/sign-in/email` | Dibatasi rate limit | Boleh | Boleh | Maks 5 percobaan/60 detik per IP (`429` + `X-Retry-After`), pesan galat seragam (`401`) |

### Hasil Uji `PATCH` Budi terhadap Item Ani (`id=7`)

1. **Bukti Sebelum (`docs/bukti/a01-sebelum.txt`):**
   Pada versi rentan sementara (`findUnique` tanpa filter `pemilikId`), Budi (`PENGGUNA`) berhasil mengubah nama produk milik Ani (`id=7`):
   ```http
   HTTP/1.1 200 OK
   content-type: application/json

   {"data":{"id":7,"name":"Diubah oleh Budi","category":"People Counting",...}}
   ```
   Setelah bukti tersimpan, nama produk dikembalikan ke `"Panel Sensor Lab Ani"` melalui sesi Ani (`200 OK`).

2. **Perbaikan di `app/api/v1/products/[id]/route.ts`:**
   - Memvalidasi `id` (`skemaIdApi`) dan body JSON (`skemaPatchProdukApi` dengan `.strict()` -> `422` bila tidak valid).
   - Menerapkan cakupan dinamis `const cakupan = cakupanItem(pengguna);` (`{}` untuk `ADMIN`, `{ pemilikId: pengguna.id }` untuk `PENGGUNA`).
   - Memperbarui baris menggunakan `prisma.product.updateMany({ where: { id: hasilId.data.id, ...cakupan }, data: { ...updatedPayload, integrityTag } })`.
   - Jika `count === 0`, mencatat kejadian `catatKejadian("akses_ditolak", { userId: pengguna.id, itemId: hasilId.data.id, rute: "PATCH /api/v1/products/[id]" })` dan menjawab `404 Not Found`.

3. **Bukti Sesudah (`docs/bukti/a01-sesudah.txt`) dan Verifikasi Akses Sah:**
   - **Budi (`PENGGUNA`) -> `404 Not Found`:**
     ```http
     HTTP/1.1 404 Not Found
     content-type: application/problem+json

     {"type":"about:blank","title":"Not Found","status":404,"detail":"Produk tidak ditemukan.","instance":"/api/v1/products/7"}
     ```
   - **Ani (pemilik sah) -> `200 OK`:** berhasil memperbarui produk `id=7`.
   - **Admin (`ADMIN`) -> `200 OK`:** berhasil memperbarui dan mengembalikan nama produk `id=7` tanpa pembatasan `pemilikId`.

### Keluaran `npx vitest run tests/api/item-idor.test.ts`

1. **Saat kode rentan dikembalikan (uji terbukti menangkap IDOR):**
   ```text
    ❯ tests/api/item-idor.test.ts (3 tests | 2 failed) 22ms
      ✓ tanpa sesi menghasilkan 401 6ms
      × Budi (PENGGUNA) tidak dapat mengubah item milik Ani (IDOR) -> 404 11ms
        → expected 200 to be 404 // Object.is equality
      × ADMIN dapat mengubah item milik Ani -> 200 tanpa pembatasan pemilikId 4ms
        → expected "spy" to be called with arguments: [ ObjectContaining{…} ]
   ```

2. **Setelah perbaikan (seluruh 3 skenario lulus):**
   ```text
    RUN  v3.2.7 D:/Yusuf/UPER/Semester5/Project_3_MataKuliah/Project-MTM-Solusindo

    ✓ tests/api/item-idor.test.ts (3 tests) 16ms
      ✓ tanpa sesi menghasilkan 401
      ✓ Budi (PENGGUNA) tidak dapat mengubah item milik Ani (IDOR) -> 404
      ✓ ADMIN dapat mengubah item milik Ani -> 200 tanpa pembatasan pemilikId

    Test Files  1 passed (1)
         Tests  3 passed (3)
   ```

---

## 3. Analisis dan Mitigasi Injection (A05)

### A. SQL Injection pada Pencarian `GET /api/v1/products?q=`

- **Kode rentan sementara (`lib/dal/item.ts`, sudah dihapus):**
  ```ts
  // LAB, RENTAN: masukan disambung ke teks SQL
  export async function cariItem(q: string) {
    return prisma.$queryRawUnsafe(
      `SELECT id, name, category, active FROM "Product"
       WHERE active = true AND name ILIKE '%${q}%'`,
    );
  }
  ```
- **Payload uji:** `q=%' OR 1=1 -- ` (dikirim via `curl.exe -s -G --data-urlencode "q=%' OR 1=1 -- " http://localhost:3000/api/v1/products`).
  Klausa `WHERE` berubah menjadi `active = true AND name ILIKE '%%' OR 1=1 -- %'`. Karena operator `AND` dievaluasi lebih dulu daripada `OR`, kondisi `OR 1=1` membuat seluruh baris termasuk item nonaktif (`active = false`) bocor.
- **Bukti sebelum (`docs/bukti/a05-sql-sebelum.txt`):**
  Pencarian normal `q=Panel` hanya menampilkan `id=7` (`active: true`), namun payload SQL injection membocorkan 8 produk termasuk item nonaktif milik Ani:
  ```json
  [...,{"id":8,"name":"Panel Rahasia Nonaktif Ani","category":"RFID Solutions","active":false},{"id":7,"name":"Panel Sensor Lab Ani","category":"People Counting","active":true}]
  ```
- **Kode perbaikan (`lib/dal/item.ts` & validasi Zod di `app/api/v1/products/route.ts`):**
  ```ts
  // AMAN: query builder selalu mengirim nilai sebagai parameter
  export async function cariItem(q: string) {
    return prisma.product.findMany({
      where: {
        active: true,
        name: { contains: q, mode: "insensitive" },
      },
      select: { id: true, name: true, category: true, active: true },
      take: 50,
    });
  }

  // AMAN juga: ${pola} menjadi parameter prepared statement
  export async function cariItemRaw(q: string) {
    const pola = `%${q}%`;
    return prisma.$queryRaw<
      { id: number; name: string; category: string; active: boolean }[]
    >`
      SELECT id, name, category, active FROM "Product"
      WHERE active = true AND name ILIKE ${pola}
      LIMIT 50`;
  }
  ```
  Parameter `q` pada Route Handler juga dibatasi dengan Zod `z.string().trim().max(50)`.
- **Bukti sesudah (`docs/bukti/a05-sql-sesudah.txt`):**
  Payload `%' OR 1=1 -- ` diperlakukan sebagai nilai parameter string biasa dan mengembalikan larik kosong:
  ```json
  []
  ```
  Sementara pencarian normal `q=Panel` tetap mengembalikan `[{"id":7,"name":"Panel Sensor Lab Ani","category":"People Counting","active":true}]`.

### B. Stored XSS pada Halaman Detail Produk (`app/katalog/[id]/page.tsx`)

- **Payload uji:** `<img src=x onerror="alert('XSS ' + document.domain)">` disimpan pada `description` produk Ani (`id=7`).
- **Bukti sebelum (`docs/bukti/a05-xss-sebelum.txt` & `docs/bukti/a05-xss-sebelum.png`):**
  Saat deskripsi dirender sementara menggunakan `dangerouslySetInnerHTML`, server mengirimkan elemen HTML mentah tanpa *escaping*. Ketika halaman `http://localhost:3000/katalog/7` dibuka di Chrome, peramban menyisipkan elemen `<img src="x" onerror="alert('XSS ' + document.domain)">` ke dalam DOM dan langsung memicu dialog JavaScript **`alert: XSS localhost`**:
  ```html
  <p class="mt-6 leading-7 text-slate-600"><img src=x onerror="alert('XSS ' + document.domain)"></p>
  ```
  ![Bukti Stored XSS Sebelum Perbaikan](../bukti/a05-xss-sebelum.png)
- **Perbaikan (`app/katalog/[id]/page.tsx`):**
  Menghapus `dangerouslySetInnerHTML` dan mengembalikan rendering teks standar JSX React dengan kelas Tailwind `whitespace-pre-line` untuk mempertahankan baris baru:
  ```tsx
  {/* AMAN: React meng-escape teks; baris baru diatur oleh CSS */}
  <p className="mt-6 whitespace-pre-line leading-7 text-slate-600">
    {product.description}
  </p>
  ```
- **Bukti sesudah (`docs/bukti/a05-xss-sesudah.txt` & `docs/bukti/a05-xss-sesudah.png`):**
  React meng-escape seluruh karakter HTML sehingga payload tampil sebagai teks biasa, tidak ada elemen `<img>` yang tersisip, tidak ada dialog yang muncul, dan Console Chrome mencatat **0 pelanggaran CSP**:
  ```html
  <p class="mt-6 whitespace-pre-line leading-7 text-slate-600">&lt;img src=x onerror=&quot;alert(&#x27;XSS &#x27; + document.domain)&quot;&gt;</p>
  ```
  ![Bukti Stored XSS Sesudah Perbaikan](../bukti/a05-xss-sesudah.png)
- **Verifikasi `git grep`:**
  `git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe\|executeRawUnsafe" -- app lib components scripts tests prisma` menghasilkan **kosong (0 kecocokan)**.

---

## 4. Konfigurasi dan Rantai Pasok (A02, A03)

### A. Security Headers & Content Security Policy (A02)

1. **Keluaran `node scripts/cek-header.mjs` sebelum perbaikan (`docs/bukti/a02-sebelum.txt`, exit code `1`):**
   ```text
   HILANG content-security-policy
   HILANG x-content-type-options
   HILANG referrer-policy
   HILANG permissions-policy
   BOCOR  x-powered-by: Next.js
   ```
2. **Keluaran `node scripts/cek-header.mjs` sesudah perbaikan (`docs/bukti/a02-sesudah.txt`, exit code `0`):**
   ```text
   OK     content-security-policy
   OK     x-content-type-options
   OK     referrer-policy
   OK     permissions-policy
   ```
   Diverifikasi melalui `curl -I http://localhost:3000/`, header `X-Powered-By` hilang (`poweredByHeader: false`) dan seluruh header keamanan aktif pada pola `source: "/(.*)"`:
   - `Content-Security-Policy`: `default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` *(direktif `'unsafe-eval'` hanya aktif saat `NODE_ENV === "development"` agar stack trace & HMR React/Next.js berjalan; di produksi otomatis dihilangkan)*.
   - `X-Content-Type-Options: nosniff` (mencegah MIME-type sniffing).
   - `Referrer-Policy: strict-origin-when-cross-origin` (membatasi kebocoran path/query pada header `Referer` lintas origin).
   - `Permissions-Policy: camera=(), microphone=(), geolocation=()` (menonaktifkan API perangkat yang tidak dibutuhkan aplikasi).
   - `Strict-Transport-Security` (HSTS) sengaja ditunda hingga aplikasi diakses lewat HTTPS pada tahap *deployment* agar tidak memblokir akses `http://localhost:3000`.

### B. Pemeriksaan Secrets (A02)
- `git ls-files | grep -i "\.env"` -> hanya menampilkan **`.env.example`** (tidak ada `.env`, `.env.local`, atau `.env.test` yang terlacak Git).
- `git log --all --oneline -- .env .env.local` -> **kosong** (belum pernah ter-commit sepanjang riwayat Git sehingga tidak diperlukan rotasi darurat akibat kebocoran riwayat).
- Pemeriksaan `NEXT_PUBLIC_` pada `.env.local` dan `.env` -> **kosong** (tidak ada kunci rahasia yang berawalan `NEXT_PUBLIC_` yang berisiko tertanam di bundel klien).
- `.lab/` telah ditambahkan ke `.gitignore` agar berkas cookie `curl` tidak masuk repositori.

### C. Audit Dependensi & Triase Temuan (A03)
- **Sebelum (`docs/bukti/a03-sebelum.txt`):** `npm audit --omit=dev --audit-level=high` melaporkan **8 kerentanan** (2 moderate, 3 high, 3 critical), termasuk **`cross-spawn` (critical — Windows command/argument injection)** yang dapat diperbaiki langsung tanpa `--force`.
- **Tindakan mitigasi:** Menjalankan `npm audit fix` (tanpa `--force`), dilanjutkan `npm ci` (memasang ulang 567 paket secara deterministik sesuai `package-lock.json`), lalu audit ulang dan `npm audit signatures`.
- **Sesudah (`docs/bukti/a03-sesudah.txt`):**
  - Kerentanan critical **`cross-spawn` berhasil ditutup** (turun dari 8 menjadi 7 temuan).
  - `npm audit signatures` memverifikasi **567/567 paket memiliki tanda tangan registry yang sah** dan **175 paket memiliki attestations terverifikasi**.
  - `npm ls next` memastikan `next@16.4.1` terpasang seragam (deduped).
- **Triase temuan yang tersisa (hanya dapat diperbaiki dengan `--force`):**

| Paket | Severity | Rantai Dependensi | Alasan Tidak Menjalankan `--force` | Rencana Tindak Lanjut |
|---|---|---|---|---|
| `tinypool` & `@vitest/mocker` | Critical / Moderate | `vitest` (`devDependencies`) | `--force` menaikkan `vitest` 3.2.7 -> 5.1.2 (*breaking change*); hanya berjalan di runner pengujian lokal/CI, tidak masuk bundel produksi | Migrasi terencana ke Vitest 5 pada branch terpisah disertai uji penuh seluruh suite |
| `effect` | High | `@prisma/config` -> `prisma` CLI (`devDependencies`) | `--force` akan **menurunkan** `prisma` 7.10.1 -> 6.12.0 yang merusak kompatibilitas Prisma 7 & `@prisma/adapter-pg` | Pantau rilis patch Prisma `7.x` yang memperbarui dependensi internal `effect` |
| `next` (`16.4.1`) | Moderate | Dependensi runtime langsung | Severity di bawah ambang `high`; `package.json` mem-pin `16.4.1`, perbaikan menuju `16.5.1` di luar rentang pin; produk belum memakai Edge runtime / `unstable_cache` dengan root params | Jadwalkan pembaruan terukur ke `next@16.5.1` disertai uji build & regresi sebelum rilis v0.3 |

---

## 5. Autentikasi dan Log (A07, A09)

### A. Rate Limiting Login & Pesan Galat Seragam (A07)
1. **Bukti sebelum (`docs/bukti/a07-sebelum.txt`):**
   Delapan percobaan kata sandi salah terhadap `budi@contoh.test` semuanya menghasilkan `401` karena rate limiting bawaan Better Auth nonaktif pada mode development:
   ```text
   401, 401, 401, 401, 401, 401, 401, 401
   ```
   Perbandingan respons galat antara akun terdaftar (`budi@contoh.test`) dan tidak terdaftar (`tidakada@contoh.test`) terbukti identik:
   ```json
   {"message":"Invalid email or password","code":"INVALID_EMAIL_OR_PASSWORD"}
   ```
   sehingga penyerang tidak dapat melakukan *account enumeration*.
2. **Mitigasi di `lib/auth.ts`:**
   Mengaktifkan `rateLimit` (`enabled: true`, `window: 60`, `max: 100`) dengan aturan khusus `"/sign-in/email": { window: 60, max: 5 }`.
3. **Bukti sesudah (`docs/bukti/a07-sesudah.txt`):**
   Lima percobaan pertama dijawab `401`, sedangkan percobaan ke-6 s.d. ke-8 dijawab `429 Too Many Requests` disertai header `x-retry-after: 60`:
   ```text
   401, 401, 401, 401, 401, 429, 429, 429
   ```
   ```http
   HTTP/1.1 429 Too Many Requests
   x-retry-after: 60
   content-type: application/json

   {"message":"Too many requests. Please try again later."}
   ```

### B. Log Keamanan Terstruktur Tanpa Data Sensitif (A09)
Modul `lib/log-keamanan.ts` menyediakan `catatKejadian(jenis, data)` (satu baris JSON per kejadian melalui `JSON.stringify`) dan `samarkanEmail(email)` (`budi@contoh.test` -> `b***@contoh.test`), terhubung pada hook `after` Better Auth (`lib/auth.ts`) serta `PATCH`/`DELETE /api/v1/products/[id]`.

- **Contoh baris log nyata dari server (`docs/bukti/a09-sesudah.txt`):**
  ```json
  {"waktu":"2026-12-15T09:11:08.073Z","jenis":"login_gagal","email":"b***@contoh.test","rute":"/sign-in/email"}
  {"waktu":"2026-12-15T09:11:09.707Z","jenis":"akses_ditolak","userId":"iEK3VGMSfBFGKcTdg0u0u3YovI2KJlCL","itemId":7,"rute":"PATCH /api/v1/products/[id]"}
  ```
- **Data yang dicatat:** `waktu` (ISO 8601), `jenis` (`login_gagal` | `akses_ditolak`), `email` tersamar atau `userId`, `itemId`, dan `rute`.
- **Data yang sengaja TIDAK dicatat:** kata sandi (plaintext maupun hash), isi header `Cookie`, nilai `better-auth.session_token`, `BETTER_AUTH_SECRET`, `DATABASE_URL`, maupun alamat email lengkap.

---

## 6. Ringkasan Risiko & Keputusan Teknis

### Tautan Tabel Risiko & Hasil Uji Regresi Lengkap
Tabel risiko lengkap untuk **6 kategori OWASP Top 10:2025 (A01, A02, A03, A05, A07, A09)** beserta tautan bukti sebelum/sesudah tersedia di [`docs/keamanan.md`](../keamanan.md#2-tabel-risiko-kontrol-dan-bukti-owasp-top-102025).

Seluruh pemeriksaan regresi setelah mitigasi selesai dengan hasil bersih:
```text
$ npx tsc --noEmit                                                    -> exit 0
$ npm run lint                                                        -> exit 0 (0 errors, 0 warnings)
$ npx vitest run                                                      -> 15 passed | 1 skipped (87 tests passed, termasuk item-idor.test.ts 3/3)
$ node scripts/cek-header.mjs                                         -> 4/4 OK, tanpa X-Powered-By (exit 0)
$ git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe\|executeRawUnsafe" -- app lib components scripts tests prisma -> kosong
```

### Penjelasan Keputusan Teknis
1. **Memilih `prisma.product.updateMany` dengan filter `pemilikId` / `cakupanItem`:** Berbeda dari `update` yang hanya menerima *unique key* (`id`), `updateMany` menerima klausa `where` gabungan `{ id, ...cakupan }` secara atomik di tingkat database (mencegah celah *TOCTOU race condition*) dan mengembalikan `{ count }`. Jika pengguna berstatus `ADMIN`, `cakupan` bernilai `{}` sehingga semua item tetap dapat dikelola; untuk `PENGGUNA`, `pemilikId: p.id` menjamin query tidak pernah menyentuh baris milik orang lain.
2. **Memilih respons `404 Not Found` dibanding `403 Forbidden` pada penolakan IDOR:** Mengembalikan `403` membocorkan informasi kepada penyerang bahwa `id` produk tersebut eksis di basis data meskipun bukan miliknya (*ID enumeration*). Dengan `404` dan pesan netral `"Produk tidak ditemukan."`, respons untuk ID yang tidak ada identik dengan ID milik orang lain. Sementara `403` tetap dipertahankan khusus untuk penolakan berbasis peran pada endpoint tingkat koleksi seperti `GET /api/v1/pengguna`.
3. **Memilih CSP statis (`'unsafe-inline'`) dibanding CSP berbasis *nonce* di `proxy.ts`:** CSP berbasis *nonce* memblokir *inline event handler* secara ketat, tetapi menuntut pembangkitan *nonce* unik per permintaan sehingga memaksa seluruh halaman dirender dinamis dan memengaruhi strategi caching (`cacheComponents: true` di Next.js 16). CSP statis di `next.config.ts` dipilih sebagai *baseline* yang stabil, membatasi asal skrip, `object-src 'none'`, dan `frame-ancestors 'none'`, sembari mengandalkan *escaping* JSX React sebagai pertahanan utama XSS.
4. **Konfigurasi batas *rate limit* (`5` percobaan / `60` detik) pada `/sign-in/email`:** Batas 5 percobaan per menit per IP lebih ketat daripada bawaan Better Auth (3 per 10 detik) dalam jendela satu menit, namun masih memberi ruang wajar bagi pengguna sah yang salah ketik kata sandi. Opsi `enabled: true` diaktifkan eksplisit agar perilaku dapat diverifikasi pada lingkungan `npm run dev`.
5. **Format log JSON satu baris (`JSON.stringify`) dan penyamaran email:** `JSON.stringify` otomatis meng-escape karakter baris baru (`\n`, `\r`) sehingga mencegah *log injection* / pemalsuan entri log, sekaligus memudahkan agregasi oleh sistem pemantau (SIEM/log shipper). Penyamaran email (`b***@contoh.test`) menyeimbangkan kebutuhan investigasi insiden dengan prinsip minimalisasi data pribadi (PII).

### Risiko yang Belum Ditutup
1. **Inline script pada CSP statis (`'unsafe-inline'`):** Rencana peningkatan ke CSP berbasis *nonce* di `proxy.ts` pada tahap penguatan produksi.
2. **Belum adanya `Strict-Transport-Security` (HSTS):** Akan dipasang pada tahap *deployment* HTTPS (pekan 14 / Final Project v1.0).
3. **Penyimpanan *rate limit* masih in-memory:** Penghitung percobaan login hilang saat server dimulai ulang dan tidak dibagikan antar *instance*; untuk produksi *multi-instance* perlu migrasi ke Redis atau penyimpanan basis data.
4. **Temuan `npm audit` yang memerlukan `--force` (`next@16.4.1`, `vitest`, `prisma/effect`):** Sudah ditriase pada Bagian 4C dan dijadwalkan untuk pembaruan terkontrol dengan pengujian regresi penuh.

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan:** Asisten AI Antigravity (model Gemini) pada editor lokal.
- **Perintah utama:** Menginstruksikan asisten untuk menjalankan seluruh tahapan Modul 11 sesuai panduan praktikum OWASP Top 10:2025 pada proyek dengan peran `ADMIN` (`week-11`), mencakup inisialisasi akun sintetis, reproduksi dan mitigasi 6 kategori (A01, A02, A03, A05, A07, A09), pembuatan uji regresi Vitest, pengumpulan bukti di `docs/bukti/`, pembaruan `docs/keamanan.md`, serta penyusunan dokumen teknis ini.
- **Bagian yang dibantu AI:**
  1. Penulisan `lib/log-keamanan.ts`, `lib/dal/item.ts`, `scripts/cek-header.mjs`, dan uji unit `tests/api/item-idor.test.ts`.
  2. Pembaruan `app/api/v1/products/[id]/route.ts`, `app/api/v1/products/route.ts`, `app/katalog/[id]/page.tsx`, `next.config.ts`, dan `lib/auth.ts`.
  3. Pembaruan tabel risiko pada `docs/keamanan.md` dan penyusunan draf `docs/praktikum/modul-11.md`.
- **Cara memverifikasi secara mandiri:**
  1. **Verifikasi A01 (IDOR):** Menjalankan `curl.exe` sebagai Budi sebelum perbaikan (`200 OK` -> `docs/bukti/a01-sebelum.txt`), menjalankan `npx vitest run tests/api/item-idor.test.ts` saat kode rentan (terbukti gagal `expected 200 to be 404`), menerapkan mitigasi, lalu memverifikasi `curl.exe` Budi (`404` -> `docs/bukti/a01-sesudah.txt`), Ani (`200`), Admin (`200`), dan `tests/api/item-idor.test.ts` lulus 3/3.
  2. **Verifikasi A05 (SQLi & XSS):** Mengirim payload `%' OR 1=1 -- ` sebelum (`id=8` `active: false` bocor) dan sesudah (`[]`), memeriksa HTML mentah vs ter-escape pada `/katalog/7`, serta menjalankan `git grep` untuk memastikan nol sisa `$queryRawUnsafe` dan `dangerouslySetInnerHTML`.
  3. **Verifikasi A02 & A03:** Menjalankan `node scripts/cek-header.mjs` sebelum (exit `1`) dan sesudah (exit `0`), memeriksa `git ls-files` & `git log` untuk `.env`, menjalankan `npm audit fix` (tanpa `--force`), `npm ci`, dan `npm audit signatures` (567 paket terverifikasi).
  4. **Verifikasi A07 & A09:** Mengirim 8 permintaan login gagal sebelum (`8×401`) dan sesudah (`5×401`, `3×429` dengan `x-retry-after: 60`), serta memeriksa log server secara langsung untuk memastikan entri JSON `login_gagal` dan `akses_ditolak` tidak mengandung kata sandi, token, maupun cookie.
  5. **Verifikasi Regresi & Git:** Menjalankan `npx tsc --noEmit`, `npm run lint`, `npx vitest run` (87 tes lulus), serta `git status` untuk memastikan `.lab/` dan `.env.local` tidak ter-commit.
