# Tugas 3 Kriptografi — Integrasi Kunci Publik Ed25519 & Manajemen Siklus Hidup Kunci

Dokumen ini mendokumentasikan implementasi **Bagian A (Integrasi Mekanisme Kunci Publik ke Alur Utama — 50 poin)** dan **Bagian B (Fitur Kriptografi & Pengelolaan Siklus Hidup Kunci — 50 poin)** pada produk **MTM Solusindo**.

> **Catatan Keputusan Desain:** Perbandingan alternatif algoritma & manajemen kunci beserta hasil benchmark aktual, konsekuensi, dan pemicu peninjauan ulang tersedia lengkap di [`KEPUTUSAN.md`](../../KEPUTUSAN.md).

---

## Bagian A — Integrasi Mekanisme Kunci Publik ke Alur Utama

### A1. Alur Utama yang Diintegrasikan (End-to-End)

Mekanisme kunci publik yang dipilih adalah **Tanda Tangan Digital Ed25519 (RFC 8032 / FIPS 186-5)** menggunakan modul bawaan `node:crypto` (`sign(null, payload, privateKey)` dan `verify(null, payload, publicKey, signature)`).

Alur utama lengkap pada produk **MTM Solusindo**:
1. **Masukan & Sumber Kebenaran Data:** Data produk tersimpan di PostgreSQL (`Product`) dan dilindungi tag integritas internal HMAC-SHA-256 (`Product.integrityTag`).
2. **Penerbitan Sertifikat Spesifikasi Produk Bertanda Tangan Digital:**
   - Pada halaman detail produk [`app/katalog/[id]/page.tsx`](../../app/katalog/[id]/page.tsx) maupun REST API [`GET /api/v1/products/[id]/attestation`](../../app/api/v1/products/[id]/attestation/route.ts), server terlebih dahulu memverifikasi HMAC-SHA-256 secara *fail-closed* (`verifikasiIntegritasProduk`).
   - Selanjutnya server menyusun payload kanonis deterministik (`serializeAttestationPayload`) dan menandatanganinya memakai kunci privat Ed25519 aktif (`signProductAttestation`), menghasilkan objek `SignedProductAttestation` (`algorithm: "Ed25519"`, `keyId`, `publicKeyFingerprint`, `payload`, `signature` 64-byte Base64).
3. **Distribusi Kunci Publik & Verifikasi:**
   - Klien/pelanggan B2B mengambil daftar kunci publik dan sidik jari SHA-256 melalui [`GET /api/v1/crypto/public-keys`](../../app/api/v1/crypto/public-keys/route.ts) (tidak pernah memuat kunci privat).
   - Verifikasi dapat dilakukan baik melalui endpoint [`POST /api/v1/products/[id]/attestation`](../../app/api/v1/products/[id]/attestation/route.ts), tombol interaktif pada komponen UI [`components/VerifikasiKeaslianProduk.tsx`](../../components/VerifikasiKeaslianProduk.tsx), maupun secara offline oleh pihak ketiga memakai `verifyProductAttestation(dokumen, { publicKeyPem })`.
4. **Penanganan Gagal Tertutup (*Fail-Closed*):**
   - Setiap kegagalan — perubahan 1 karakter pada payload, modifikasi tanda tangan, format Base64 bukan 64 byte, algoritma bukan Ed25519, `keyId` tidak dikenal, ketidakcocokan fingerprint SHA-256, atau kunci berstatus `revoked` — langsung menghasilkan `valid: false` (dan HTTP `422` RFC 9457 Problem Details pada API) tanpa pernah meloloskan dokumen atau membocorkan kunci privat.

---

### A2. Tabel Peran Kunci, Alur Data, dan Keaslian Kunci Publik

#### Tabel Peran Kunci

