# Analisis Peringatan (True Positive vs False Positive) & Tuning Aturan (`sec-0.3`)

Dokumen ini memaparkan hasil pengujian log terpusat (`proxy`, `app`, `db`) dengan timestamp UTC tersinkron, pemilahan peringatan menjadi **True Positive (TP)** dan **False Positive (FP)** berdasarkan bukti log aktual pada [`detection-alerts-evidence.txt`](detection-alerts-evidence.txt), serta penyetelan (*tuning*) aturan pada [`collect-and-detect.mjs`](collect-and-detect.mjs).

---

## 1. Sumber Log Terpusat & Sinkronisasi Waktu

Seluruh container dijalankan dengan `TZ=UTC` dan timestamp ISO-8601 seragam (`network-tls-evidence.txt` menunjukkan selisih waktu antar-container < 1 detik):

1. **`nginx-proxy` (stdout JSON):** mencatat `waktu`, `sumber`, `ip`, `metode`, `uri`, `status`, `bytes`, `tls`, `cipher`, `ua`.
2. **`app` (`lib/log-keamanan.ts` JSON):** mencatat kejadian keamanan aplikasi `login_gagal` (dengan email tersamar `c***@contoh.test`) dan `akses_ditolak` (`userId`, `itemId`, `rute`) tanpa kata sandi, token, atau cookie.
3. **`db` (PostgreSQL stderr):** mencatat event koneksi dan kesalahan basis data.

Total event yang dikumpulkan pada jendela pengujian 5 menit (`2026-12-20T13:47:54Z`): **589 event** (`nginx-proxy`: 50, `proxy`: 20, `app`: 481, `db`: 38).

---

## 2. Pemilahan Peringatan Baseline (Sebelum Tuning)

Pada mode `--mode=baseline`, mesin deteksi memicu **5 peringatan**:

| No. | Rule ID & Nama | Target & Jumlah | Bukti Log Aktual | Klasifikasi | Alasan |
|---|---|---|---|---|---|
| 1 | `RULE-01 BRUTE_FORCE_LOGIN` | `ip=172.20.0.1` (`9×` HTTP `429`) | `nginx-proxy`: 9 entri beruntun `POST /api/auth/sign-in/email` status `429` pada `13:46:23–13:46:24Z`. | **True Positive (TP)** | Pola tebakan kata sandi berulang dalam 1 detik yang diblokir rate limiter Better Auth. |
| 2 | `RULE-02 UNAUTHORIZED_ACCESS_IDOR` | `userId=jIe5AQ...` (`3×` `akses_ditolak`) | `app`: `akses_ditolak` pada `PATCH /api/v1/products/[id]` (`itemId:7`), `DELETE /api/v1/products/[id]` (`itemId:7`), dan `GET /api/v1/pengguna` (`403`) dalam 20 ms (`13:46:24.295Z–13:46:24.315Z`). | **True Positive (TP)** | Eksploitasi IDOR terhadap objek milik pengguna lain + percobaan akses endpoint khusus `ADMIN` oleh `PENGGUNA`. |
| 3 | `RULE-03 WEB_INJECTION_PROBE` | `ip=172.20.0.1` (`2×` payload) | `nginx-proxy`: `GET /api/v1/products?q=%27%20OR%201=1--` dan `GET /api/v1/products?q=%27%20UNION%20SELECT%201--` pada `13:46:24Z`. | **True Positive (TP)** | Payload SQL injection eksplisit pada parameter pencarian (berhasil ditahan Prisma terparameter, `bytes:12` = `[]`). |
| 4 | `RULE-01-FP LOGIN_FAIL_BASELINE` | `c***@contoh.test` (`1×` `login_gagal`) | `app`: 1 entri `login_gagal` untuk `c***@contoh.test` pada `13:46:23.940Z`. | **False Positive (FP)** | Pengguna sah salah ketik kata sandi sekali — tidak mengindikasikan brute-force. Ambang baseline `>=1` terlalu sensitif. |
| 5 | `RULE-03-FP BENIGN_404_BURST_BASELINE` | `ip=172.20.0.1` (`3×` HTTP `404`/`400`) | `nginx-proxy`: status `404`/`400` tanpa tanda tangan injeksi pada URL produk yang tidak ditemukan. | **False Positive (FP)** | Ambang baseline `>=2` status `404` terlalu rendah sehingga mudah terpicu oleh navigasi pengguna normal atau tautan usang, sekaligus duplikatif dengan `RULE-02`. |

---

## 3. Penyetelan (*Tuning*) Aturan & Hasil Sesudah Tuning

Perubahan yang diterapkan pada mode `--mode=tuned` di [`collect-and-detect.mjs`](collect-and-detect.mjs):

1. **Tuning `RULE-01` (Brute-Force Login):**
   - *Sebelum:* Memicu alert pada `>= 1` `login_gagal` per akun.
   - *Sesudah:* Naikkan ambang menjadi **`>= 5` `login_gagal` per akun** ATAU korelasi **`>= 3` HTTP `429`** pada `POST /api/auth/sign-in/email` di log reverse proxy.
   - *Dampak:* Kesalahan ketik 1–2× oleh pengguna sah (`c***@contoh.test`) tidak lagi memicu alert, sedangkan serangan brute-force yang memicu rate-limiter (`9× 429`) tetap terdeteksi 100%.
2. **Tuning `RULE-02` (Unauthorized Access / IDOR):**
   - *Sebelum:* Ambang `>= 1` `akses_ditolak`.
   - *Sesudah:* Ambang **`>= 2` `akses_ditolak`** dalam jendela analisis untuk menyaring klik tunggal tak sengaja, sambil menangkap pola pengintaian IDOR/eskalasi hak akses (`3×` pada skenario 2).
3. **Tuning `RULE-03` (Web Injection / Probe):**
   - *Sebelum:* Memicu alert generik pada `>= 2` respons `400`/`404`.
   - *Sesudah:* Fokuskan deteksi pada **signature payload injeksi/traversal/XSS** (`OR 1=1`, `UNION SELECT`, `../`, `<script`, `onerror=`) dan kecualikan aset statis (`STATIC_ASSET_REGEX`), sehingga `404` navigasi wajar tidak memicu kebisingan (*noise*).

### Ringkasan Perbandingan Sebelum vs Sesudah Tuning

| Metrik | Baseline (`--mode=baseline`) | Tuned (`--mode=tuned`) |
|---|---:|---:|
| Total Peringatan | 5 | 3 |
| True Positive (TP) Terdeteksi | 3 / 3 (100%) | **3 / 3 (100%)** |
| False Positive (FP) | 2 (40% noise) | **0 (0% noise)** |
| Presisi Deteksi (`TP / (TP + FP)`) | 60% | **100%** |
