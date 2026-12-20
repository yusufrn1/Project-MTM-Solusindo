# Risk Register — MTM Solusindo
Versi: sec-0.1 (draft). Risiko inheren = likelihood × impact, skala 1–5. 1–4 rendah, 5–9 sedang, 10–14 tinggi, 15–25 kritis.

| ID | Threat | Risiko/aset | Likelihood dan alasan | Impact dan alasan | L | I | Skor | Prioritas | Kontrol yang direncanakan | Pemetaan |
|---|---|---|---|---|---:|---:|---:|---|---|---|
| R-01 | T-07 | Data katalog diubah tanpa izin; A-01/A-02 | **3:** data produk ada di source; perubahan source yang tidak ditinjau dapat mengubah katalog dan belum ada verifikasi HMAC runtime. | **4:** konten palsu dapat menyesatkan calon pelanggan dan merusak kepercayaan; data saat ini masih contoh. | 3 | 4 | 12 | Tinggi | Proteksi branch/review, tes perubahan data; jika HMAC diintegrasikan, verifikasi di server dan simpan kunci aman. | T2 integritas/tes; T3 kontrol repo |
| R-02 | T-02 | Validasi form dilewati; A-03/A-04 | **4:** pengguna mengontrol browser, sehingga validasi client-side mudah dilewati. | **3:** saat ini dampak langsung terbatas karena tidak ada endpoint; jika backend ditambahkan, input buruk dapat mencemari proses bisnis. | 4 | 3 | 12 | Tinggi | Validasi server-side, batas panjang, encoding output, dan tes negatif bila backend ditambahkan. | T2 validasi aman |
| R-03 | T-09 | Secret HMAC bocor; A-06/A-07 | **2:** belum ada kunci produksi; risiko naik saat integrasi jika secret disimpan di source/log/browser. | **5:** pemegang kunci dapat membuat HMAC valid untuk payload yang diubah, sehingga pemeriksaan integritas tidak dipercaya. | 2 | 5 | 10 | Tinggi | Simpan secret hanya di environment server/secret manager, batasi akses, rotasi bila bocor, cek agar tidak masuk bundle/log. | T2 pengelolaan kunci |
| R-04 | T-06 | Akun repo diambil alih dan source/rilis diubah; A-01/A-10 | **2:** perubahan memerlukan hak tulis atau kompromi akun; repo publik sendiri hanya memberi akses baca. | **4:** perubahan berbahaya dapat merusak konten/build atau memasukkan kode berbahaya. | 2 | 4 | 8 | Sedang | MFA, jaga token, batasi collaborator, review diff, proteksi branch bila tersedia. | T3 pengamanan repo |
| R-05 | T-05 | Halaman tidak tersedia akibat request berlebihan pada deployment publik; A-05/A-08/A-10 | **2:** bergantung deployment dan kapasitas hosting; belum ada backend/API form. | **3:** pengguna tidak dapat melihat katalog/kontak; tidak ada transaksi atau data tersimpan yang hilang pada prototipe. | 2 | 3 | 6 | Sedang | Hosting dengan proteksi trafik/cache, monitoring, dan prosedur rollback/pemulihan. | T3 deployment/monitoring |

## Risiko lain yang dipantau
- **T-01:** identitas pengisi tidak terverifikasi; relevan jika form menjadi alur bisnis.
- **T-03:** tidak ada bukti pengajuan server karena form hanya simulasi.
- **T-04:** data input dapat terlihat di perangkat bersama.
- **T-08:** atribusi perubahan source memerlukan akun individual dan review.
- **T-10:** payload HMAC perlu canonicalization konsisten.
- **T-11:** pengguna dapat mengakses situs/domain tiruan.
- **T-12:** input sangat panjang; dampak sekarang terutama pada browser.

## Asumsi dan tindak lanjut
Skor adalah penilaian awal sebelum kontrol baru diterapkan, bukan statistik insiden. Penilaian perlu diperbarui jika aplikasi menambahkan backend, database, login/admin, penyimpanan data pelanggan, atau integrasi HMAC runtime. Kontrol di atas adalah rencana, bukan klaim sudah diterapkan.

