import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";

function stubFetch(fn: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) {
  const mockFn = vi.fn(fn);
  vi.stubGlobal("fetch", mockFn);
  return mockFn;
}

describe("lib/eksternal/cuaca (ambilCuaca)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("mengembalikan suhuC dan waktu saat respons valid serta menyertakan current=temperature_2m", async () => {
    const fetchMock = stubFetch(async () =>
      Response.json({
        current: {
          time: "2026-10-16T15:30",
          temperature_2m: 31.2,
        },
      }),
    );

    const hasil = await ambilCuaca();

    expect(hasil).toEqual({
      suhuC: 31.2,
      waktu: "2026-10-16T15:30",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
    const dipanggil = String(fetchMock.mock.calls[0]?.[0]);
    expect(dipanggil).toContain("current=temperature_2m");
  });

  it("mengembalikan null ketika layanan membalas status 503", async () => {
    stubFetch(async () => new Response("Service Unavailable", { status: 503 }));

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });

  it("mengembalikan null ketika format respons berubah", async () => {
    stubFetch(async () =>
      Response.json({
        current: {
          temp: "panas",
        },
      }),
    );

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });

  it("mengembalikan null ketika fetch melempar TimeoutError", async () => {
    stubFetch(async () => {
      throw new DOMException("habis", "TimeoutError");
    });

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });
});
