# Analisis Hasil Uji terhadap Risiko Prioritas (`sec-0.1` / `sec-0.2` → `sec-0.3`)

Dokumen ini membandingkan kondisi keamanan **sebelum** (`sec-0.1` dan `sec-0.2`) dengan hasil pengujian aktual **sesudah** implementasi kontrol **Tugas 3 (`sec-0.3`)** terhadap risiko prioritas MTM Solusindo, termasuk risiko yang turun, risiko residual yang tersisa, dan alasannya.

Skala penilaian konsisten dengan [`risk-register.md`](../../risk-register.md): Likelihood ($L$: 1–5) × Impact ($I$: 1–5) = Skor (1–4 Rendah, 5–9 Sedang, 10–14 Tinggi, 15–25 Kritis).

---

## 1. Perbandingan Risiko Sebelum vs Sesudah (`sec-0.3`)

| ID | Risiko Prioritas | Sebelum (`sec-0.1`/`sec-0.2`) | Kontrol Baru di `sec-0.3` & Bukti Uji Aktual | Sesudah (`sec-0.3`) | Status Perubahan |
|---|---|---|---|---|---|
| **R-01** | Data katalog diubah/dihapus tanpa izin (A-01, A-02, DB) | **Tinggi** ($L=3, I=4$, Skor **12**): awalnya statis tanpa auth multi-role; di `sec-0.2` hanya sesi demo tunggal dan belum ada deteksi IDOR/backup teruji. | Better Auth + RBAC (`PENGGUNA`/`ADMIN`) + anti-IDOR `cakupanItem()` pada REST API & Server Actions; DB terisolasi di network `backend` (`Internal=true`, `Ports={}`, `proxy -> db` `BLOCKED_BY_SEGMENTATION`); HMAC-SHA-256 `6/6` produk; backup-restore teruji **0,28 detik** (`backup-restore-evidence.txt`); alert `RULE-02` mendeteksi 3 percobaan IDOR/RBAC. | **Rendah** ($L=1, I=3$, Skor **3**) | **Turun signifikan (12 → 3)** |
| **R-02** | Validasi input dilewati / serangan injeksi (SQLi & XSS) | **Tinggi** ($L=4, I=3$, Skor **12**): validasi awal client-side; belum ada deteksi percobaan eksploitasi injeksi pada log proxy. | Validasi Zod `.strict()` server-side + RFC 9457; query terparameter Prisma (`cariItem` mengembalikan `[]` pada payload SQLi); auto-escaping React + header `CSP`/`nosniff`/`HSTS` pada HTTPS (`network-tls-evidence.txt`); alert `RULE-03 WEB_INJECTION_PROBE` mendeteksi payload SQLi di log Nginx (`detection-alerts-evidence.txt`). | **Rendah** ($L=1, I=3$, Skor **3**) | **Turun signifikan (12 → 3)** |
| **R-03** | Kebocoran secret / kredensial / intersepsi trafik | **Tinggi** ($L=2, I=5$, Skor **10**): trafik lokal HTTP plaintext tanpa TLS; belum ada audit `gitleaks` riwayat penuh Git. | Reverse proxy Nginx memaksa **HTTPS TLS 1.2 & TLS 1.3** (`TLS 1.0/1.1` ditolak `no protocols available`, `HTTP 80 -> 301 HTTPS`, `HSTS` aktif); `gitleaks` pada seluruh 23 commit Git **0 leaks** (`gitleaks-evidence.txt`); `mtm_runtime` *least privilege* tanpa superuser; log email tersamar (`c***@contoh.test`). | **Rendah** ($L=1, I=4$, Skor **4**) | **Turun signifikan (10 → 4)** |
| **R-04** | Pengambilalihan akun / brute-force / kompromi layanan | **Sedang** ($L=2, I=4$, Skor **8**): belum ada deteksi terpusat untuk brute-force maupun playbook pencabutan sesi massal. | Rate limit Better Auth (5/60 dtk -> HTTP `429`), container non-root (`proxy` UID 101, `app` UID 10001, `db` `postgres`, `CapDrop=[ALL]`, `ReadOnly=true`), alert `RULE-01 BRUTE_FORCE_LOGIN` mendeteksi 9× HTTP `429`, dan simulasi pencabutan sesi massal (`DELETE 5`) + isolasi proxy dalam **0,84 detik** (`incident-simulation-evidence.txt`). | **Rendah** ($L=1, I=4$, Skor **4**) | **Turun (8 → 4)** |
| **R-05** | Gangguan ketersediaan / layanan internal terekspos / kehilangan data | **Sedang** ($L=2, I=3$, Skor **6**): belum ada uji pemulihan backup terukur dan belum ada prosedur *incident response* ber-RTO/RPO. | Segmentasi 2 network (`edge` & `backend internal:true`), `nmap` membuktikan port `3000`/`5432` tidak diekspos oleh stack Docker, host firewall aktif (`ON` semua profil) + skrip `ufw-setup.sh`, backup terkompresi SHA-256 + restore **0,28–0,31 detik**, dan RTO simulasi insiden **4,17 detik** (jauh di bawah target ≤ 900 detik). | **Rendah** ($L=1, I=2$, Skor **2**) | **Turun (6 → 2)** |
| **R-06** *(baru v0.3)* | Keterlambatan deteksi insiden atau *alert fatigue* akibat *false positive* | **Tinggi** ($L=3, I=4$, Skor **12**): pada baseline sebelum *tuning*, log belum terkorelasi dan ambang sensitif memicu 2 FP (`RULE-01-FP` & `RULE-03-FP`). | Log terpusat UTC tersinkron (`proxy`, `app`, `db`) + 3 aturan deteksi teruji; *tuning* aturan menekan FP dari **2 → 0** sambil mempertahankan deteksi **3/3 TP** (`detection-alerts-evidence.txt`). | **Rendah** ($L=1, I=3$, Skor **3**) | **Turun signifikan (12 → 3)** |

