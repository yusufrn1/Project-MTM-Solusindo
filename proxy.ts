import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

export function proxy(request: NextRequest) {
  const cookieSesi = getSessionCookie(request);

  if (!cookieSesi) {
    return NextResponse.redirect(new URL("/masuk", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dasbor/:path*",
    "/admin/:path*",
    "/katalog/tambah",
    "/katalog/:id/ubah",
  ],
};
