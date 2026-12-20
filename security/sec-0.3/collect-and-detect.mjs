#!/usr/bin/env node
/**
 * Pengumpul Log Terpusat & Mesin Aturan Deteksi Peringatan (sec-0.3 Bagian B)
 *
 * Mengambil log ber-timestamp UTC dari container `proxy`, `app`, dan `db`,
 * menormalisasi menjadi stream terpusat NDJSON, lalu mengevaluasi 3 aturan deteksi:
 *   - RULE-01: BRUTE_FORCE_LOGIN
 *   - RULE-02: UNAUTHORIZED_ACCESS_IDOR
 *   - RULE-03: WEB_INJECTION_PROBE
 *
 * Penggunaan:
 *   node security/sec-0.3/collect-and-detect.mjs [--mode=tuned|baseline] [--since=15m]
 */
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const modeArg = args.find((a) => a.startsWith("--mode="))?.split("=")[1] ?? "tuned";
const sinceArg = args.find((a) => a.startsWith("--since="))?.split("=")[1] ?? "15m";

const TUNED = modeArg !== "baseline";

function ambilLogService(service) {
  const res = spawnSync(
    "docker",
    ["compose", "-f", "compose.yaml", "logs", "--no-color", "--timestamps", `--since=${sinceArg}`, service],
    { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 },
  );
  if (res.status !== 0) {
    throw new Error(`Gagal mengambil log ${service}: ${res.stderr}`);
  }
  return `${res.stdout}\n${res.stderr}`.split(/\r?\n/).filter(Boolean);
}

function parseCentralizedEvents() {
  const events = [];

  for (const service of ["proxy", "app", "db"]) {
    const lines = ambilLogService(service);
    for (const line of lines) {
      // Format docker compose logs --timestamps: "<container>  | <iso-ts> <payload>"
      const match = line.match(/^[^|]+\|\s+(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)\s+(.*)$/);
      if (!match) continue;
      const [, dockerTs, raw] = match;
      const trimmed = raw.trim();

      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const parsed = JSON.parse(trimmed);
          events.push({
            waktu: parsed.waktu || dockerTs,
            sumber: parsed.sumber || service,
            ...parsed,
          });
          continue;
        } catch {
          // fallback ke raw log
        }
      }

      events.push({
        waktu: dockerTs,
        sumber: service,
        pesan: trimmed,
      });
    }
  }

  events.sort((a, b) => Date.parse(a.waktu) - Date.parse(b.waktu));
  return events;
}

