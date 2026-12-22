import { expect, test, type Page } from "@playwright/test";

async function masuk(page: Page, peran: string) {
  await page.goto("/demo/enter?target=" + peran);
  await expect(page).toHaveURL(/\/$/);
}

test("Demo Hub tampil tanpa login dan noindex", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /tanpa login/i })).toBeVisible();
  await expect(page.getByRole("link", { name: /Masuk sebagai Owner/ })).toBeVisible();
  const robots = await request.get("/robots.txt");
  expect(await robots.text()).toContain("Disallow: /");
});

test("masuk sebagai Owner melihat data contoh di beberapa halaman", async ({ page }) => {
  await masuk(page, "owner");
  await expect(page.getByText("PT Demo Niniworks").first()).toBeVisible();
  await page.goto("/approvals");
  await expect(page.getByText("Modal beli PO-DEMO-004")).toBeVisible();
  await page.goto("/projects");
  await expect(page.getByText("PO-DEMO-001").first()).toBeAttached();
  await page.goto("/journal");
  await expect(page.getByText("Setoran modal awal").first()).toBeAttached();
});

test("halaman terlindungi mengarah ke Demo Hub bila belum masuk", async ({ page }) => {
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/demo/);
});

test("data terisolasi per pengunjung dan Reset mengembalikan data awal", async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const pa = await a.newPage();
  const pb = await b.newPage();
  await masuk(pa, "owner");
  await masuk(pb, "owner");

  // A menolak sebuah pengajuan lewat API; B tidak boleh terpengaruh.
  const listA = await (await pa.request.get("/api/approvals")).json();
  const pending = listA.approvals.find((x: { status: string }) => x.status === "pending");
  expect(pending).toBeTruthy();
  const del = await pa.request.delete(`/api/approvals/${pending.id}`);
  expect(del.ok()).toBeTruthy();

  const afterA = await (await pa.request.get("/api/approvals")).json();
  const afterB = await (await pb.request.get("/api/approvals")).json();
  expect(afterA.approvals.length).toBe(listA.approvals.length - 1);
  expect(afterB.approvals.length).toBe(listA.approvals.length);

  // Reset A: kembali ke data awal dan sesi keluar.
  const reset = await pa.request.post("/api/demo/reset");
  expect(reset.ok()).toBeTruthy();
  await masuk(pa, "owner");
  const resetA = await (await pa.request.get("/api/approvals")).json();
  expect(resetA.approvals.length).toBe(listA.approvals.length);

  await a.close();
  await b.close();
});

test("tiap peran masuk dan bisa membuka dasbor", async ({ page }) => {
  for (const peran of ["finance", "approver", "admin", "purchasing", "gudang"]) {
    await masuk(page, peran);
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    await page.request.post("/api/demo/reset");
  }
});
