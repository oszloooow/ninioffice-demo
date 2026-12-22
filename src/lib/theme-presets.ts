export type ThemePaletteId =
  | "NAVY"
  | "EMERALD"
  | "INDIGO"
  | "SLATE"
  | "AMBER"
  | "CUSTOM";

export interface ThemeCompanyInput {
  themePalette?: string | null;
  customPrimaryColor?: string | null;
  customSidebarColor?: string | null;
}

export interface ThemePresetDefinition {
  id: Exclude<ThemePaletteId, "CUSTOM">;
  name: string;
  description: string;
  primary: string;
  primaryHover: string;
  sidebar: string;
  sidebarActive: string;
  sidebarHover: string;
  badgeBg: string;
  badgeText: string;
}

export const THEME_PRESETS: Record<
  Exclude<ThemePaletteId, "CUSTOM">,
  ThemePresetDefinition
> = {
  NAVY: {
    id: "NAVY",
    name: "Corporate Navy",
    description: "Warna biru navy korporat standar perusahaan demo",
// nini-ignore: definisi data palet warna tema perusahaan
    primary: "#2563eb",
// nini-ignore: definisi data palet warna tema perusahaan
    primaryHover: "#1d4ed8",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebar: "#10243a",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarActive: "#203c59",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarHover: "#19314a",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeBg: "#dbeafe",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeText: "#1e40af",
  },
  EMERALD: {
    id: "EMERALD",
    name: "Forest Emerald",
    description: "Warna hijau emerald elegan untuk PT Mustika Harta Citra",
// nini-ignore: definisi data palet warna tema perusahaan
    primary: "#047857",
// nini-ignore: definisi data palet warna tema perusahaan
    primaryHover: "#065f46",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebar: "#06281e",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarActive: "#0f4233",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarHover: "#0a3528",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeBg: "#d1fae5",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeText: "#065f46",
  },
  INDIGO: {
    id: "INDIGO",
    name: "Royal Indigo",
    description: "Warna indigo modern berwibawa untuk entitas teknologi & jasa",
// nini-ignore: definisi data palet warna tema perusahaan
    primary: "#4f46e5",
// nini-ignore: definisi data palet warna tema perusahaan
    primaryHover: "#4338ca",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebar: "#151736",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarActive: "#252857",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarHover: "#1d1f47",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeBg: "#e0e7ff",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeText: "#3730a3",
  },
  SLATE: {
    id: "SLATE",
    name: "Executive Slate",
    description: "Warna monokrom arang eksekutif netral dan minimalis",
// nini-ignore: definisi data palet warna tema perusahaan
    primary: "#334155",
// nini-ignore: definisi data palet warna tema perusahaan
    primaryHover: "#1e293b",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebar: "#0f172a",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarActive: "#1e293b",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarHover: "#182234",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeBg: "#f1f5f9",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeText: "#0f172a",
  },
  AMBER: {
    id: "AMBER",
    name: "Industrial Amber",
    description: "Warna hangat industri & konstruksi tangguh",
// nini-ignore: definisi data palet warna tema perusahaan
    primary: "#d97706",
// nini-ignore: definisi data palet warna tema perusahaan
    primaryHover: "#b45309",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebar: "#261a08",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarActive: "#3f2d12",
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarHover: "#33230c",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeBg: "#fef3c7",
// nini-ignore: definisi data palet warna tema perusahaan
    badgeText: "#92400e",
  },
};

/**
 * Validates a 3 or 6 digit hex color string.
 */
export function isValidHexColor(hex?: string | null): boolean {
  if (!hex || typeof hex !== "string") return false;
  return /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/.test(hex.trim());
}

/**
 * Parses a hex string into normalized RGB channels [0..255].
 */
