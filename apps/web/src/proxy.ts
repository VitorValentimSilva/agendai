import { NextResponse, type NextRequest } from "next/server";
import { resolveTenant, TENANT_COOKIE } from "@/lib/tenant";

const SESSION_COOKIE = "agendai_session";

/**
 * Next proxy (formerly middleware). Three jobs:
 * 1. Multi-tenant: finds the business from the subdomain (navalha.yourdomain.com) or from the
 *    /n/slug link (which stores a cookie and redirects to the business page).
 * 2. Forwards to the API (rewrite /api/*) the business slug and the real client IP,
 *    the latter authenticated by PROXY_SECRET (the API ignores the header without the secret).
 * 3. Optimistic dashboard check: without a session cookie, /admin/* goes to the login.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // * /n/slug[/rest] → stores the chosen business and redirects to /rest
  const tenantLink = /^\/n\/([a-z0-9-]{1,40})(\/.*)?$/.exec(pathname);
  if (tenantLink) {
    const url = new URL(tenantLink[2] || "/", request.url);
    url.search = search;
    const res = NextResponse.redirect(url);
    res.cookies.set(TENANT_COOKIE, tenantLink[1]!, { path: "/", sameSite: "lax", httpOnly: true, maxAge: 60 * 60 * 24 * 30 });
    return res;
  }

  if (pathname.startsWith("/api/")) {
    const headers = new Headers(request.headers);
    // ! Never trust these headers coming from the browser
    headers.delete("x-business-slug");
    headers.delete("x-agendai-client-ip");
    headers.delete("x-agendai-proxy-secret");

    const tenant = resolveTenant(request.headers.get("host"), request.cookies.get(TENANT_COOKIE)?.value);
    if (tenant) headers.set("x-business-slug", tenant);

    const secret = process.env.PROXY_SECRET;
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip");
    if (secret && ip) {
      headers.set("x-agendai-client-ip", ip);
      headers.set("x-agendai-proxy-secret", secret);
    }
    return NextResponse.next({ request: { headers } });
  }

  if (pathname.startsWith("/admin") && pathname !== "/admin/login" && !request.cookies.has(SESSION_COOKIE)) {
    const url = new URL("/admin/login", request.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = { matcher: ["/api/:path*", "/n/:path*", "/admin", "/admin/:path*"] };
