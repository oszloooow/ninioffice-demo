import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

// Di belakang Nginx, request.url berisi alamat internal (localhost:3006).
const redirectFrom = (path: string) =>
  middleware(new NextRequest(`https://localhost:3006${path}`)).headers.get("location");

describe("redirect ke Demo Hub di belakang reverse proxy", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("arahkan ke Demo Hub dengan alamat publik dari BETTER_AUTH_URL", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://office.niniworks.com");
    expect(redirectFrom("/invoices")).toBe("https://office.niniworks.com/demo");
  });

  it("arahkan ke Demo Hub dengan alamat request bila BETTER_AUTH_URL kosong", () => {
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(redirectFrom("/invoices")).toBe("https://localhost:3006/demo");
  });
});

describe("Demo Hub di beranda", () => {
  it("menulis ulang / ke /demo tanpa sesi login", () => {
    const res = middleware(new NextRequest("https://localhost:3006/"));
    expect(res.headers.get("x-middleware-rewrite")).toContain("/demo");
  });
});
