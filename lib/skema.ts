import { z } from "zod";

export const kategoriKontak = [
  "People Counting",
  "RFID Solutions",
  "POS Systems",
  "Barcode Scanners",
  "Data Collection",
  "Lainnya",
] as const;

export const kategoriProduk = [
  "People Counting",
  "RFID Solutions",
  "POS Systems",
  "Barcode Scanners",
  "Data Collection",
] as const;

export const skemaKontak = z.object({
  nama: z
    .string()
    .trim()
    .min(1, "Nama wajib diisi.")
    .regex(
      /^[\p{L}\p{M}\s.'’-]+$/u,
      "Nama hanya boleh berisi huruf, spasi, tanda hubung, apostrof, atau titik.",
    ),
  email: z
    .string()
    .trim()
    .min(1, "Email wajib diisi.")
    .pipe(z.email("Masukkan alamat email yang valid.")),
  perusahaan: z.string().trim().min(1, "Nama perusahaan wajib diisi."),
  kategori: z.enum(kategoriKontak, {
    error: "Pilih kategori kebutuhan Anda.",
  }),
  pesan: z
    .string()
    .trim()
    .min(1, "Pesan wajib diisi.")
    .pipe(z.string().min(10, "Pesan minimal 10 karakter.")),
});

export const skemaProduk = z.strictObject({
  name: z
    .string()
    .trim()
    .min(3, "Nama produk minimal 3 karakter.")
    .max(80, "Nama produk maksimal 80 karakter."),
  category: z.enum(kategoriProduk, {
    error: "Pilih kategori produk yang tersedia.",
  }),
  description: z
    .string()
    .trim()
    .min(10, "Deskripsi minimal 10 karakter.")
    .max(300, "Deskripsi maksimal 300 karakter."),
  features: z
    .string()
    .trim()
    .min(3, "Isi minimal satu fitur produk.")
    .max(500, "Daftar fitur maksimal 500 karakter.")
    .transform((value) =>
      value
        .split("\n")
        .map((feature) => feature.trim())
        .filter(Boolean),
    ),
  aktif: z.stringbool().default(false), 
});

export type MasukanProduk = z.infer<typeof skemaProduk>;

export const skemaMasuk = z.object({
  email: z.email("Format email tidak valid."),
  kataSandi: z.string().min(8, "Kata sandi minimal 8 karakter."),
});

export const skemaUlasan = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Nama minimal 2 karakter.")
    .max(60, "Nama maksimal 60 karakter."),
  rating: z.coerce
    .number()
    .int("Nilai harus berupa bilangan bulat.")
    .min(1, "Nilai minimal 1.")
    .max(5, "Nilai maksimal 5."),
  comment: z
    .string()
    .trim()
    .min(5, "Ulasan minimal 5 karakter.")
    .max(500, "Ulasan maksimal 500 karakter."),
});
// Schema khusus REST API Produk
// Berbeda dari schema form karena API menerima JSON dengan tipe data Prisma.

const fieldProdukApi = {
  name: z.string().trim().min(3).max(80),
  category: z.enum(kategoriProduk),
  description: z.string().trim().min(10).max(300),
  features: z.array(z.string().trim().min(1)).min(1),
  active: z.boolean().optional(),
};

export const skemaProdukApi = z.strictObject(fieldProdukApi);

export const skemaPatchProdukApi = z
  .object(fieldProdukApi)
  .partial()
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Minimal satu field harus diisi.",
  });

export const skemaQueryProdukApi = z.object({
  halaman: z.coerce.number().int().min(1).default(1),
  batas: z.coerce.number().int().min(1).max(50).default(10),
  category: z.enum(kategoriProduk).optional(),
  active: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export const skemaIdApi = z.object({
  id: z.coerce
    .number()
    .int()
    .min(1)
    .max(Number.MAX_SAFE_INTEGER),
});