| Kunci | Algoritma & Parameter | Pembuat | Pemegang | Tujuan | Tempat Penyimpanan |
|---|---|---|---|---|---|
| **Catalog Signing Private Key** (`CATALOG_SIGNING_PRIVATE_KEY`) | Ed25519 PKCS#8 (256-bit private scalar, RFC 8032) | Server / Admin via CSPRNG `generateKeyPairSync("ed25519")` | Hanya proses server backend MTM Solusindo | Menandatangani lembar spesifikasi produk resmi (`signProductAttestation`) | Environment server lokal (`.env`) atau berkas lokal `.lab/signing-keyring.json` (mode `0600`, diabaikan `.gitignore`). **Tidak pernah di-commit ke Git atau dikirim ke browser.** |
| **Catalog Signing Public Key** (`publicKeyPem` + `keyId`) | Ed25519 SPKI PEM (44 byte DER) | Diderivasi langsung dari pasangan kunci privat | Publik (pelanggan B2B, mitra pengadaan, verifikator API/UI) | Memverifikasi keaslian & integritas tanda tangan produk tanpa rahasia | Registri publik `GET /api/v1/crypto/public-keys` beserta metadata siklus hidup (`active` / `rotated` / `revoked`) |
| **Public Key Fingerprint** (`fingerprintSha256`) | SHA-256 dari DER SPKI kunci publik (`SHA256:<64 hex>`) | Dihitung deterministik oleh `computePublicKeyFingerprint()` | Publik & kanal *out-of-band* (kontrak / dokumentasi resmi) | **Memastikan keaslian kunci publik** (*public key pinning*) agar klien mendeteksi substitusi kunci publik (*MITM / key substitution*) | Diterbitkan bersama registri `/api/v1/crypto/public-keys`, disematkan di dokumen sertifikat, dan dapat dicocokkan *out-of-band* oleh mitra |
| **Product Integrity Key** (`PRODUCT_INTEGRITY_KEY`, v0.2) | HMAC-SHA-256 (32 byte / 256-bit Base64 kanonis) | Admin server via CSPRNG `randomBytes(32)` | Hanya server backend MTM Solusindo | Integritas internal record database `Product.integrityTag` sebelum tanda tangan publik diterbitkan | Environment server (`.env`), terpisah dari pasangan kunci Ed25519 |

#### Cara Memastikan Keaslian Kunci Publik
1. **Fingerprint Pinning (SHA-256 SPKI DER):** Setiap kunci publik Ed25519 memiliki sidik jari deterministik `SHA256:<64 hex>` yang dihitung langsung dari representasi biner DER SPKI (`computePublicKeyFingerprint`). Mitra dapat memverifikasi kecocokan fingerprint yang tampil di `/api/v1/crypto/public-keys` dan halaman `/katalog/[id]` terhadap fingerprint resmi yang disepakati *out-of-band*.
2. **Distribusi melalui HTTPS (TLS 1.2/1.3):** Pada deployment `compose.yaml` (`sec-0.3`), registri kunci publik disajikan melalui reverse proxy Nginx HTTPS dengan HSTS sehingga terlindungi dari intersepsi *in-transit*.
3. **Verifikasi Pengecekan Ganda:** `verifyProductAttestation()` mencocokkan `keyId`, status kunci (`active`/`rotated` vs `revoked`), dan `publicKeyFingerprint` sebelum menjalankan `crypto.verify()`.

#### Diagram Alur Data Kriptografi Kunci Publik

```mermaid
flowchart LR
  subgraph Server["Server Backend MTM Solusindo (Trusted Boundary)"]
    DB[("PostgreSQL\nProduct + integrityTag")] -->|"1. Baca + cek HMAC fail-closed"| SIGN["signProductAttestation()\nEd25519 (RFC 8032)"]
    PRIV[("Private Key Ed25519\n.env / .lab 0600")] -->|"2. Kunci privat aktif (kid)"| SIGN
    ADMIN["Admin (RBAC ADMIN)"] -->|"Rotasi / Cabut Kompromi"| KR["SigningKeyRing\nlib/crypto/key-management.ts"]
    KR -->|"Update status:\nactive / rotated / revoked"| REG["GET /api/v1/crypto/public-keys\n(Public PEM + SHA-256 Fingerprint)"]
    KR -.->|"Hapus private key\nsaat rotate/revoke"| PRIV
  end

  SIGN -->|"3. SignedProductAttestation\n(payload + sig 64B + kid + fp)"| CLIENT["Pelanggan B2B / UI /katalog/[id]"]
  REG -->|"4. Kunci Publik + Fingerprint\n(via HTTPS + Pinning)"| CLIENT
  CLIENT -->|"5. Verifikasi Offline atau\nPOST /api/v1/products/[id]/attestation"| VER{"verifyProductAttestation()\nFail-Closed"}
  VER -->|"Valid & bukan revoked"| OK["200 VALID\nKeaslian Terbukti"]
  VER -->|"Tampered / Wrong Key /\nKey Revoked"| FAIL["422 DITOLAK\nFail-Closed"]
```

