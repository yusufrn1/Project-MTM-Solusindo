import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { catatKejadian, samarkanEmail } from "./log-keamanan";

describe("lib/log-keamanan", () => {
  it("samarkanEmail menyamarkan bagian lokal email", () => {
    expect(samarkanEmail("pengguna1@uji.local")).toBe("p***@uji.local");
    expect(samarkanEmail("a@uji.local")).toBe("a***@uji.local");
  });

  it("catatKejadian menulis log JSON satu baris terstruktur", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});

    catatKejadian("akses_ditolak", {
      userId: "u-1",
      rute: "GET /api/v1/pengguna",
    });

    expect(spy).toHaveBeenCalledOnce();
    const parsed = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<
      string,
      unknown
    >;
    expect(parsed.jenis).toBe("akses_ditolak");
    expect(parsed.userId).toBe("u-1");
    expect(parsed.rute).toBe("GET /api/v1/pengguna");
    expect(typeof parsed.waktu).toBe("string");

    spy.mockRestore();
  });
});
