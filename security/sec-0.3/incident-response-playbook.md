# Playbook Incident Response — MTM Solusindo (`sec-0.3`)

Playbook ini menjadi panduan operasional penanganan insiden keamanan pada aplikasi **MTM Solusindo (v0.3)** mulai dari deteksi, triase, penahanan, eradikasi, pemulihan, hingga evaluasi pascainsiden.

---

## 1. Peran dan Tanggung Jawab

| Peran | Penanggung Jawab (Lingkup Proyek Individu / Tim Operasi) | Tanggung Jawab Utama |
|---|---|---|
| **Incident Commander (IC)** | Pemilik produk / pengelola utama (`ADMIN`) | Mengambil keputusan pada setiap *decision point*, mendeklarasikan tingkat keparahan insiden, menyetujui isolasi/pemulihan, dan memimpin *post-incident review*. |
| **Security Analyst / Responder** | Pengelola keamanan & pemantauan | Memantau log terpusat (`collect-and-detect.mjs`), memilah *True Positive* vs *False Positive*, mengeksekusi penahanan (*containment*), dan mendokumentasikan bukti kronologis. |
| **Platform & DB Operator** | Pengelola Docker Compose & PostgreSQL | Menjalankan isolasi container/firewall, rotasi secret (`.env`), pencabutan sesi, backup/restore database (`backup-and-restore-test.mjs`), dan verifikasi *healthcheck*. |
| **Communication Lead** | Pengelola proyek / kontak pengguna | Mencatat status insiden, memberi informasi ke pemangku kepentingan / dosen penguji (atau pengguna bila berdampak ketersediaan/data), tanpa membocorkan detail sensitif. |

---

## 2. Target Pemulihan (RTO & RPO)

| Metrik | Target | Dasar Penetapan |
|---|---|---|
| **RTO (*Recovery Time Objective*)** | **≤ 15 menit** (900 detik) | Ukuran katalog & database MTM Solusindo relatif kecil; stack berbasis Docker Compose memungkinkan rebuild/restart container dan restore `pg_dump` dalam hitungan detik hingga beberapa menit. |
| **RPO (*Recovery Point Objective*)** | **≤ 24 jam** (harian) / **≤ 15 menit** pada jendela perubahan terjadwal | Backup harian otomatis + backup wajib sebelum perubahan/migrasi. Katalog tidak memproses transaksi finansial real-time, sehingga toleransi kehilangan data operasional maksimal satu siklus backup. |

---

## 3. Alur Penanganan & Decision Points

```text
[1. Deteksi] --> [2. Triase TP/FP] --(DP-1: True Positive?)--> TIDAK --> Catat FP & Tuning Aturan
                                              |
                                             YA
                                              v
                       [3. Klasifikasi Keparahan & Penahanan (Containment)]
                                              |
                     (DP-2: Ada Kompromi Sesi/Secret atau Kerusakan Data?)
                              /                                 \
                           TIDAK                                 YA
                            /                                     \
     Blokir IP/sumber & pantau ketat          Isolasi/cabut sesi + rotasi secret + Restore DB
                            \                                     /
                             v                                   v
                   [4. Eradikasi & Pemulihan (Recovery) + Cek Integritas HMAC]
                                              |
                     (DP-3: Layanan Sehat, Integritas Valid, & Serangan Berhenti?)
                                              |
                                             YA
                                              v
                   [5. Tutup Insiden & Evaluasi Pascainsiden (Post-Incident Review)]
```

### Rincian Decision Points

- **DP-1 (Triase — True Positive vs False Positive):**
  - Periksa bukti log terpusat dari `proxy`, `app`, dan `db` dengan timestamp UTC tersinkron.
  - Jika hanya 1–2 salah ketik kata sandi diikuti login sukses (`200`), atau akses `404` biasa pada URL tidak ada -> klasifikasikan **False Positive**, jangan blokir pengguna, evaluasi *tuning* aturan.
  - Jika terlihat brute-force (`>=5 login_gagal` atau `429`), upaya IDOR/RBAC berulang (`akses_ditolak`), atau pola payload injeksi/traversal -> klasifikasikan **True Positive** dan lanjut ke Penahanan.
- **DP-2 (Eskalasi Penahanan — Perlu Isolasi/Restore?):**
  - **Ringan (hanya probe/brute-force tertahan):** Rate limit Better Auth (`429`) & kontrol RBAC/IDOR sudah menolak serangan; tambah pemblokiran IP di reverse proxy/UFW dan pantau log.
  - **Tinggi (indikasi kebocoran sesi/kredensial, kompromi secret, atau modifikasi/penghapusan data tidak sah):**
    1. Hentikan akses sementara (`docker compose stop proxy` atau blokir IP penyerang di firewall/Nginx).
    2. Cabut seluruh sesi aktif di tabel `"session"` PostgreSQL (`DELETE FROM "session";`).
    3. Rotasi secret terdampak (`BETTER_AUTH_SECRET`, `APP_DB_PASSWORD`, dan/atau `PRODUCT_INTEGRITY_KEY`).
    4. Ambil *snapshot* log forensik sebelum melakukan *restore* database.
- **DP-3 (Validasi Sebelum Kembali Normal):**
  - Verifikasi `docker compose ps` seluruh service `healthy` (`proxy`, `app`, `db`).
  - Verifikasi HTTPS (TLS 1.2/1.3) mengembalikan `200 OK` pada `/katalog` dan `/api/v1/products`.
  - Verifikasi integritas **HMAC-SHA-256** (`Product.integrityTag`) seluruh produk lolos tanpa error *fail-closed*.
  - Pastikan tidak ada lagi alert aktif pada pemindaian log terbaru.

---

## 4. Langkah Operasional Ringkas (Runbook)

1. **Deteksi & Pengumpulan Bukti:**
   ```bash
   node security/sec-0.3/collect-and-detect.mjs --mode=tuned --since=15m
   ```
2. **Penahanan Cepat (Pencabutan Sesi & Isolasi):**
   ```bash
   # Cabut seluruh sesi aktif bila ada dugaan pembajakan sesi
   docker compose exec -T db psql -U mtm_owner -d mtm_solusindo -c 'DELETE FROM "session";'
   # Bila perlu isolasi total sementara selama pemulihan DB:
   docker compose stop proxy
   ```
3. **Pemulihan Data dari Backup Terverifikasi:**
   ```bash
   # Verifikasi checksum SHA-256 berkas backup, lalu pulihkan via mtm_owner
   # (atau jalankan uji pemulihan terukur):
   node security/sec-0.3/backup-and-restore-test.mjs
   ```
4. **Pengaktifan Kembali & Verifikasi Layanan:**
   ```bash
   docker compose up -d proxy
   docker compose ps
   ```
5. **Evaluasi Pascainsiden (maksimal 24 jam setelah insiden ditutup):**
   - Hitung durasi aktual deteksi, penahanan, dan pemulihan vs target **RTO (≤15 menit)** dan **RPO**.
   - Catat akar masalah (*root cause*), efektivitas aturan deteksi, dan daftar perbaikan konkret (kode, aturan deteksi, atau prosedur) yang ditindaklanjuti ke backlog.