---

### A3. Skenario Uji Alur Utama & Keluaran Pengujian Otomatis

Seluruh skenario otomatis berjalan deterministik dan dapat diulang kapan saja melalui `npm run crypto:test`:

| ID | Jenis | Skenario Pengujian | Berkas Uji | Hasil Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|---|
| **S1** | Positif | Pembangkitan pasangan kunci Ed25519 & fingerprint SHA-256 SPKI deterministik | `tests/crypto/product-attestation.test.ts` | Kunci PEM valid, `SHA256:<64 hex>` konsisten | Lulus | Lulus |
| **S2** | Positif | Penandatanganan & verifikasi dokumen spesifikasi produk via registri | `tests/crypto/product-attestation.test.ts` | Tanda tangan tepat 64 byte, `valid: true` (`VALID`) | Lulus | Lulus |
| **S3** | Positif | Verifikasi offline oleh pihak eksternal hanya memakai `publicKeyPem` | `tests/crypto/product-attestation.test.ts` | `valid: true` tanpa akses kunci privat | Lulus | Lulus |
| **S4** | **Negatif 1** | Payload produk diubah 1 karakter setelah ditandatangani (tampering) | `tests/crypto/product-attestation.test.ts` | `valid: false`, `reason: "SIGNATURE_INVALID"` | Lulus | Lulus |
| **S5** | **Negatif 2** | Tanda tangan rusak / bukan 64 byte / bit-flip 1 bit | `tests/crypto/product-attestation.test.ts` | `valid: false` (`INVALID_SIGNATURE_FORMAT` / `SIGNATURE_INVALID`) | Lulus | Lulus |
| **S6** | **Negatif 3** | Verifikasi memakai kunci publik pasangan lain (impersonation) | `tests/crypto/product-attestation.test.ts` | `valid: false` (`FINGERPRINT_MISMATCH` / `SIGNATURE_INVALID`) | Lulus | Lulus |
| **S7** | **Negatif 4** | Verifikasi dengan `keyId` tidak terdaftar di registri | `tests/crypto/product-attestation.test.ts` | `valid: false`, `reason: "UNKNOWN_KEY_ID"` | Lulus | Lulus |
| **S8** | **Negatif 5** | Serangan downgrade algoritma (`algorithm: "HS256"`) | `tests/crypto/product-attestation.test.ts` | `valid: false`, `reason: "UNSUPPORTED_ALGORITHM"` | Lulus | Lulus |
| **A1** | Positif | `GET /api/v1/crypto/public-keys` mengembalikan registri & fingerprint tanpa private key | `tests/api/crypto-attestation.test.ts` | HTTP `200`, tidak mengandung `BEGIN PRIVATE KEY` | Lulus | Lulus |
| **A2** | Positif + Negatif | End-to-end `GET` → `POST /api/v1/products/[id]/attestation` (asli vs tampered) | `tests/api/crypto-attestation.test.ts` | Asli `200 valid:true`; Tampered `422` RFC 9457 `SIGNATURE_INVALID` | Lulus | Lulus |

---

## Bagian B — Fitur Kriptografi & Pengelolaan Siklus Hidup Kunci

### B1. Rancangan Fitur Berbasis Kebutuhan Pengguna

- **Masalah:** Pada katalog B2B MTM Solusindo, spesifikasi perangkat (*People Counting*, *RFID Solutions*, *POS Systems*, *Barcode Scanners*, *Data Collection*) sering diteruskan antar tim pengadaan dan mitra. Sebelumnya (v0.2), integritas hanya memakai HMAC simetris sehingga **pelanggan eksternal tidak dapat memverifikasi** apakah lembar spesifikasi yang mereka terima asli dari MTM Solusindo atau sudah diubah perantara. Selain itu, tanpa manajemen siklus hidup kunci, kebocoran atau pergantian kunci penandatanganan tidak memiliki prosedur rotasi maupun pencabutan yang aman.
- **Pengguna yang Dilayani:**
  1. **Pelanggan B2B / Tim Pengadaan:** Memverifikasi keaslian lembar spesifikasi produk secara instan melalui panel UI `/katalog/[id]`, API publik, atau verifikasi offline memakai kunci publik + fingerprint SHA-256.
  2. **Admin MTM Solusindo (`ADMIN`):** Mengelola siklus hidup kunci penandatanganan (pembangkitan, rotasi berkala, dan pencabutan darurat jika kunci terkompromi).
