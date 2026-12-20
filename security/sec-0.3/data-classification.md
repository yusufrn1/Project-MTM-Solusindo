# Klasifikasi dan Perlindungan Data — MTM Solusindo (`sec-0.3`)

Dokumen ini menetapkan klasifikasi data pada aplikasi **MTM Solusindo (v0.3)** beserta kontrol perlindungan *in-transit*, *at-rest*, akses, dan kebijakan cadangan (*backup*).

---

## 1. Matriks Klasifikasi Data

| Kelas Data | Contoh Aset Data di MTM Solusindo | Dampak Kebocoran / Perubahan | Kontrol Perlindungan |
|---|---|---|---|
| **Publik** | Daftar & detail produk aktif (`Product`: `name`, `category`, `description`, `features`, ilustrasi), ulasan pengunjung (`Review`), suhu lingkungan Open-Meteo (`GET /api/v1/cuaca`). | Kerusakan reputasi jika katalog diubah tanpa izin (integritas lebih kritis daripada kerahasiaan). | Integritas dijaga dengan **HMAC-SHA-256** (`Product.integrityTag`, verifikasi *fail-closed* saat baca); mutasi wajib autentikasi Better Auth + RBAC + anti-IDOR; dikirim melalui **HTTPS (TLS 1.2/1.3)** dengan header keamanan (`CSP`, `HSTS`, `X-Content-Type-Options`). |
| **Internal** | Source code, dokumentasi teknis & OpenAPI, log aplikasi & reverse proxy terpusat (`nginx-proxy`, `app`, `db`), data produk nonaktif (`active=false`), metadata pengguna non-rahasia (`id`, `role`). | Membantu pengintaian (*reconnaissance*) jika bocor; perubahan log mengganggu forensik. | Email pada log disamarkan (`samarkanEmail()` -> `b***@contoh.test`); produk nonaktif disaring pada pencarian publik (`active: true`); akses `GET /api/v1/pengguna` dibatasi khusus peran `ADMIN` (`401`/`403`) dengan DTO minimal; timestamp diseragamkan UTC ISO-8601. |
| **Rahasia / Sensitif** | Kredensial akun & hash kata sandi (`Account.password`, `DEMO_KATA_SANDI_HASH`), token sesi (`Session.token`, cookie `better-auth.session_token`), kunci kriptografi (`PRODUCT_INTEGRITY_KEY`, `BETTER_AUTH_SECRET`), kredensial DB (`POSTGRES_ADMIN_PASSWORD`, `APP_DB_PASSWORD`), kunci privat TLS (`server.key`), file dump backup SQL. | Kompromi akun, eskalasi hak akses, pemalsuan tag HMAC, atau pengambilalihan database. | **Tidak pernah di-commit ke Git** (diabaikan di `.gitignore` + diaudit dengan `gitleaks` pada riwayat penuh Git); password di-hash slow hash (`scrypt`); cookie sesi `HttpOnly` + `SameSite=Lax` + `Secure` di balik HTTPS; prinsip *least privilege* DB (`mtm_runtime` hanya DML, tanpa DDL/superuser); DB berada di network Docker `backend` (`internal: true`) tanpa port host; backup disimpan lokal di folder terabaikan `.gitignore` dengan verifikasi checksum SHA-256. |

---

## 2. Kontrol Perlindungan Lapisan Jaringan & Penyimpanan

1. **Data in Transit:**
   - Seluruh akses klien masuk melalui reverse proxy Nginx (`443/tcp`) dengan **TLS 1.2 & TLS 1.3 only** (protokol usang SSLv3/TLS 1.0/TLS 1.1 dinonaktifkan) serta redirect otomatis `80 -> 443` dan header `Strict-Transport-Security`.
   - Lalu lintas internal `proxy -> app` berjalan di network `edge`, sedangkan `app -> db` terisolasi di network `backend` (`internal: true`).
2. **Data at Rest & Least Privilege:**
   - Volume PostgreSQL hanya diakses oleh container `db` (user `postgres`, `cap_drop: ALL`, `no-new-privileges: true`) tanpa eksposur port host `5432`.
   - Aplikasi runtime terhubung memakai role `mtm_runtime` (hak `SELECT`, `INSERT`, `UPDATE`, `DELETE` saja), terpisah dari `mtm_owner` yang hanya digunakan saat migrasi (`--profile ops`) dan backup/restore.
3. **Kebijakan Backup & Pemulihan:**
   - **Metode:** Logical dump PostgreSQL terkompresi (`pg_dump --clean --if-exists | gzip`) + hash integritas **SHA-256** (`security/sec-0.3/backup-and-restore-test.mjs`).
   - **Target RPO:** ≤ 24 jam (backup terjadwal harian) dan backup *ad-hoc* wajib sebelum migrasi skema/perubahan besar.
   - **Target RTO:** ≤ 15 menit (pemulihan database + verifikasi integritas HMAC + verifikasi layanan HTTPS).
   - **Pengujian Berkala:** Pemulihan diuji pada database uji terpisah (`mtm_restore_test`) untuk memastikan file dump valid dan seluruh `Product.integrityTag` tetap utuh tanpa mengganggu layanan aktif.
