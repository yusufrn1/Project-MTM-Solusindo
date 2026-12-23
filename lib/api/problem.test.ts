import { describe, expect, it } from "vitest";
import { z } from "zod";
import { badRequest, problem, readJson, validationProblem } from "./problem";

describe("RFC 9457 Problem Details helper (lib/api/problem)", () => {
  it("problem() mengembalikan application/problem+json dengan status persis", async () => {
    const res = problem(
      403,
      "Forbidden",
      "Akses ditolak.",
      "/api/v1/pengguna",
      { alasan: "peran_tidak_sesuai" },
    );

    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toBe("application/problem+json");
    expect(await res.json()).toEqual({
      type: "about:blank",
      title: "Forbidden",
      status: 403,
      detail: "Akses ditolak.",
      instance: "/api/v1/pengguna",
      alasan: "peran_tidak_sesuai",
    });
  });

  it("badRequest() mengembalikan status 400", async () => {
    const res = badRequest("/api/v1/products");
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      status: 400,
      title: "Bad Request",
      instance: "/api/v1/products",
    });
  });

  it("validationProblem() memetakan error Zod ke status 422", async () => {
    const parsed = z.object({ name: z.string().min(3) }).safeParse({ name: "a" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;

    const res = validationProblem(parsed.error, "/api/v1/products");
    expect(res.status).toBe(422);
    const body = (await res.json()) as {
      status: number;
      errors: Record<string, string[]>;
    };
    expect(body.status).toBe(422);
    expect(body.errors.name).toBeDefined();
  });

  it("readJson() menolak Content-Type bukan application/json dengan 400", async () => {
    const req = new Request("http://localhost:3100/api/v1/products", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "bukan json",
    });

    const hasil = await readJson(req);
    expect(hasil.success).toBe(false);
    if (!hasil.success) {
      expect(hasil.response.status).toBe(400);
    }
  });

  it("readJson() menolak JSON rusak dengan 400", async () => {
    const req = new Request("http://localhost:3100/api/v1/products", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{json-rusak",
    });

    const hasil = await readJson(req);
    expect(hasil.success).toBe(false);
    if (!hasil.success) {
      expect(hasil.response.status).toBe(400);
    }
  });

  it("readJson() mem-parsing JSON sah", async () => {
    const req = new Request("http://localhost:3100/api/v1/products", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Produk Uji" }),
    });

    const hasil = await readJson(req);
    expect(hasil).toEqual({ success: true, data: { name: "Produk Uji" } });
  });
});
