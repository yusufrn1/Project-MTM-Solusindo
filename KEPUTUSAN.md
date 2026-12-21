# Catatan Keputusan Desain Kriptografi — MTM Solusindo (`KEPUTUSAN.md`)

Dokumen ini mencatat keputusan arsitektur kriptografi pada produk **MTM Solusindo** (dari `v0.1`/`v0.2` hingga `v0.3`), mencakup alternatif yang dibandingkan, kriteria evaluasi, bukti ukuran/pengujian aktual, konsekuensi, serta pemicu peninjauan ulang (*re-evaluation triggers*).

Seluruh implementasi menggunakan modul standar `node:crypto` bawaan Node.js tanpa menciptakan algoritma kriptografi baru.

---

## ADR-01: Pemilihan Algoritma Tanda Tangan Digital Kunci Publik (Ed25519)

### Konteks
Pada Milestone 2 (`v0.2`), integritas data produk di database dilindungi oleh **HMAC-SHA-256** (`lib/crypto/product-integrity.ts`). Namun, HMAC bersifat simetris sehingga hanya server pemegang `PRODUCT_INTEGRITY_KEY` yang dapat memverifikasi tag. Pada Milestone 3 (`v0.3`), MTM Solusindo membutuhkan mekanisme **kunci publik** agar pelanggan B2B dan mitra pengadaan dapat memverifikasi keaslian lembar spesifikasi produk (*Product Specification Attestation*) secara mandiri tanpa pernah menerima kunci rahasia server.

### Perbandingan Alternatif & Bukti Benchmark Aktual

Pengukuran dilakukan langsung melalui `npm run crypto:benchmark` (`scripts/benchmark-crypto.ts`, **300 iterasi**, Node.js `v24.24.0`, payload JSON spesifikasi produk MTM Solusindo):

| Kriteria | **Ed25519 (RFC 8032)** *(Dipilih)* | **ECDSA P-256 + SHA-256** | **RSA-PSS 2048 + SHA-256** |
|---|---|---|---|
| **Tingkat keamanan** | ~128-bit (Curve25519 / EdDSA, FIPS 186-5) | ~128-bit (NIST P-256) | ~112-bit (2048-bit; perlu 3072-bit untuk 128-bit) |
| **Determinisme & risiko nonce** | **Deterministik** — kebal terhadap kegagalan CSPRNG *nonce reuse* | Bergantung pada nonce acak $k$; kebocoran/reuse $k$ membocorkan kunci privat | Bergantung pada *salt* acak PSS |
| **Waktu pembangkitan kunci** | **0,52 ms** | 0,22 ms | 17,66 ms (~34× lebih lambat) |
| **Rata-rata waktu sign** | **0,030 ms** | 0,021 ms | 0,442 ms (~14,7× lebih lambat) |
| **Rata-rata waktu verify** | **0,083 ms** | 0,055 ms | 0,019 ms |
| **Ukuran kunci publik (SPKI DER)** | **44 byte** | 91 byte | 294 byte (~6,7× lebih besar) |
| **Ukuran tanda tangan** | **64 byte tetap** | ~70–72 byte (DER variabel) | 256 byte (4× lebih besar) |
| **Kompleksitas parameter** | Minim kesalahan (`sign(null, data, key)`) | Perlu pemilihan kurva, hash, dan encoding DER/IEEE P1363 | Perlu pilihan modulus, hash, padding PSS, & panjang salt |

### Keputusan & Alasan
Memilih **Ed25519 (RFC 8032)** menggunakan `node:crypto` (`generateKeyPairSync("ed25519")`, `sign(null, ...)`, `verify(null, ...)`):
1. **Aman secara default (*misuse-resistant*):** Tidak memiliki risiko fatal *nonce reuse* seperti ECDSA dan tidak rawan salah konfigurasi padding seperti RSA.
2. **Ukuran paling ringkas:** Kunci publik hanya 44 byte DER dan tanda tangan tetap 64 byte (88 karakter Base64), ideal untuk respons JSON REST API (`/api/v1/products/[id]/attestation`) dan tampilan UI detail produk.
3. **Kinerja tinggi:** Keygen 0,52 ms dan sign 0,030 ms memungkinkan penerbitan sertifikat per permintaan dan rotasi kunci secara cepat.

### Konsekuensi
- **Positif:** Implementasi bersih, cepat, deterministik, validasi panjang ketat (tepat 64 byte), dan bebas dependensi pihak ketiga.
- **Negatif:** Beberapa perangkat/HSM enterprise lawas atau standar regulasi tertentu (mis. profil lama yang hanya mengizinkan RSA/ECDSA P-256) belum tentu mendukung Ed25519 secara langsung.

### Pemicu Peninjauan Ulang (*Re-evaluation Triggers*)
- Apabila mitra enterprise atau regulasi mewajibkan integrasi ke HSM/PKI yang hanya mendukung ECDSA P-256 atau X.509 RSA.
- Apabila kebijakan organisasi mulai mewajibkan migrasi ke tanda tangan *Post-Quantum Cryptography* (NIST FIPS 204 **ML-DSA** / hibrida Ed25519+ML-DSA) untuk ketahanan jangka panjang terhadap komputer kuantum.

### Bukti Uji Pendukung
- Benchmark aktual: `npm run crypto:benchmark` (`scripts/benchmark-crypto.ts`).
- Pengujian otomatis: `tests/crypto/product-attestation.test.ts` (8 skenario lulus, termasuk 5 uji negatif) dan `tests/api/crypto-attestation.test.ts` (3 skenario lulus).