---

## 2. Risiko Residual yang Tersisa & Alasannya

Meskipun seluruh risiko prioritas turun ke kategori **Rendah**, beberapa risiko residual tetap ada secara objektif dan didokumentasikan untuk tindak lanjut pada tahap produksi (`Final Project v1.0`):

1. **Sertifikat TLS masih *self-signed* lokal (`CN=localhost`):**
   - *Alasan:* Pengujian berjalan pada lingkungan lokal tanpa domain publik; validasi CA publik (Let's Encrypt / ACME) baru dapat diterapkan saat deployment pada domain resmi.
   - *Dampak residual:* Klien browser memerlukan pengecualian sertifikat lokal, namun enkripsi *in-transit* dan penolakan TLS 1.0/1.1 tetap terverifikasi penuh.
2. **Rate limiting Better Auth masih *in-memory* & bergantung pada IP gateway pada skenario single-host:**
   - *Alasan:* Pada topologi Docker lokal, seluruh permintaan dari host masuk ke `proxy` dari IP gateway bridge (`172.20.0.1`), sehingga lonjakan brute-force dari satu klien lokal juga dapat memengaruhi permintaan login lain pada menit yang sama.
   - *Tindak lanjut:* Gunakan penyimpanan rate-limit terpusat (Redis/DB) dan pastikan trusted proxy forwarding IP klien asli pada produksi.
3. **Backup lokal belum direplikasi *offsite* & belum dienkripsi lapisan file tambahan:**
   - *Alasan:* Lingkungan uji masih satu host lokal; berkas backup tersimpan di `security/sec-0.3/backups/` (diabaikan `.gitignore`) dengan integritas SHA-256.
   - *Tindak lanjut:* Tambahkan enkripsi `age`/GPG dan replikasi ke object storage terpisah (strategi 3-2-1) pada deployment produksi.
4. **CSP masih memakai `'unsafe-inline'` & agregasi log masih ditarik per skrip (belum *streaming* SIEM 24/7):**
   - *Alasan:* Migrasi CSP berbasis *nonce* per request dan pengiriman log kontinu ke SIEM/Loki dengan notifikasi otomatis dijadwalkan untuk tahap produksi `v1.0`.
5. **Pengujian host dijalankan di Docker Desktop Windows (bukan Linux VM UFW langsung):**
   - *Alasan:* Verifikasi firewall host menggunakan Windows Defender Firewall (`ON` untuk Domain/Private/Public) + isolasi network Docker `internal: true`. Skrip [`ufw-setup.sh`](ufw-setup.sh) disediakan siap pakai apabila stack dideploy ke Ubuntu VM Linux.
   - *Catatan `nmap` host:* Port `3000/tcp` tertutup dan container `db:5432` memiliki `Ports={}` (tidak dipublikasikan). Apabila `nmap` diarahkan ke `host.docker.internal` pada laptop pengembang, port `5432` yang tampak berasal dari layanan PostgreSQL lokal Windows untuk keperluan pengembangan/Vitest, bukan dari container Docker.
