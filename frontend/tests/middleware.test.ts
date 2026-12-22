import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { buildCsp, middleware } from "@/middleware";

describe("CSP middleware", () => {
  it("production CSP allows scripts only by nonce, never unsafe-inline or eval", () => {
    const csp = buildCsp("abc", true);
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'nonce-abc'");
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-src https://www.youtube-nocookie.com");  // only the lesson player may be framed
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it("gives every page a fresh nonce in the response header", () => {
    const a = middleware(new NextRequest("https://x.test/services")).headers.get("Content-Security-Policy")!;
    const b = middleware(new NextRequest("https://x.test/services")).headers.get("Content-Security-Policy")!;
    expect(a).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    expect(a).not.toEqual(b);
  });

  it("still sends signed-out visitors of private areas to login", () => {
    const r = middleware(new NextRequest("https://x.test/admin/orders?x=1"));
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("https://x.test/login?next=%2Fadmin%2Forders%3Fx%3D1");
    expect(middleware(new NextRequest("https://x.test/administrator")).status).toBe(200);
  });
});
