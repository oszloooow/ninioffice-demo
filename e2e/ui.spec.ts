import { expect, test } from "@playwright/test";
import { expectCleanLayout, VIEWPORTS } from "./checks";

const PAGES = ["/", "/pengajuan/", "/tagihan/", "/kas/", "/proyek/", "/dokumen/", "/laporan/", "/master/"];
const ROLES = ["owner", "admin_keuangan", "project_manager", "staf_operasional"];

for (const path of PAGES) {
  test(`layout ${path} di semua ukuran dan peran`, async ({ page }) => {
    await page.goto(path);
    for (const role of ROLES) {
      await page.locator("#nw-role-switcher").selectOption(role);
      for (const [width, height] of VIEWPORTS) {
        await page.setViewportSize({ width, height });
        await expectCleanLayout(page, `${role} ${width}x${height}`);
      }
    }
  });
}

const DIALOGS = [
  ["/pengajuan/", "Ajukan Dana"],
  ["/pengajuan/", "Cairkan"],
  ["/pengajuan/", "Tolak"],
  ["/tagihan/", "Buat Invoice"],
  ["/tagihan/", "Lunas"],
  ["/tagihan/", "Akui Pendapatan"],
  ["/tagihan/", "Catat Utang", "Utang Pemasok"],
  ["/tagihan/", "Bayar", "Utang Pemasok"],
];

for (const [path, trigger, tab] of DIALOGS) {
  test(`modal "${trigger}" di HP, tablet, desktop`, async ({ page }) => {
    for (const [width, height] of [[320, 568], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      if (tab) await page.getByRole("tab", { name: tab }).click();
      await page.getByRole("button", { name: trigger, exact: true }).filter({ visible: true }).first().click();
      await expect(page.getByRole("button", { name: "Batal" })).toBeVisible();
      await expectCleanLayout(page, `${width}x${height}`);
    }
  });
}

for (const path of PAGES) {
  test(`tampilan ${path} tidak berubah`, async ({ page }) => {
    // Jam dibekukan supaya tanggal di layar tidak membuat screenshot berubah tiap hari.
    await page.clock.setFixedTime(new Date("2026-12-15T09:00:00+07:00"));
    for (const [width, height] of [[390, 844], [1024, 768], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${path.replaceAll("/", "") || "beranda"}-${width}.png`, { fullPage: true });
    }
  });
}

for (const tab of ["Laba Rugi", "Neraca", "Piutang & Utang"]) {
  test(`layout laporan tab ${tab} di semua ukuran`, async ({ page }) => {
    await page.goto("/laporan/");
    await page.getByRole("tab", { name: tab }).click();
    for (const [width, height] of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await expectCleanLayout(page, `${tab} ${width}x${height}`);
    }
  });
}

test("laporan Neraca memakai angka data contoh", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-16T09:00:00+07:00"));
  await page.goto("/laporan/");
  await page.getByRole("tab", { name: "Neraca" }).click();
  await expect(page.getByText("Laporan Posisi Keuangan (Neraca)")).toBeVisible();
  await expect(page.getByRole("tabpanel").getByText(/Rp\s?428\.250\.000/).first()).toBeVisible();
  await expect(page.getByText("Seimbang")).toBeVisible();
});

test("laporan dibatasi per peran", async ({ page }) => {
  await page.goto("/laporan/");
  await page.getByRole("tab", { name: "Neraca" }).click();
  await page.locator("#nw-role-switcher").selectOption("project_manager");
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(page.getByText("Total Uang Masuk")).toBeVisible();
  await page.locator("#nw-role-switcher").selectOption("staf_operasional");
  await expect(page.getByText("Peran ini tidak bisa melihat laporan")).toBeVisible();
  await expect(page.getByText(/Project Manager untuk melihat laporan/)).toBeVisible();
});

test("alur Utang: catat lalu bayar", async ({ page }) => {
  await page.goto("/tagihan/");
  await page.getByRole("tab", { name: "Utang Pemasok" }).click();
  await page.getByRole("button", { name: "Catat Utang" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nama Pemasok").fill("Pemasok Cat");
  await dialog.getByLabel("Keterangan").fill("Cat tembok gudang");
  await dialog.getByLabel("Nominal").fill("1000000");
  await dialog.getByRole("button", { name: "Simpan Utang" }).click();
  const row = page.getByRole("row").filter({ hasText: "Pemasok Cat" });
  await row.getByRole("button", { name: "Bayar" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Bayar Sekarang" }).click();
  await expect(row.getByText("Lunas", { exact: true })).toBeVisible();
});

test("alur Akui pendapatan dari DP", async ({ page }) => {
  await page.goto("/tagihan/");
  const row = page.getByRole("row").filter({ hasText: "INV/NKM/2026/12-002" });
  await row.getByRole("button", { name: "Akui Pendapatan" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Simpan" }).click();
  await expect(row.getByRole("button", { name: "Akui Pendapatan" })).toHaveCount(0);
});

for (const path of ["/laporan/", "/tagihan/"]) {
  test(`label tab ${path} tetap satu baris di HP`, async ({ page }) => {
    for (const [width, height] of [[320, 568], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
      for (const tab of await page.getByRole("tab").all()) {
        // poll: tunggu halaman selesai digambar (di WebKit sempat terbaca 0).
        await expect.poll(() => tab.evaluate((el: HTMLElement) => el.offsetHeight), `lebar ${width}`).toBe(44);
      }
    }
  });
}

test("tombol kartu DP lunas sama lebar di HP", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/tagihan/");
  // Di lebar HP tabel tampil sebagai kartu.
  const row = page.getByRole("article").filter({ hasText: "INV/NKM/2026/11-014" });
  const width = async (name: string) =>
    Math.round((await row.getByRole("button", { name }).boundingBox())?.width ?? 0);
  // poll: di WebKit ukuran sempat terbaca sebelum halaman selesai digambar.
  await expect.poll(async () => (await width("Akui Pendapatan")) > 200).toBe(true);
  await expect.poll(async () => (await width("Cetak A4")) - (await width("Akui Pendapatan"))).toBe(0);
});
