import { expect, type Page } from "@playwright/test";

/** Ukuran layar yang diuji: HP kecil sampai monitor 2K, plus HP mendatar. */
export const VIEWPORTS: [number, number][] = [
  [320, 568], [360, 740], [390, 844], [430, 932], [667, 375], [844, 390],
  [768, 1024], [820, 1180], [1024, 768], [1280, 800], [1440, 900], [1920, 1080], [2560, 1440],
];

/** Daftar pelanggaran layout di halaman yang sedang tampil. */
export async function layoutProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    if (document.documentElement.scrollWidth > innerWidth + 1) problems.push("halaman bisa digeser ke samping");

    const table = document.querySelector<HTMLElement>("main table");
    if (table?.offsetWidth && table.offsetWidth > table.parentElement!.clientWidth + 1) {
      problems.push(`tabel lebih lebar ${table.offsetWidth - table.parentElement!.clientWidth}px dari wadahnya`);
    }

    const controls = document.querySelectorAll<HTMLElement>(
      "button, select, a[class*='rounded-control'], [role=dialog] a",
    );
    for (const el of controls) {
      // Sakelar, titik warna, dan judul kolom sengaja lebih kecil dari tombol biasa.
      if (!el.offsetWidth || el.getAttribute("role") === "switch" || el.closest("th")) continue;
      if (/^(Aksen|Uji aksen)/.test(el.getAttribute("aria-label") ?? el.innerText)) continue;

      const name = (el.innerText || el.getAttribute("aria-label") || el.tagName).replace(/\s+/g, " ").slice(0, 30);
      const box = el.getBoundingClientRect();

      if (el.offsetHeight < 44) problems.push(`"${name}" tinggi ${el.offsetHeight}px (< 44px)`);
      if (el.tagName !== "SELECT" && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        problems.push(`"${name}" isinya meluber`);
      }
      if (box.right > innerWidth + 1 || box.left < -1) problems.push(`"${name}" keluar layar`);

      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const style = getComputedStyle(a);
        const bounded = style.overflowX !== "visible" || parseFloat(style.borderRightWidth) > 0;
        if (!bounded) continue;
        const wrap = a.getBoundingClientRect();
        if (box.right > wrap.right + 1 || box.left < wrap.left - 1) {
          problems.push(`"${name}" keluar/terpotong wadah`);
          break;
        }
      }
    }
    return problems;
  });
}

export async function expectCleanLayout(page: Page, label: string) {
  expect.soft(await layoutProblems(page), label).toEqual([]);
}