- **Ancaman yang Ditangani:**
  - *Tampering* spesifikasi produk oleh perantara/pihak ketiga setelah data keluar dari server.
  - *Impersonation / Spoofing* dokumen katalog palsu yang mengatasnamakan MTM Solusindo.
  - *Key Compromise:* penyalahgunaan kunci privat yang bocor untuk menandatangani katalog palsu.
  - *Unauthorized Key Operations:* percobaan rotasi/pencabutan kunci oleh pengguna non-admin.
- **Asumsi dan Batas Keamanan Eksplisit:**
  1. **Bukan Enkripsi (Tidak Menyediakan Kerahasiaan):** Ed25519 menjamin **integritas, autentikasi sumber, dan *non-repudiation***, bukan kerahasiaan payload — spesifikasi katalog memang bersifat publik.
  2. **Keamanan Kunci Privat:** Penyerang yang menguasai server dan mencuri kunci privat dapat membuat tanda tangan sah sampai Admin menjalankan prosedur kompromi (`revoke` + ganti kunci).
  3. **Kepercayaan Kanal Fingerprint:** Untuk mencegah *MITM key substitution* pada registri, mitra bernilai tinggi harus memverifikasi `fingerprintSha256` melalui kanal *out-of-band* dan mengakses API melalui HTTPS.
  4. **Keselarasan State Multi-Instance:** Pada tahap prototipe lokal, state keyring disimpan di memori/berkas `.lab/signing-keyring.json`; untuk produksi multi-instance diperlukan penyimpanan terpusat + HSM/KMS (lihat `KEPUTUSAN.md` ADR-02).

---

### B2 & B3. Implementasi Fitur & Siklus Hidup Kunci

| Fase Siklus Hidup | Implementasi Kode & Antarmuka | Perilaku Sistem |
|---|---|---|
| **1. Pembangkitan (*Generation*)** | `generateSigningKeyPair()` di [`lib/crypto/key-management.ts`](../../lib/crypto/key-management.ts), CLI `npm run crypto:keys -- generate` | Menggunakan CSPRNG bawaan Node.js untuk menghasilkan pasangan Ed25519 + `keyId` unik + `fingerprintSha256`. |
| **2. Penyimpanan (*Storage*)** | `createKeyRingFromEnv()` + `saveToLocalLabFile()` | Kunci privat hanya di `.env` (`CATALOG_SIGNING_PRIVATE_KEY`) atau `.lab/signing-keyring.json` (mode `0600`, diabaikan `.gitignore`). Registri publik hanya menyimpan `publicKeyPem`, `keyId`, status, dan fingerprint. |
| **3. Rotasi Berkala (*Rotation*)** | `SigningKeyRing.rotateKey()`, API `POST /api/v1/crypto/public-keys` (`action: "rotate"`, khusus `ADMIN`), CLI `npm run crypto:keys -- rotate` | Kunci lama diubah statusnya ke `rotated` (private key dihapus dari memori, tetapi public key tetap dipertahankan untuk memverifikasi dokumen historis). Kunci Ed25519 baru langsung `active` + dicatat ke log `kunci_dirotasi`. |
| **4. Pencabutan & Penanganan Kompromi (*Revocation & Compromise*)** | `SigningKeyRing.handleKeyCompromise()`, API `POST /api/v1/crypto/public-keys` (`action: "compromise"`, khusus `ADMIN`), env darurat `CATALOG_REVOKED_KEY_IDS`, CLI `npm run crypto:keys -- compromise <keyId>` | Kunci terkompromi langsung berubah status ke `revoked` (`reason: "key_compromise"`), private key dihapus, log `kunci_dicabut` tercatat, **seluruh dokumen lama dari kunci tersebut otomatis ditolak fail-closed (`KEY_REVOKED_COMPROMISED`)**, dan kunci Ed25519 pengganti langsung dibangkitkan & diaktifkan. |

---

### B4. Pengujian Fitur (Manfaat Sebelum vs Sesudah & Siklus Hidup Kunci)