## Addendum Kontrol `sec-0.2`

| Kontrol | Risiko Tugas 1 | Bukti/status |
|---|---|---|
| Guard sesi Server Actions untuk pengelolaan produk dan ulasan; tes positif/negatif seimbang | R-01, R-02, R-04 | Unit tests ada di `tests/access-control.test.ts`; jalankan `npm run security:test` |
| Hash kata sandi demo dengan scrypt salted dan perbandingan timing-safe | R-03 | Implementasi `lib/crypto/password.ts`; dites dengan data sintetis |
| Role DB runtime terpisah dari owner/migrator dan container tanpa port host | R-01, R-05 | Konfigurasi Compose dibuat; runtime image belum dijalankan |
| Non-root, root filesystem read-only, capability drop, no-new-privileges | R-04, R-05 | Konfigurasi dibuat; perlu verifikasi Docker `inspect` |
| SSH key-only dan audit Lynis pada VM | R-04, R-05 | Runbook tersedia; VM dan output audit belum tersedia |
| Scan before/after dan SBOM CycloneDX | R-04, R-05 | Perintah terdokumentasi; image, scan, dan SBOM belum dihasilkan |

Kontrol dan bukti dikelola pada direktori `security/`. Baris yang berstatus belum dijalankan tidak boleh dinyatakan lulus sampai bukti aktual ditambahkan.

## Addendum Kontrol `sec-0.3` (Keamanan Jaringan, Data, Deteksi & Respons Insiden)

| Kontrol `sec-0.3` | Risiko Terkait | Bukti Aktual | Status |
|---|---|---|---|
| Segmentasi 2 network (`edge` + `backend internal:true`), `app:3000` & `db:5432` tanpa port host, `proxy -> db` diblokir | R-01, R-05 | `security/sec-0.3/network-tls-evidence.txt` (`nmap`, `docker inspect`, `nc` diblokir) | Terverifikasi |
| Reverse proxy Nginx TLS 1.2 & TLS 1.3 only (tolak TLS 1.0/1.1), HTTP->HTTPS 301, HSTS | R-03, R-05 | `security/sec-0.3/network-tls-evidence.txt` (`openssl s_client`) | Terverifikasi |
| Pemindaian secrets riwayat penuh Git (`gitleaks --log-opts="--all"`) & `.gitleaksignore` untuk 4 FP Lynis HostID | R-03 | `security/sec-0.3/gitleaks-evidence.txt` (23 commit, 0 leaks) | Terverifikasi |
| Klasifikasi data + backup PostgreSQL terkompresi SHA-256 & uji pemulihan terukur (0,28 dtk, 6/6 HMAC valid) | R-01, R-03, R-05 | `security/sec-0.3/data-classification.md`, `security/sec-0.3/backup-restore-evidence.txt` | Terverifikasi |
| Log terpusat UTC tersinkron (`proxy`, `app`, `db`) + 3 skenario deteksi + tuning TP/FP (5 alert -> 3 TP, 0 FP) | R-01, R-02, R-04, R-06 | `security/sec-0.3/alert-analysis-and-tuning.md`, `security/sec-0.3/detection-alerts-evidence.txt` | Terverifikasi |
| Playbook IR (peran, decision point, containment, recovery, RTO/RPO) + simulasi insiden end-to-end (RTO aktual 4,17 dtk ≤ 900 dtk) | R-04, R-05, R-06 | `security/sec-0.3/incident-response-playbook.md`, `security/sec-0.3/incident-simulation-report.md`, `security/sec-0.3/incident-simulation-evidence.txt` | Terverifikasi |

Analisis lengkap perbandingan skor sebelum–sesudah dan risiko residual tersedia di [`security/sec-0.3/risk-comparison.md`](security/sec-0.3/risk-comparison.md).
