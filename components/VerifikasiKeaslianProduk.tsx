"use client";

import { useState } from "react";
import type { SignedProductAttestation } from "@/lib/crypto/product-attestation";

type Props = {
  attestation: SignedProductAttestation;
};

type VerificationFeedback = {
  ok: boolean;
  reason: string;
  message: string;
};

export default function VerifikasiKeaslianProduk({ attestation }: Props) {
  const [status, setStatus] = useState<VerificationFeedback | null>(null);
  const [memuat, setMemuat] = useState(false);

  async function jalankanVerifikasi(tamper: boolean) {
    setMemuat(true);
    setStatus(null);

    const dokumen: SignedProductAttestation = tamper
      ? {
          ...attestation,
          payload: {
            ...attestation.payload,
            description: `${attestation.payload.description} [DIUBAH PIHAK KETIGA]`,
          },
        }
      : attestation;

    try {
      const res = await fetch(
        `/api/v1/products/${attestation.payload.productId}/attestation`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(dokumen),
        },
      );
      const body = await res.json();

      if (res.ok && body?.data?.valid) {
        setStatus({
          ok: true,
          reason: body.data.reason,
          message: body.data.message,
        });
      } else {
        setStatus({
          ok: false,
          reason: body?.reason ?? "VERIFICATION_FAILED",
          message:
            body?.detail ??
            "Verifikasi gagal tertutup: data atau tanda tangan tidak valid.",
        });
      }
    } catch {
      setStatus({
        ok: false,
        reason: "NETWORK_ERROR",
        message: "Gagal menghubungi layanan verifikasi tanda tangan.",
      });
    } finally {
      setMemuat(false);
    }
  }

  return (
    <section
      aria-labelledby="judul-attestation"
      className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="judul-attestation" className="text-base font-bold text-slate-900">
          Sertifikat Keaslian Spesifikasi (Tanda Tangan Digital Ed25519)
        </h2>
        <span className="rounded bg-blue-100 px-2.5 py-0.5 text-xs font-semibold text-blue-900">
          {attestation.algorithm} · {attestation.keyId}
        </span>
      </div>

      <p className="mt-2 text-xs leading-5 text-slate-600">
        Spesifikasi produk ini ditandatangani oleh server MTM Solusindo
        menggunakan kunci privat Ed25519 (RFC 8032). Pelanggan dan mitra dapat
        memverifikasi keasliannya secara independen hanya memakai kunci publik
        pada{" "}
        <a
          href="/api/v1/crypto/public-keys"
          target="_blank"
          rel="noreferrer"
          className="font-semibold text-blue-800 underline"
        >
          registri kunci publik
        </a>
        .
      </p>

      <dl className="mt-3 space-y-1.5 text-xs text-slate-700">
        <div>
          <dt className="inline font-semibold">Sidik Jari Kunci Publik: </dt>
          <dd className="inline break-all font-mono text-[11px]">
            {attestation.publicKeyFingerprint}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Tanda Tangan (Base64): </dt>
          <dd className="inline break-all font-mono text-[11px]">
            {attestation.signature}
          </dd>
        </div>
        <div>
          <dt className="inline font-semibold">Diterbitkan (UTC): </dt>
          <dd className="inline font-mono text-[11px]">
            {attestation.payload.issuedAt}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={memuat}
          onClick={() => jalankanVerifikasi(false)}
          className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
        >
          {memuat ? "Memverifikasi..." : "Verifikasi Tanda Tangan Asli"}
        </button>

        <button
          type="button"
          disabled={memuat}
          onClick={() => jalankanVerifikasi(true)}
          className="rounded-lg border border-amber-700 px-4 py-2 text-xs font-semibold text-amber-900 transition hover:bg-amber-50 disabled:opacity-60"
        >
          Uji Simulasi Tampering (Harus Ditolak)
        </button>
      </div>

      {status && (
        <div
          role="status"
          className={`mt-4 rounded-lg border px-4 py-3 text-xs font-medium ${
            status.ok
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <p className="font-bold">
            {status.ok ? "VALID" : "DITOLAK (FAIL-CLOSED)"} — {status.reason}
          </p>
          <p className="mt-1">{status.message}</p>
        </div>
      )}
    </section>
  );
}
