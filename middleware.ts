import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

const SECURITY_HEADERS: Record<string, string> = {
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cross-Origin-Opener-Policy": "same-origin",
  // Barcode scanning requires camera access on same-origin app pages.
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
};

const applySecurityHeaders = (response: NextResponse) => {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(key, value);
  }
};

const withSecurityHeaders = (response: NextResponse) => {
  applySecurityHeaders(response);
  return response;
};

export async function middleware(request: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user) {
      return withSecurityHeaders(NextResponse.next());
    }
  } catch (error) {
    console.error("Middleware session check failed:", error);
  }

  const loginUrl = new URL("/login", request.url);
  const nextTarget = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  loginUrl.searchParams.set("next", nextTarget);
  return withSecurityHeaders(NextResponse.redirect(loginUrl));
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/inventory/:path*",
    "/fixed-assets/:path*",
    "/consumables/:path*",
    "/packages/:path*",
    "/projects/:path*",
    "/bookings/:path*",
    "/payments/:path*",
    "/finance/:path*",
    "/customers/:path*",
    "/users/:path*",
    "/settings/:path*",
  ],
};
