# Laporan Simulasi Insiden & Evaluasi Pascainsiden (`sec-0.3`)

Dokumen ini mendokumentasikan pelaksanaan **satu simulasi insiden keamanan end-to-end** secara nyata terhadap lingkungan uji lokal MTM Solusindo (mengikuti [`incident-response-playbook.md`](incident-response-playbook.md)), penilaian ketercapaian target **RTO/RPO**, serta evaluasi pascainsiden beserta perbaikan konkret.

Bukti keluaran mentah tersimpan di [`incident-simulation-evidence.txt`](incident-simulation-evidence.txt) dan skrip reproduksinya di [`run-incident-simulation.mjs`](run-incident-simulation.mjs).

---

## 1. Skenario Insiden yang Disimulasikan

- **Judul Insiden:** Indikasi Serangan Terpadu (Brute-Force Login, Percobaan IDOR/Eskalasi Hak Akses, & Probe SQLi) disertai Prosedur Isolasi dan Pemulihan Database Terverifikasi.
- **Lingkungan:** Stack Docker Compose hardened (`proxy` Nginx TLS 1.2/1.3, `app` Next.js 16 non-root, `db` PostgreSQL 17 pada network `backend internal:true`), data sintetis `@contoh.test`.
- **Peran Terlibat:** Incident Commander, Security Analyst, dan Platform/DB Operator (dijalankan secara terpadu oleh pengelola proyek).

---

## 2. Kronologi Simulasi End-to-End (UTC Tersinkron)

| Waktu (UTC) | Fase Playbook | Tindakan Aktual & Bukti | Keputusan (*Decision Point*) |
|---|---|---|---|
| `2026-12-20T13:46:23Z` – `13:46:24Z` | **Aktivitas Serangan** | Skenario uji memicu 7× brute-force login (total 9× HTTP `429`), 3× upaya IDOR/RBAC (`PATCH`/`DELETE` milik Ani & `GET /api/v1/pengguna`), serta 2× probe SQLi (`' OR 1=1--`, `' UNION SELECT 1--`). | — |
| `2026-12-20T13:47:55.823Z` | **Fase 1 — Deteksi & Triase** (`T0`) | Menjalankan `collect-and-detect.mjs --mode=tuned --since=5m`. Sistem memunculkan **3 peringatan HIGH** (`RULE-01`, `RULE-02`, `RULE-03`) dengan 0 FP. | **DP-1 = YA (True Positive):** Korelasi log `nginx-proxy` + `app` mengonfirmasi serangan nyata, bukan aktivitas normal. |
| `2026-12-20T13:47:57.413Z` | **Fase 2 — Penahanan (*Containment*)** | Menghentikan ingress eksternal (`docker compose -f compose.yaml stop proxy`) dan mencabut seluruh sesi Better Auth aktif di PostgreSQL (`DELETE FROM "session";` -> `DELETE 5`). Durasi fase: **0,84 detik**. | **DP-2 = ESKALASI TINGGI:** Karena terjadi kombinasi brute-force + IDOR, dilakukan isolasi sementara & pencabutan seluruh sesi untuk mencegah penggunaan sesi terkompromi. |
| `2026-12-20T13:47:59.996Z` | **Fase 3 — Pemulihan (*Recovery*) & Verifikasi** | Menjalankan pemulihan & verifikasi integritas backup (`backup-and-restore-test.mjs` — durasi restore **0,31 detik**, seluruh **6/6 produk** memiliki tag HMAC-SHA-256 valid), mengaktifkan kembali `proxy` (`docker compose -f compose.yaml up -d proxy`), lalu memverifikasi `GET https://localhost/api/v1/products` -> **HTTP 200 OK**, 6 produk aktif tampil normal. Durasi fase: **2,58 detik**. | **DP-3 = LULUS:** Seluruh layanan `healthy`, integritas HMAC 6/6 valid, tidak ada sesi lama tersisa; insiden ditutup. |

---

## 3. Penilaian Ketercapaian Target RTO & RPO

