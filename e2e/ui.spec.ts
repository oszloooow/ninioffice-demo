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
];

for (const [path, trigger] of DIALOGS) {
  test(`modal "${trigger}" di HP, tablet, desktop`, async ({ page }) => {
    for (const [width, height] of [[320, 568], [768, 1024], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await page.goto(path);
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
