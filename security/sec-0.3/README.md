# Tugas 3 Keamanan Komputasi dan Siber — `sec-0.3`

Ringkasan lengkap implementasi, bukti pengujian aktual, dan dokumentasi **Bagian A (Kontrol Jaringan & Data — 50 poin)** serta **Bagian B (Deteksi & Respons Insiden — 50 poin)** untuk produk **MTM Solusindo (v0.3)**.

---

## 1. Pemetaan Rubrik & Daftar Berkas Utama

### Bagian A — Kontrol Jaringan dan Data (50 Poin)

| Kriteria Rubrik | Poin | Berkas Implementasi & Dokumentasi | Bukti Aktual |
|---|---|---|---|
| **Firewall, segmentasi, TLS, dan secrets** | 20 | [`compose.yaml`](../../compose.yaml), [`security/nginx/default.conf`](../nginx/default.conf), [`ufw-setup.sh`](ufw-setup.sh), [`.gitleaksignore`](../../.gitleaksignore) | [`network-tls-evidence.txt`](network-tls-evidence.txt), [`gitleaks-evidence.txt`](gitleaks-evidence.txt) |
| **Perlindungan data, backup, dan pemulihan** | 10 | [`data-classification.md`](data-classification.md), [`backup-and-restore-test.mjs`](backup-and-restore-test.mjs), [`security/postgres-init.sh`](../postgres-init.sh) | [`backup-restore-evidence.txt`](backup-restore-evidence.txt) |
| **Analisis hasil uji terhadap risiko prioritas** | 20 | [`risk-comparison.md`](risk-comparison.md), [`risk-register.md`](../../risk-register.md) | Perbandingan skor & kontrol `sec-0.1`/`sec-0.2` → `sec-0.3` |

### Bagian B — Deteksi dan Respons Insiden (50 Poin)

| Kriteria Rubrik | Poin | Berkas Implementasi & Dokumentasi | Bukti Aktual |
|---|---|---|---|
| **Security logging terpusat & aturan deteksi (≥3 skenario)** | 15 | [`collect-and-detect.mjs`](collect-and-detect.mjs), [`trigger-scenarios.mjs`](trigger-scenarios.mjs), [`lib/log-keamanan.ts`](../../lib/log-keamanan.ts), [`app/api/v1/pengguna/route.ts`](../../app/api/v1/pengguna/route.ts) | [`detection-alerts-evidence.txt`](detection-alerts-evidence.txt) |
| **Analisis peringatan (TP vs FP) & tuning aturan** | 10 | [`alert-analysis-and-tuning.md`](alert-analysis-and-tuning.md), [`collect-and-detect.mjs`](collect-and-detect.mjs) | [`detection-alerts-evidence.txt`](detection-alerts-evidence.txt) (Baseline: 5 alert -> Tuned: 3 TP, 0 FP) |
| **Playbook Incident Response** | 10 | [`incident-response-playbook.md`](incident-response-playbook.md) | Peran, 3 *decision point*, containment, recovery, target RTO/RPO |
| **Simulasi insiden & evaluasi pascainsiden** | 15 | [`incident-simulation-report.md`](incident-simulation-report.md), [`run-incident-simulation.mjs`](run-incident-simulation.mjs) | [`incident-simulation-evidence.txt`](incident-simulation-evidence.txt) (RTO aktual 4,17 dtk ≤ 900 dtk) |

---

## 2. Panduan Cepat Demonstrasi (Memicu Ulang 3 Skenario Deteksi)

Pastikan stack hardened berjalan (`docker compose -f compose.yaml ps` seluruh service `healthy`):

```bash
# 1. Verifikasi port internal tertutup & TLS 1.2/1.3 aktif
docker compose -f compose.yaml ps
docker compose -f compose.yaml exec -T proxy sh -c 'nc -z -w 2 db 5432 && echo REACHABLE || echo BLOCKED_BY_SEGMENTATION'
docker run --rm --network project-mtm-solusindo_edge instrumentisto/nmap -Pn -p 80,443,3000,5432,8080,8443 proxy

# 2. Verifikasi Gitleaks riwayat penuh Git (0 leaks)
docker run --rm -v "$PWD:/repo:ro" zricethezav/gitleaks:latest detect --source=/repo --log-opts="--all" --redact

# 3. Uji backup & pemulihan DB terukur
node security/sec-0.3/backup-and-restore-test.mjs

# 4. Picu ulang 3 skenario serangan + skenario FP lalu bandingkan baseline vs tuned
NODE_TLS_REJECT_UNAUTHORIZED=0 node security/sec-0.3/trigger-scenarios.mjs --with-fp
node security/sec-0.3/collect-and-detect.mjs --mode=baseline --since=5m
node security/sec-0.3/collect-and-detect.mjs --mode=tuned --since=5m

# 5. Jalankan simulasi insiden end-to-end (Deteksi -> Containment -> Recovery -> RTO)
NODE_TLS_REJECT_UNAUTHORIZED=0 node security/sec-0.3/run-incident-simulation.mjs
```
