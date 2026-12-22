import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";

// Di belakang Nginx, request.url berisi alamat internal (localhost:3006).
const redirectFrom = (path: string) =>
  middleware(new NextRequest(`https://localhost:3006${path}`)).headers.get("location");

describe("redirect login di belakang reverse proxy", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("memakai alamat publik dari BETTER_AUTH_URL", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://office.niniworks.com");
    expect(redirectFrom("/")).toBe("https://office.niniworks.com/login");
    expect(redirectFrom("/invoices")).toBe("https://office.niniworks.com/login?next=%2Finvoices");
  });

  it("memakai alamat request bila BETTER_AUTH_URL kosong", () => {
    vi.stubEnv("BETTER_AUTH_URL", "");
    expect(redirectFrom("/")).toBe("https://localhost:3006/login");
  });
});
