import { NextResponse, type NextRequest } from "next/server";

const isProd = process.env.NODE_ENV === "production";

/**
 * Content-Security-Policy with a fresh nonce per request: only scripts that carry the nonce (Next adds it
 * to its own tags when it sees it in the request's CSP header) and scripts those load may run, so an
 * injected inline <script> is blocked. Styles keep 'unsafe-inline': React `style={}` props and UI libraries
 * set inline styles, and CSS cannot run code.
 */
export function buildCsp(nonce: string, prod = isProd): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${prod ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://images.unsplash.com https://unsplash.com",
    "font-src 'self'",
    `connect-src 'self'${prod ? "" : " ws: http://127.0.0.1:8000"}`,
    "frame-src https://www.youtube-nocookie.com",  // video lessons only
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self' https://my.click.uz https://checkout.paycom.uz https://checkout.stripe.com",
  ].join("; ");
}

/** Signed-out visitors of private areas go to /login. Real authorization is always enforced by the API. */
function loginRedirect(req: NextRequest): NextResponse | null {
  const p = req.nextUrl.pathname;
  const isPrivate = p === "/dashboard" || p.startsWith("/dashboard/") || p === "/admin" || p.startsWith("/admin/");
  if (!isPrivate || req.cookies.get("vimora_session")) return null;
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?next=${encodeURIComponent(p + req.nextUrl.search)}`;
  return NextResponse.redirect(url);
}

export function middleware(req: NextRequest) {
  const redirect = loginRedirect(req);
  if (redirect) return redirect;
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

// Pages only: not the API (FastAPI sets its own headers) or build assets.
export const config = {
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)"],
};