| Metrik | Target Playbook | Hasil Aktual Simulasi | Status | Analisis |
|---|---|---|---|---|
| **RTO** | **≤ 900 detik** (15 menit) | **4,17 detik** (Containment 0,84 dtk + Recovery & verifikasi 2,58 dtk + deteksi/overhead 0,75 dtk) | **TERCAPAI** | Otomasi skrip Compose + ukuran DB katalog yang ringkas membuat pemulihan jauh lebih cepat daripada batas 15 menit. |
| **RPO** | **≤ 24 jam** (backup harian / pra-perubahan) | **0 data hilang** (backup terkompresi SHA-256 `0b0ea8f0...` memuat 6/6 produk & 6/6 ulasan utuh) | **TERCAPAI** | Seluruh baris `Product`, `Review`, dan `Product.integrityTag` kembali 100% identik dengan sumber. |

---

## 4. Evaluasi Pascainsiden (*Post-Incident Review*) & Perbaikan Konkret

### Hal yang Sudah Berjalan Baik
1. **Korelasi multi-sumber bekerja efektif:** Meski rate-limiter Better Auth memblokir brute-force (`429`) sebelum hook aplikasi `login_gagal` tereksekusi, log JSON Nginx (`status: 429` pada `/api/auth/sign-in/email`) tetap tertangkap oleh `RULE-01` sehingga serangan tidak lolos tanpa peringatan.
2. **Defense-in-depth menahan dampak serangan:** Upaya IDOR (`404`), akses admin ilegal (`403`), dan SQLi (`[]`) semuanya gagal merusak atau membocorkan data sebelum tahap penahanan dijalankan.
3. **Pemulihan cepat & terukur:** Prosedur pencabutan sesi massal + verifikasi backup SHA-256 + pengecekan HMAC selesai dalam **4,17 detik**.

### Temuan & Perbaikan Konkret yang Dihasilkan
1. **Perbaikan 1 — Korelasi `429` Reverse Proxy di `RULE-01` (Sudah diterapkan):**
   - *Temuan saat uji awal:* Ketika Better Auth mengembalikan `429`, hook `after` `login_gagal` tidak lagi terpanggil sehingga aturan yang hanya menghitung `login_gagal` sempat melewatkan lonjakan brute-force.
   - *Tindakan konkret:* Aturan `RULE-01` di [`collect-and-detect.mjs`](collect-and-detect.mjs) diperbarui untuk mengorelasikan `HTTP 429` dari log Nginx proxy (`>= 3×`), sehingga brute-force tetap selalu memicu alert `HIGH`.
2. **Perbaikan 2 — Penyelarasan `BETTER_AUTH_URL` untuk Stack HTTPS & Role Idempoten `mtm_runtime` (Sudah diterapkan):**
   - *Temuan saat uji awal:* Konfigurasi `BETTER_AUTH_URL` pengembangan (`http://localhost:3000`) menyebabkan CSRF origin check menolak request HTTPS di Docker (`403`), dan inisialisasi volume DB lama sempat tidak memiliki role `mtm_runtime`.
   - *Tindakan konkret:* Memisahkan `COMPOSE_BETTER_AUTH_URL` default `https://localhost` di [`compose.yaml`](../../compose.yaml) dan menjadikan [`security/postgres-init.sh`](../postgres-init.sh) 100% idempoten (`WHERE NOT EXISTS ... \gexec` + `ALTER ROLE`).
3. **Perbaikan 3 — Pembatasan Rate-Limit per IP Klien Asli & Penyimpanan Terpusat (Rencana Final Project `v1.0`):**
   - *Temuan:* Pada topologi Docker lokal, seluruh permintaan dari host masuk dengan IP bridge `172.20.0.1`, sehingga serangan dari satu klien bisa memengaruhi kuota login klien lain.
   - *Tindakan konkret:* Pada deployment produksi, aktifkan `real_ip` di Nginx dari load balancer/firewall terpercaya dan pindahkan penyimpanan rate-limit ke Redis/DB.
4. **Perbaikan 4 — Enkripsi Backup & Replikasi Offsite + Notifikasi Alert Real-Time (Rencana Final Project `v1.0`):**
   - *Tindakan konkret:* Tambahkan enkripsi berkas backup (`age`/GPG) sebelum unggah offsite dan integrasikan output `collect-and-detect.mjs` ke cron/daemon + webhook notifikasi agar deteksi berjalan otomatis 24/7 tanpa pemicuan manual.