const INJECTION_REGEX =
  /(%27|'|%22|union(\+|%20|\s)+select|or(\+|%20|\s)+1=1|--|(%2e|\.)(%2e|\.)(%2f|\/)|<script|onerror=)/i;

const STATIC_ASSET_REGEX = /\.(ico|png|jpg|jpeg|svg|css|js|woff2?)$/i;

function evaluateRules(events) {
  const alerts = [];

  // --- RULE-01: BRUTE_FORCE_LOGIN ---
  // Baseline (belum disetel): >= 1 login_gagal memicu alert (rawan FP salah ketik pengguna normal)
  // Tuned (disetel): >= 5 login_gagal per akun ATAU >= 3 HTTP 429 pada /api/auth/sign-in di proxy
  const loginFailByEmail = new Map();
  const proxy429ByIp = new Map();

  for (const ev of events) {
    if (ev.jenis === "login_gagal") {
      const key = ev.email || "unknown";
      const list = loginFailByEmail.get(key) ?? [];
      list.push(ev);
      loginFailByEmail.set(key, list);
    }
    if (
      ev.sumber === "nginx-proxy" &&
      ev.status === 429 &&
      typeof ev.uri === "string" &&
      ev.uri.includes("/api/auth/sign-in")
    ) {
      const ip = ev.ip || "unknown";
      const list = proxy429ByIp.get(ip) ?? [];
      list.push(ev);
      proxy429ByIp.set(ip, list);
    }
  }

  for (const [email, list] of loginFailByEmail.entries()) {
    if (!TUNED && list.length >= 1) {
      alerts.push({
        ruleId: "RULE-01-FP",
        nama: "LOGIN_FAIL_BASELINE",
        severity: "LOW",
        target: email,
        jumlah: list.length,
        waktuAwal: list[0].waktu,
        waktuAkhir: list[list.length - 1].waktu,
        catatan: `Ambang baseline terlalu sensitif (>=1 login_gagal) memicu peringatan untuk ${email} (${list.length}x).`,
      });
    } else if (TUNED && list.length >= 5) {
      alerts.push({
        ruleId: "RULE-01",
        nama: "BRUTE_FORCE_LOGIN",
        severity: "HIGH",
        target: email,
        jumlah: list.length,
        waktuAwal: list[0].waktu,
        waktuAkhir: list[list.length - 1].waktu,
        catatan: `Melewati ambang tuned (>=5 login_gagal pada ${email}).`,
      });
    }
  }

  for (const [ip, list] of proxy429ByIp.entries()) {
    if (list.length >= 3) {
      alerts.push({
        ruleId: "RULE-01",
        nama: "BRUTE_FORCE_LOGIN",
        severity: "HIGH",
        target: `ip=${ip}`,
        jumlah: list.length,
        waktuAwal: list[0].waktu,
        waktuAkhir: list[list.length - 1].waktu,
        catatan: `Terdeteksi lonjakan brute-force login ditolak rate-limit (HTTP 429 pada POST /api/auth/sign-in/email sebanyak ${list.length}x).`,
      });
    }
  }

  // --- RULE-02: UNAUTHORIZED_ACCESS_IDOR ---
  // Mendeteksi percobaan akses ditolak (IDOR PATCH/DELETE atau non-admin GET /api/v1/pengguna)
  const deniedByUser = new Map();
  for (const ev of events) {
    if (ev.jenis === "akses_ditolak") {
      const key = ev.userId || "anonim";
      const list = deniedByUser.get(key) ?? [];
      list.push(ev);
      deniedByUser.set(key, list);
    }
  }

  const deniedThreshold = TUNED ? 2 : 1;
  for (const [userId, list] of deniedByUser.entries()) {
    if (list.length >= deniedThreshold) {
      const rutes = [...new Set(list.map((e) => e.rute))];
      alerts.push({
        ruleId: "RULE-02",
        nama: "UNAUTHORIZED_ACCESS_IDOR",
        severity: "HIGH",
        target: `userId=${userId}`,
        jumlah: list.length,
        waktuAwal: list[0].waktu,
        waktuAkhir: list[list.length - 1].waktu,
        catatan: `Percobaan akses ditolak pada rute: ${rutes.join(", ")}.`,
      });
    }
  }

  // --- RULE-03: WEB_INJECTION_PROBE ---
  // Baseline (belum disetel): >= 2 HTTP 404/400 dalam window (rawan FP browsing normal)
  // Tuned (disetel): tanda tangan payload SQLi/XSS/Path Traversal ATAU >= 10 HTTP 400/404 non-aset-statis
  const injectionHits = [];
  const clientErrorHits = [];

  for (const ev of events) {
    if (ev.sumber !== "nginx-proxy" || typeof ev.uri !== "string") continue;
    if (INJECTION_REGEX.test(ev.uri)) {
      injectionHits.push(ev);
    }
    if ((ev.status === 400 || ev.status === 404) && !STATIC_ASSET_REGEX.test(ev.uri)) {
      clientErrorHits.push(ev);
    }
  }

  if (injectionHits.length >= 1) {
    alerts.push({
      ruleId: "RULE-03",
      nama: "WEB_INJECTION_PROBE",
      severity: "HIGH",
      target: injectionHits[0].ip || "unknown",
      jumlah: injectionHits.length,
      waktuAwal: injectionHits[0].waktu,
      waktuAkhir: injectionHits[injectionHits.length - 1].waktu,
      catatan: `Terdeteksi pola payload SQLi/Traversal/XSS pada URI: ${injectionHits
        .slice(0, 3)
        .map((e) => e.uri)
        .join(" | ")}`,
    });
  } else if (!TUNED && clientErrorHits.length >= 2) {
    alerts.push({
      ruleId: "RULE-03B",
      nama: "CLIENT_ERROR_BURST_BASELINE",
      severity: "MEDIUM",
      target: clientErrorHits[0].ip || "unknown",
      jumlah: clientErrorHits.length,
      waktuAwal: clientErrorHits[0].waktu,
      waktuAkhir: clientErrorHits[clientErrorHits.length - 1].waktu,
      catatan: `Ambang baseline (>=2 HTTP 400/404) terpicu oleh URI: ${clientErrorHits
        .slice(0, 3)
        .map((e) => `${e.status} ${e.uri}`)
        .join(" | ")}`,
    });
  }

  // Pada mode baseline, cek juga apakah clientErrorHits tanpa pola injeksi memicu alert tambahan
  if (!TUNED) {
    const benign404 = clientErrorHits.filter((ev) => !INJECTION_REGEX.test(ev.uri));
    if (benign404.length >= 2) {
      alerts.push({
        ruleId: "RULE-03-FP",
        nama: "BENIGN_404_BURST_BASELINE",
        severity: "LOW",
        target: benign404[0].ip || "unknown",
        jumlah: benign404.length,
        waktuAwal: benign404[0].waktu,
        waktuAkhir: benign404[benign404.length - 1].waktu,
        catatan: `Ambang baseline (>=2 HTTP 404) terpicu oleh navigasi normal: ${benign404
          .slice(0, 3)
          .map((e) => e.uri)
          .join(", ")}`,
      });
    }
  }

  return alerts;
}

const events = parseCentralizedEvents();
const alerts = evaluateRules(events);

const countBySource = events.reduce((acc, ev) => {
  acc[ev.sumber] = (acc[ev.sumber] ?? 0) + 1;
  return acc;
}, {});

console.log(`=== RINGKASAN LOG TERPUSAT & DETEKSI PERINGATAN (mode=${modeArg}, since=${sinceArg}) ===`);
console.log(`Waktu Evaluasi (UTC) : ${new Date().toISOString()}`);
console.log(`Total Event Log      : ${events.length} (${JSON.stringify(countBySource)})`);
console.log(`Total Peringatan     : ${alerts.length}`);
console.log("");

if (alerts.length === 0) {
  console.log("Tidak ada peringatan terpicu pada rentang waktu ini.");
} else {
  for (const a of alerts) {
    console.log(
      `[${a.severity}] ${a.ruleId} ${a.nama} | target=${a.target} | count=${a.jumlah} | ${a.waktuAwal} .. ${a.waktuAkhir}`,
    );
    console.log(`  Detail: ${a.catatan}`);
  }
}