---

## ADR-02: Manajemen Siklus Hidup Kunci Asimetris (Keyring Terversi + Registri Publik + Fingerprint SHA-256)

### Konteks
Tanda tangan digital hanya dapat dipercaya apabila aplikasi memiliki mekanisme formal untuk membangkitkan kunci, mendistribusikan kunci publik secara terverifikasi, merotasi kunci berkala, serta mencabut kunci secara instan apabila terjadi kompromi.

### Perbandingan Alternatif

| Kriteria | **Env/Local Secret + Keyring Terversi (`keyId` + status + SHA-256 Fingerprint)** *(Dipilih)* | **Single Static Keypair (tanpa `keyId`/status)** | **Cloud KMS / HSM Terkelola (AWS KMS / Vault)** |
|---|---|---|---|
| **Rotasi tanpa gangguan** | **Ya** (`active` -> `rotated`, dokumen lama tetap terverifikasi) | Tidak (mengganti kunci langsung merusak verifikasi dokumen lama) | Ya |
| **Penanganan kompromi fail-closed** | **Ya** (status `revoked` langsung menolak semua dokumen `keyId` terkait + buat kunci pengganti) | Tidak ada mekanisme pencabutan granular | Ya |
| **Verifikasi keaslian kunci publik** | Registri `/api/v1/crypto/public-keys` + **SHA-256 SPKI fingerprint pinning** | Rawan penggantian diam-diam tanpa `keyId`/fingerprint | Sertifikat/attestation KMS |
| **Kompleksitas & biaya akademik** | **Rendah** (tanpa biaya cloud, dapat dijalankan & diuji lokal 100% deterministik) | Sangat rendah tetapi tidak aman | Tinggi (butuh akun cloud, biaya, & koneksi eksternal) |

### Keputusan & Alasan
Memilih **Keyring Terversi (`lib/crypto/key-management.ts`)** yang menyimpan kunci privat secara terpisah dari repository (environment variable `CATALOG_SIGNING_PRIVATE_KEY` atau berkas lokal `.lab/signing-keyring.json` bermode `0600` yang diabaikan `.gitignore`), dan mempublikasikan metadata kunci publik + `fingerprintSha256` + status siklus hidup (`active` | `rotated` | `revoked`) melalui `GET /api/v1/crypto/public-keys`. Operasi rotasi & penanganan kompromi dilindungi khusus peran `ADMIN` (`POST /api/v1/crypto/public-keys` dan CLI `npm run crypto:keys`) serta dicatat ke log keamanan terstruktur (`kunci_dirotasi`, `kunci_dicabut`).

### Konsekuensi
- **Positif:** Mendukung rotasi tanpa memutus verifikasi dokumen historis, penanganan kompromi *fail-closed* secara instan (`KEY_REVOKED_COMPROMISED`), nol rahasia di repository Git, dan seluruh skenario dapat diuji otomatis tanpa ketergantungan cloud.
- **Negatif:** Kunci privat masih berada di memori/environment proses server aplikasi; bila server aplikasi diambil alih penuh (*full host compromise*), penyerang dapat membaca kunci privat aktif (yang harus dimitigasi dengan segera menjalankan prosedur `compromise` & rotasi).

### Pemicu Peninjauan Ulang
- Saat aplikasi masuk fase produksi multi-instance / *load-balanced*, penyimpanan kunci privat harus dipindahkan ke **Cloud KMS / HashiCorp Vault Transit / HSM** agar kunci privat tidak pernah keluar dari batas perangkat keras (*non-exportable*) dan status registri/pencabutan sinkron lintas instance (mis. via database/Redis terproteksi).

### Bukti Uji Pendukung
- `tests/crypto/key-lifecycle.test.ts` (5 skenario lulus: manfaat sebelum vs sesudah, rotasi berkala, penanganan kompromi fail-closed, penolakan penandatanganan tanpa kunci aktif, dan persistensi tanpa kebocoran kunci privat).
- `tests/api/crypto-attestation.test.ts` (verifikasi RBAC `401`/`403`/`200` untuk rotasi/kompromi dan penolakan `422 KEY_REVOKED_COMPROMISED`).

---

## ADR-03: Koeksistensi HMAC-SHA-256 (Internal DB) dan Ed25519 (Publik)

### Keputusan
Mempertahankan **HMAC-SHA-256** (`lib/crypto/product-integrity.ts`, v0.2) untuk memverifikasi integritas baris `Product` saat dibaca dari PostgreSQL, dan melapisinya dengan **Ed25519** (`lib/crypto/product-attestation.ts`, v0.3) untuk menerbitkan sertifikat keaslian spesifikasi produk yang dapat diverifikasi publik.

### Alasan & Konsekuensi
- `GET /api/v1/products/[id]/attestation` memverifikasi `Product.integrityTag` (HMAC) terlebih dahulu sebelum menandatangani dengan Ed25519. Jika baris di database dimodifikasi secara ilegal, server gagal tertutup (menolak menerbitkan tanda tangan Ed25519 untuk data tercemar).
- Kedua mekanisme bersifat **autentikasi & integritas**, bukan enkripsi. Apabila di masa depan katalog menyimpan informasi rahasia/PII (mis. penawaran harga privat pelanggan), diperlukan lapisan enkripsi AEAD (**AES-256-GCM**) terpisah.
