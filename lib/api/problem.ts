import { z } from "zod";

export function problem(
  status: number,
  title: string,
  detail: string,
  instance?: string,
  extensions?: Record<string, unknown>,
): Response {
  return Response.json(
    {
      type: "about:blank",
      title,
      status,
      detail,
      ...(instance ? { instance } : {}),
      ...extensions,
    },
    {
      status,
      headers: {
        "Content-Type": "application/problem+json",
      },
    },
  );
}

export function badRequest(
  instance: string,
  detail = "Request tidak valid.",
) {
  return problem(400, "Bad Request", detail, instance);
}

export function validationProblem(
  error: z.ZodError,
  instance: string,
) {
  return problem(
    422,
    "Unprocessable Content",
    "Data yang dikirim tidak memenuhi aturan validasi.",
    instance,
    {
      errors: z.flattenError(error).fieldErrors,
    },
  );
}

export async function readJson(
  request: Request,
): Promise<
  | { success: true; data: unknown }
  | { success: false; response: Response }
> {
  const contentType = request.headers.get("content-type") ?? "";

  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      success: false,
      response: problem(
        400,
        "Bad Request",
        "Content-Type harus application/json.",
        new URL(request.url).pathname,
      ),
    };
  }

  try {
    const data: unknown = await request.json();
    return { success: true, data };
  } catch {
    return {
      success: false,
      response: badRequest(
        new URL(request.url).pathname,
        "Format JSON tidak valid.",
      ),
    };
  }
}