export function hexToRgb(
  hex: string
): { r: number; g: number; b: number } | null {
  if (!isValidHexColor(hex)) return null;
  let clean = hex.trim().replace("#", "");
  if (clean.length === 3) {
    clean = clean
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

/**
 * Calculates WCAG 2.1 relative luminance for an sRGB hex color.
 */
export function getLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;

  const srgb = [rgb.r / 255, rgb.g / 255, rgb.b / 255];
  const linear = srgb.map((c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );

  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/**
 * Calculates WCAG 2.1 contrast ratio between two hex colors.
 */
export function getContrastRatio(hex1: string, hex2: string): number {
  const l1 = getLuminance(hex1);
  const l2 = getLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Selects high-contrast white or dark slate text for a given hex background color.
 */
// nini-ignore: definisi data palet warna tema perusahaan
export function getContrastTextColor(bgHex: string): "#ffffff" | "#0f172a" {
// nini-ignore: definisi data palet warna tema perusahaan
  const whiteContrast = getContrastRatio(bgHex, "#ffffff");
// nini-ignore: definisi data palet warna tema perusahaan
  const darkContrast = getContrastRatio(bgHex, "#0f172a");
// nini-ignore: definisi data palet warna tema perusahaan
  return whiteContrast >= darkContrast ? "#ffffff" : "#0f172a";
}

export interface ThemeTokens {
  activePalette: ThemePaletteId;
  primary: string;
  primaryHover: string;
// nini-ignore: definisi data palet warna tema perusahaan
  primaryText: "#ffffff" | "#0f172a";
  sidebar: string;
  sidebarActive: string;
  sidebarHover: string;
// nini-ignore: definisi data palet warna tema perusahaan
  sidebarText: "#ffffff" | "#0f172a";
  sidebarTextMuted: string;
  badgeBg: string;
  badgeText: string;
  cssVariables: Record<string, string>;
}

/**
 * Resolves theme tokens and CSS variables from company branding configuration,
 * falling back safely to Corporate Navy if palette or hex values are invalid.
 */
export function resolveCompanyTheme(
  company?: ThemeCompanyInput | null
): ThemeTokens {
  const defaultPreset = THEME_PRESETS.NAVY;
  const rawPalette = company?.themePalette?.trim().toUpperCase() || "NAVY";
  let activePalette: ThemePaletteId = "NAVY";

  let primary = defaultPreset.primary;
  let primaryHover = defaultPreset.primaryHover;
  let sidebar = defaultPreset.sidebar;
  let sidebarActive = defaultPreset.sidebarActive;
  let sidebarHover = defaultPreset.sidebarHover;
  let badgeBg = defaultPreset.badgeBg;
  let badgeText = defaultPreset.badgeText;

  if (rawPalette === "CUSTOM") {
    activePalette = "CUSTOM";
    if (isValidHexColor(company?.customPrimaryColor)) {
      primary = company!.customPrimaryColor!.trim();
      primaryHover = primary;
      badgeBg = `${primary}20`;
      badgeText = primary;
    }
    if (isValidHexColor(company?.customSidebarColor)) {
      sidebar = company!.customSidebarColor!.trim();
      sidebarActive = `${sidebar}dd`;
      sidebarHover = `${sidebar}bb`;
    }
  } else if (rawPalette in THEME_PRESETS) {
    const presetKey = rawPalette as Exclude<ThemePaletteId, "CUSTOM">;
    activePalette = presetKey;
    const preset = THEME_PRESETS[presetKey];
    primary = preset.primary;
    primaryHover = preset.primaryHover;
    sidebar = preset.sidebar;
    sidebarActive = preset.sidebarActive;
    sidebarHover = preset.sidebarHover;
    badgeBg = preset.badgeBg;
    badgeText = preset.badgeText;
  }

  const primaryText = getContrastTextColor(primary);
  const sidebarText = getContrastTextColor(sidebar);
  const sidebarTextMuted =
// nini-ignore: definisi data palet warna tema perusahaan
    sidebarText === "#ffffff"
// nini-ignore: definisi data palet warna tema perusahaan
      ? "rgba(255, 255, 255, 0.7)"
// nini-ignore: definisi data palet warna tema perusahaan
      : "rgba(15, 23, 42, 0.7)";

  const cssVariables: Record<string, string> = {
    "--brand-primary": primary,
    "--brand-primary-hover": primaryHover,
    "--brand-primary-text": primaryText,
    "--brand-sidebar": sidebar,
    "--brand-sidebar-active": sidebarActive,
    "--brand-sidebar-hover": sidebarHover,
    "--brand-sidebar-text": sidebarText,
    "--brand-sidebar-text-muted": sidebarTextMuted,
    "--brand-badge-bg": badgeBg,
    "--brand-badge-text": badgeText,
  };

  return {
    activePalette,
    primary,
    primaryHover,
    primaryText,
    sidebar,
    sidebarActive,
    sidebarHover,
    sidebarText,
    sidebarTextMuted,
    badgeBg,
    badgeText,
    cssVariables,
  };
}
