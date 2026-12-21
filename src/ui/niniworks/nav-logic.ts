import type { NavItem } from "./app-shell";

/**
 * Menu yang boleh tampil. Item tanpa `permission` selalu tampil.
 * Hanya soal tampilan: server tetap wajib memeriksa izin sendiri.
 */
export function visibleNav(items: NavItem[], can: (permission: string) => boolean): NavItem[] {
  return items.filter((item) => !item.permission || can(item.permission));
}

/** Kelompokkan per `group`, sesuai urutan kemunculan pertama. Tanpa grup = label null. */
export function groupNav(items: NavItem[]): { label: string | null; items: NavItem[] }[] {
  const groups = new Map<string | null, NavItem[]>();
  for (const item of items) {
    const label = item.group ?? null;
    const list = groups.get(label);
    if (list) list.push(item);
    else groups.set(label, [item]);
  }
  return [...groups].map(([label, list]) => ({ label, items: list }));
}

export function isRouteActive(pathname: string, href: string): boolean {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const cleanHref = href.replace(/\/+$/, "") || "/";
  if (cleanHref === "/") return cleanPath === "/";
  return cleanPath === cleanHref || cleanPath.startsWith(`${cleanHref}/`);
}

/** Menu untuk halaman ini: href cocok yang paling panjang. */
export function matchNav(items: NavItem[], pathname: string): NavItem | undefined {
  return items
    .filter((item) => isRouteActive(pathname, item.href))
    .sort((a, b) => b.href.replace(/\/+$/, "").length - a.href.replace(/\/+$/, "").length)[0];
}
