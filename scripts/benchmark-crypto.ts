import {
  constants,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";

const ITERATIONS = 300;
const samplePayload = Buffer.from(
  JSON.stringify({
    version: "1.0",
    issuer: "MTM Solusindo",
    productId: 1,
    kode: "MTM-001",
    name: "MTM People Counter Pro",
    category: "People Counting",
    description: "Sensor penghitung pengunjung akurat untuk ritel dan gedung bisnis.",
    features: ["Penghitungan real-time", "Integrasi API", "Laporan harian"],
    active: true,
    issuedAt: "2026-12-21T08:00:00.000Z",
  }),
  "utf8",
);

function benchmarkEd25519() {
  const tGen = performance.now();
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const genMs = performance.now() - tGen;
  const pubDer = publicKey.export({ type: "spki", format: "der" });

  let sig: Buffer = Buffer.alloc(0);
  const tSign = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    sig = sign(null, samplePayload, privateKey);
  }
  const signMs = (performance.now() - tSign) / ITERATIONS;

  const tVer = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    if (!verify(null, samplePayload, publicKey, sig)) throw new Error("Ed25519 verify failed");
  }
  const verifyMs = (performance.now() - tVer) / ITERATIONS;

  return {
    algoritma: "Ed25519 (RFC 8032)",
    keygenMs: genMs.toFixed(2),
    signMs: signMs.toFixed(3),
    verifyMs: verifyMs.toFixed(3),
    pubKeyBytes: pubDer.length,
    sigBytes: sig.length,
  };
}

function benchmarkEcdsaP256() {
  const tGen = performance.now();
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const genMs = performance.now() - tGen;
  const pubDer = publicKey.export({ type: "spki", format: "der" });

  let sig: Buffer = Buffer.alloc(0);
  const tSign = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    sig = sign("sha256", samplePayload, privateKey);
  }
  const signMs = (performance.now() - tSign) / ITERATIONS;

  const tVer = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    if (!verify("sha256", samplePayload, publicKey, sig)) throw new Error("ECDSA verify failed");
  }
  const verifyMs = (performance.now() - tVer) / ITERATIONS;

  return {
    algoritma: "ECDSA P-256 + SHA-256",
    keygenMs: genMs.toFixed(2),
    signMs: signMs.toFixed(3),
    verifyMs: verifyMs.toFixed(3),
    pubKeyBytes: pubDer.length,
    sigBytes: sig.length,
  };
}

function benchmarkRsaPss2048() {
  const tGen = performance.now();
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const genMs = performance.now() - tGen;
  const pubDer = publicKey.export({ type: "spki", format: "der" });

  const opts = {
    key: privateKey,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
  };
  const verifyOpts = {
    key: publicKey,
    padding: constants.RSA_PKCS1_PSS_PADDING,
    saltLength: constants.RSA_PSS_SALTLEN_DIGEST,
  };

  let sig: Buffer = Buffer.alloc(0);
  const tSign = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    sig = sign("sha256", samplePayload, opts);
  }
  const signMs = (performance.now() - tSign) / ITERATIONS;

  const tVer = performance.now();
  for (let i = 0; i < ITERATIONS; i++) {
    if (!verify("sha256", samplePayload, verifyOpts, sig)) throw new Error("RSA-PSS verify failed");
  }
  const verifyMs = (performance.now() - tVer) / ITERATIONS;

  return {
    algoritma: "RSA-PSS 2048 + SHA-256",
    keygenMs: genMs.toFixed(2),
    signMs: signMs.toFixed(3),
    verifyMs: verifyMs.toFixed(3),
    pubKeyBytes: pubDer.length,
    sigBytes: sig.length,
  };
}

const rows = [benchmarkEd25519(), benchmarkEcdsaP256(), benchmarkRsaPss2048()];
console.log(`=== BENCHMARK TANDA TANGAN DIGITAL (${ITERATIONS} iterasi, Node ${process.version}) ===`);
console.table(rows);
