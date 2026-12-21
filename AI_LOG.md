# AI Usage Log

## Penggunaan AI

AI digunakan sebagai alat bantu dalam pengerjaan tugas fondasi kriptografi untuk:
- Memahami perbedaan SHA-256, HMAC-SHA-256, AES, dan Argon2id.
- Membantu merancang komponen pemeriksaan integritas data produk.
- Membantu menyusun implementasi awal HMAC-SHA-256 menggunakan Node.js.
- Membantu menyusun skenario pengujian otomatis menggunakan Vitest.
- Membantu menyusun dokumentasi teknis.

## Keputusan Implementasi

- Algoritma: HMAC-SHA-256.
- Library: modul `node:crypto` bawaan Node.js.
- Tujuan: mendeteksi perubahan data dan memverifikasi autentikasi menggunakan kunci rahasia.
- Pengujian: Vitest.
- Jumlah skenario pengujian: 6.

## Verifikasi

Pengujian otomatis dijalankan menggunakan perintah `npm test`.
Pada pengujian terakhir, seluruh 6 skenario berhasil.

Implementasi dan hasil pengujian tetap perlu dipahami serta diperiksa oleh pengembang sebelum digunakan.

## Keamanan

Kunci dalam pengujian menggunakan data sintetis.
Tidak ada kunci produksi, token, password, atau kredensial pribadi yang dicantumkan dalam dokumentasi.

# Addendum AI Usage Log — Tugas 1 Keamanan Siber

- **Alat:** ChatGPT (OpenAI).
- **Tujuan:** membantu menyusun draf inventaris aset, DFD, ancaman STRIDE, register risiko, dan kontrol berdasarkan implementasi repo.
- **Ringkasan prompt:** pengguna memberikan instruksi tugas/rubrik serta meminta analisis ancaman dan risiko spesifik pada produk MTM Solusindo.
- **Bagian yang dibantu AI:** struktur awal Markdown untuk `asset-inventory.md`, `dfd.md`, `threat-model.md`, `risk-register.md`; konsistensi ID aset/DFD/threat/risiko; usulan skor dan kontrol.
- **Verifikasi/edit oleh pengembang:** periksa diagram terhadap source terbaru; pastikan skor dan alasan sesuai pemahaman sendiri; verifikasi kontrol yang akan dipetakan ke Tugas 2/Tugas 3; render diagram Mermaid dan cocokkan dengan instruksi dosen.
- **Verifikasi sumber:** meninjau repository dan `app/katalog/page.tsx`, `app/kontak/page.tsx`, `lib/crypto/product-integrity.ts`, serta README untuk membedakan fitur runtime dari modul HMAC terpisah.
- **Batasan:** ini analisis awal prototipe, bukan audit keamanan atau penetration test. Kontrol yang direncanakan belum diklaim sudah diterapkan.
- **Keamanan:** jangan masukkan password, token, kunci produksi, atau data pribadi ke repo. Data formulir dalam dokumen adalah jenis data yang mungkin diinput, bukan data pribadi aktual.

# Addendum AI Usage Log — Tugas 3 Kriptografi (Integrasi Kunci Publik & Manajemen Kunci)

- **Alat:** Antigravity / Gemini AI Assistant.
- **Tujuan:** membantu merancang dan mengimplementasikan integrasi tanda tangan digital Ed25519 (RFC 8032) pada alur utama katalog produk, sistem manajemen siklus hidup kunci (pembangkitan, penyimpanan, rotasi, pencabutan, dan penanganan kompromi), pengujian otomatis Vitest, skrip benchmark, serta dokumentasi `KEPUTUSAN.md` dan `docs/kriptografi/tugas-3-kriptografi.md`.
- **Ringkasan perintah (prompt):** pengguna menyerahkan rubrik Tugas 3 Kriptografi (Bagian A & Bagian B) dan meminta integrasi mekanisme kunci publik serta fitur manajemen kunci pada produk MTM Solusindo tanpa merusak fitur Web (`v0.3`) dan Keamanan (`sec-0.3`).
- **Bagian yang dipakai / diubah:**
  - Modul inti `lib/crypto/key-management.ts` dan `lib/crypto/product-attestation.ts` memakai API standar `node:crypto` (`generateKeyPairSync("ed25519")`, `sign(null, ...)`, `verify(null, ...)`).
  - Route Handlers `app/api/v1/crypto/public-keys/route.ts` dan `app/api/v1/products/[id]/attestation/route.ts` serta komponen UI `components/VerifikasiKeaslianProduk.tsx` pada `app/katalog/[id]/page.tsx`.
  - Skrip operasional `scripts/manage-signing-keys.ts` dan `scripts/benchmark-crypto.ts`.
  - Suite uji `tests/crypto/product-attestation.test.ts` (8 skenario), `tests/crypto/key-lifecycle.test.ts` (5 skenario), dan `tests/api/crypto-attestation.test.ts` (3 skenario).
  - Dokumentasi `KEPUTUSAN.md` dan `docs/kriptografi/tugas-3-kriptografi.md`.
- **Cara memeriksa & verifikasi:**
  - Menjalankan `npm run crypto:benchmark` (300 iterasi nyata pada Node.js v24.24.0) untuk memverifikasi perbandingan Ed25519 vs ECDSA P-256 vs RSA-PSS 2048 di `KEPUTUSAN.md`.
  - Menjalankan `npm run crypto:test` (22/22 tes kriptografi lulus) dan `npm run test:run` (111/111 tes penuh lulus).
  - Menjalankan `npm run lint`, `npm run build`, serta `gitleaks` pada riwayat penuh Git untuk memastikan tidak ada kunci privat, token, atau kredensial yang masuk ke repository.
- **Keamanan:** seluruh pengujian menggunakan pasangan kunci sintetis yang dibangkitkan saat runtime/tes; kunci privat lokal hanya disimpan pada environment atau `.lab/` yang diabaikan `.gitignore` dan tidak pernah di-commit.