| ID | Jenis | Skenario Pengujian Fitur | Berkas Uji | Hasil Diharapkan | Hasil Aktual | Status |
|---|---|---|---|---|---|---|
| **F1** | **Manfaat (Sebelum vs Sesudah)** | Membandingkan HMAC simetris (pelanggan tanpa secret gagal memverifikasi) vs Ed25519 + Registri Kunci Publik (pelanggan memverifikasi dokumen asli `valid: true` & mendeteksi pemalsuan `valid: false`) | `tests/crypto/key-lifecycle.test.ts` | Sebelum: gagal verifikasi pihak ketiga; Sesudah: verifikasi publik berhasil & tampering ditolak | Lulus | Lulus |
| **F2** | Positif (Rotasi) | Generate `v1` → Sign dok lama → `rotateKey("v2")` → Sign dok baru | `tests/crypto/key-lifecycle.test.ts` | Dok lama (`rotated`) tetap `valid: true`; dok baru memakai `v2` (`active`) | Lulus | Lulus |
| **F3** | **Negatif Kritis (Kompromi)** | `handleKeyCompromise("v1", "v2")` setelah dokumen `v1` beredar | `tests/crypto/key-lifecycle.test.ts` | Dok `v1` langsung ditolak `valid: false` (`KEY_REVOKED_COMPROMISED`); dok baru dengan `v2` valid `true` | Lulus | Lulus |
| **F4** | **Negatif (Fail-Closed Sign)** | Mencoba `signProductAttestation()` setelah kunci aktif dicabut tanpa pengganti | `tests/crypto/key-lifecycle.test.ts` | Melempar Error fail-closed (`Tidak ada kunci penandatanganan aktif.`) | Lulus | Lulus |
| **F5** | Positif (Penyimpanan) | Simpan & muat keyring ke berkas lokal lalu inspeksi snapshot publik | `tests/crypto/key-lifecycle.test.ts` | State `active`/`rotated` terjaga; snapshot publik 0 kemunculan `BEGIN PRIVATE KEY` | Lulus | Lulus |
| **A3** | RBAC & Kompromi API | `POST /api/v1/crypto/public-keys` untuk tamu (`401`), `PENGGUNA` (`403`), `ADMIN` (`200` compromise) lalu verifikasi dok lama (`422 KEY_REVOKED_COMPROMISED`) | `tests/api/crypto-attestation.test.ts` | Akses non-admin ditolak; pascakompromi API menolak dok lama dengan `422` RFC 9457 | Lulus | Lulus |

**Keluaran Pengujian Terbaru (`21 Desember 2026`, `npm run test:run`):**
- Total seluruh suite proyek: **19 berkas uji lulus (111 tes lulus, 0 gagal)**.
- Khusus suite kriptografi (`npm run crypto:test`): **4 berkas uji lulus (22 tes lulus, 0 gagal)**:
  - `tests/crypto/product-integrity.test.ts` (6 tes)
  - `tests/crypto/product-attestation.test.ts` (8 tes)
  - `tests/crypto/key-lifecycle.test.ts` (5 tes)
  - `tests/api/crypto-attestation.test.ts` (3 tes)

---

## Panduan Demonstrasi (±3 Menit — Pekan 13)

1. **Tunjukkan Alur Utama di Browser (60 detik):**
   - Buka halaman detail produk `/katalog/1` → tunjukkan panel **Sertifikat Keaslian Spesifikasi (Ed25519)** berisi `keyId`, `SHA256:...` fingerprint, dan tautan `/api/v1/crypto/public-keys`.
   - Klik **"Verifikasi Tanda Tangan Asli"** → muncul status hijau `VALID`.
   - Klik **"Uji Simulasi Tampering (Harus Ditolak)"** → muncul status merah `DITOLAK (FAIL-CLOSED) — SIGNATURE_INVALID`.
2. **Tunjukkan Siklus Hidup Kunci & Kompromi di Terminal (60 detik):**
   ```bash
   npm run crypto:keys -- status
   npm run crypto:keys -- rotate
   npm run crypto:keys -- compromise
   npm run crypto:keys -- status
   ```
3. **Jalankan Uji Otomatis & Benchmark Nyata (60 detik):**
   ```bash
   npm run crypto:test
   npm run crypto:benchmark
   ```
