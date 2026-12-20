#!/usr/bin/env node
/**
 * Skrip Pemicu Ulang 3 Skenario Serangan & Skenario False Positive (sec-0.3 Bagian B)
 * Menargetkan HANYA instance lokal MTM Solusindo (https://localhost) dengan data sintetis @contoh.test.
 *
 * Penggunaan:
 *   NODE_TLS_REJECT_UNAUTHORIZED=0 node security/sec-0.3/trigger-scenarios.mjs [--with-fp]
 */
const BASE = process.env.TARGET_BASE_URL || "https://localhost";
const WITH_FP = process.argv.includes("--with-fp");

if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(BASE)) {
  console.error("DIBLOKIR: Skrip hanya boleh menargetkan lingkungan uji lokal (localhost/127.0.0.1).");
  process.exit(1);
}

const ORIGIN_HEADERS = {
  Origin: BASE,
  "Content-Type": "application/json",
};

async function signUpIfNeeded(name, email, password) {
  const res = await fetch(`${BASE}/api/auth/sign-up/email`, {
    method: "POST",
    headers: ORIGIN_HEADERS,
    body: JSON.stringify({ name, email, password }),
  });
  return res.status;
}

async function signIn(email, password, clientIp = "198.51.100.10") {
  const res = await fetch(`${BASE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: {
      ...ORIGIN_HEADERS,
      "X-Forwarded-For": clientIp,
    },
    body: JSON.stringify({ email, password }),
  });
  const setCookies = res.headers.getSetCookie?.() ?? [];
  const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
  return { status: res.status, cookie: cookieHeader };
}

async function main() {
  console.log(`=== PEMICU SKENARIO DETEKSI (Target: ${BASE}) ===`);
  console.log(`Waktu Mulai (UTC): ${new Date().toISOString()}`);

  // 0. Siapkan akun sintetis (domain RFC 2606 @contoh.test)
  const passSintetis = "SandiSintetis#2026";
  await signUpIfNeeded("Ani Lab", "ani-sec03@contoh.test", passSintetis);
  await signUpIfNeeded("Budi Lab", "budi-sec03@contoh.test", passSintetis);
  await signUpIfNeeded("Citra Normal", "citra-fp@contoh.test", passSintetis);

  const loginAni = await signIn("ani-sec03@contoh.test", passSintetis, "198.51.100.11");
  const loginBudi = await signIn("budi-sec03@contoh.test", passSintetis, "198.51.100.12");

  if (loginAni.status !== 200 || loginBudi.status !== 200) {
    throw new Error(`Gagal login akun uji sintetis: Ani=${loginAni.status}, Budi=${loginBudi.status}`);
  }

  // --- OPSIONAL: Aktivitas Normal untuk Uji False Positive (sebelum brute-force) ---
  if (WITH_FP) {
    // FP-1: Pengguna sah salah ketik kata sandi 2x lalu berhasil login
    const fp1 = await signIn("citra-fp@contoh.test", "TypoPertama1", "198.51.100.20");
    const fp2 = await signIn("citra-fp@contoh.test", "TypoKedua123", "198.51.100.20");
    const fp3 = await signIn("citra-fp@contoh.test", passSintetis, "198.51.100.20");
    // FP-2: Pengunjung normal membuka 2 URL produk yang sudah dihapus (404 biasa)
    const fp404a = await fetch(`${BASE}/katalog/999991`);
    const fp404b = await fetch(`${BASE}/katalog/999992`);
    console.log(
      `[Uji False Positive - Aktivitas Normal] Typo login=[${fp1.status}, ${fp2.status}, ${fp3.status}], 404 normal=[${fp404a.status}, ${fp404b.status}]`,
    );
  }

  // Buat 1 produk sintetis milik Ani untuk uji IDOR
  const namaProduk = `Sensor Uji Sec03 ${Date.now()}`;
  const resCreate = await fetch(`${BASE}/api/v1/products`, {
    method: "POST",
    headers: {
      ...ORIGIN_HEADERS,
      Cookie: loginAni.cookie,
    },
    body: JSON.stringify({
      name: namaProduk,
      category: "People Counting",
      description: "Produk sintetis milik Ani untuk skenario uji deteksi IDOR sec-0.3.",
      features: ["Sensor optik sintetis"],
      active: true,
    }),
  });
  const created = await resCreate.json();
  const aniProductId = created?.data?.id;
  console.log(`[Setup] Produk sintetis Ani dibuat: id=${aniProductId} (HTTP ${resCreate.status})`);

  // --- SKENARIO 1: Brute-force Login (True Positive -> RULE-01) ---
  const bruteStatuses = [];
  for (let i = 1; i <= 7; i++) {
    const r = await signIn("budi-sec03@contoh.test", `SalahTebak#${i}`, "198.51.100.99");
    bruteStatuses.push(r.status);
  }
  console.log(`[Skenario 1 - Brute-force Login] 7 percobaan salah -> HTTP [${bruteStatuses.join(", ")}]`);

  // --- SKENARIO 2: Akses Tidak Sah / IDOR & RBAC Escalation (True Positive -> RULE-02) ---
  const resIdorPatch = await fetch(`${BASE}/api/v1/products/${aniProductId}`, {
    method: "PATCH",
    headers: { ...ORIGIN_HEADERS, Cookie: loginBudi.cookie },
    body: JSON.stringify({ name: "Percobaan IDOR Budi" }),
  });
  const resIdorDelete = await fetch(`${BASE}/api/v1/products/${aniProductId}`, {
    method: "DELETE",
    headers: { Origin: BASE, Cookie: loginBudi.cookie },
  });
  const resAdminEnum = await fetch(`${BASE}/api/v1/pengguna`, {
    method: "GET",
    headers: { Origin: BASE, Cookie: loginBudi.cookie },
  });
  console.log(
    `[Skenario 2 - IDOR & RBAC] PATCH=${resIdorPatch.status}, DELETE=${resIdorDelete.status}, GET /pengguna=${resAdminEnum.status}`,
  );

  // --- SKENARIO 3: Web Injection & Path Traversal Probe (True Positive -> RULE-03) ---
  const rSqli1 = await fetch(`${BASE}/api/v1/products?q=%27%20OR%201=1--`);
  const rSqli2 = await fetch(`${BASE}/api/v1/products?q=%27%20UNION%20SELECT%201--`);
  const rTrav = await fetch(`${BASE}/katalog/..%2F..%2Fetc%2Fpasswd`);
  console.log(
    `[Skenario 3 - SQLi & Traversal Probe] SQLi1=${rSqli1.status}, SQLi2=${rSqli2.status}, Traversal=${rTrav.status}`,
  );

  // Bersihkan produk sintetis menggunakan sesi Ani (pemilik sah)
  if (aniProductId) {
    const resClean = await fetch(`${BASE}/api/v1/products/${aniProductId}`, {
      method: "DELETE",
      headers: { Origin: BASE, Cookie: loginAni.cookie },
    });
    console.log(`[Cleanup] Hapus produk sintetis Ani id=${aniProductId} -> HTTP ${resClean.status}`);
  }

  console.log(`Waktu Selesai (UTC): ${new Date().toISOString()}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
