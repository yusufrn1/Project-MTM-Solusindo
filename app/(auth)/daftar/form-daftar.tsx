"use client";

import { useActionState } from "react";
import { daftar, type StatusAuth } from "@/app/(auth)/actions";

const awal: StatusAuth = {};

export default function FormDaftar() {
  const [status, aksi, pending] = useActionState(daftar, awal);
  const errors = status.galat;

  return (
    <form action={aksi} className="mt-7 space-y-5">
      <div>
        <label htmlFor="name" className="text-sm font-semibold">
          Nama lengkap
        </label>
        <input
          id="name"
          name="name"
          type="text"
          autoComplete="name"
          minLength={2}
          maxLength={80}
          required
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
          aria-invalid={Boolean(errors?.name)}
          aria-describedby="error-name"
        />
        <p id="error-name" className="mt-1 text-sm text-red-700">
          {errors?.name?.[0]}
        </p>
      </div>

      <div>
        <label htmlFor="email" className="text-sm font-semibold">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
          aria-invalid={Boolean(errors?.email)}
          aria-describedby="error-email"
        />
        <p id="error-email" className="mt-1 text-sm text-red-700">
          {errors?.email?.[0]}
        </p>
      </div>

      <div>
        <label htmlFor="password" className="text-sm font-semibold">
          Kata sandi
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={128}
          required
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-100"
          aria-invalid={Boolean(errors?.password)}
          aria-describedby="error-password"
        />
        <p id="error-password" className="mt-1 text-sm text-red-700">
          {errors?.password?.[0]}
        </p>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-lg bg-blue-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Mendaftarkan..." : "Daftar"}
      </button>

      {status.pesan && (
        <p
          role="alert"
          aria-live="polite"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
        >
          {status.pesan}
        </p>
      )}
    </form>
  );
}
