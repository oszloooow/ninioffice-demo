import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import {
  formatCurrencyForBlur,
  formatCurrencyForFocus,
  parseCurrencyInput,
  sanitizeDecimalRaw,
  parseDecimalInput,
  formatDecimalDisplay,
  toRawDecimalText,
} from "@/lib/currency-input";
import {
  MODAL_SIZE_CLASSES,
  getModalSizeClass,
  registerOpenModal,
  isTopMostModal,
  getOpenModalStack,
  resetOpenModalStack,
} from "@/lib/modal-size";
import {
  THEME_PRESETS,
  getLuminance,
  getContrastRatio,
  getContrastTextColor,
  isValidHexColor,
  resolveCompanyTheme,
  type ThemePaletteId,
} from "@/lib/theme-presets";
import {
  COUNTRY_CODES,
  parsePhoneNumber,
  formatNationalDigits,
  formatPhoneNumber,
  normalizePhoneNumber,
} from "@/lib/phone-utils";

const EMOJI_REGEX = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}]/u;

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe("currency-input helpers", () => {
  it("shows raw unformatted numeric string with comma decimal on focus", () => {
    expect(formatCurrencyForFocus(1500000.12345)).toBe("1500000,12345");
    expect(formatCurrencyForFocus(1500.05)).toBe("1500,05");
    expect(formatCurrencyForFocus(2500000)).toBe("2500000");
    expect(formatCurrencyForFocus(0)).toBe("");
    expect(formatCurrencyForFocus(null)).toBe("");
    expect(toRawDecimalText(1500.05)).toBe("1500,05");
  });

  it("formats with Indonesian thousands separators (id-ID) on blur while preserving decimals", () => {
    expect(formatCurrencyForBlur(1500000.12345)).toBe("1.500.000,12345");
    expect(formatCurrencyForBlur(1500000)).toBe("1.500.000");
    expect(formatCurrencyForBlur(0.005)).toBe("0,005");
    expect(formatCurrencyForBlur(0)).toBe("");
    expect(formatCurrencyForBlur(null)).toBe("");
    expect(formatDecimalDisplay(1500000.12345)).toBe("1.500.000,12345");
  });

  it("parses pasted formatted Indonesian currency strings and decimals accurately", () => {
    expect(parseCurrencyInput("Rp 1.500.000,12345")).toBe(1500000.12345);
    expect(parseCurrencyInput("1.500.000")).toBe(1500000);
    expect(parseCurrencyInput("1.500,1234abc")).toBe(1500.1234);
    expect(parseCurrencyInput("0,005")).toBe(0.005);
    expect(parseCurrencyInput(",5")).toBe(0.5);
    expect(parseCurrencyInput("1500,")).toBe(1500);
    expect(parseCurrencyInput(",")).toBe(0);
    expect(parseCurrencyInput("")).toBe(0);
    expect(parseDecimalInput("1500,12345")).toBe(1500.12345);
  });

  it("sanitizeDecimalRaw keeps digits and at most one comma", () => {
    expect(sanitizeDecimalRaw("1.500,1234abc")).toBe("1500,1234");
    expect(sanitizeDecimalRaw("12,34,56")).toBe("12,3456");
    expect(sanitizeDecimalRaw("1500,")).toBe("1500,");
    expect(sanitizeDecimalRaw(",5")).toBe(",5");
  });

  it("maintains symmetric parsing & formatting across Indonesian and DB numeric strings", () => {
    const cases: Array<{
      input: string;
      parsed: number;
      blur: string;
      focus: string;
    }> = [
      { input: "1.500", parsed: 1500, blur: "1.500", focus: "1500" },
      {
        input: "1.500.000",
        parsed: 1500000,
        blur: "1.500.000",
        focus: "1500000",
      },
      { input: "1500.25", parsed: 1500.25, blur: "1.500,25", focus: "1500,25" },
      {
        input: "1500.12345678",
        parsed: 1500.12345678,
        blur: "1.500,12345678",
        focus: "1500,12345678",
      },
      { input: "1500,25", parsed: 1500.25, blur: "1.500,25", focus: "1500,25" },
    ];

    for (const c of cases) {
      expect(parseCurrencyInput(c.input)).toBe(c.parsed);
      expect(formatCurrencyForBlur(c.input)).toBe(c.blur);
      expect(formatCurrencyForFocus(c.input)).toBe(c.focus);
      expect(parseCurrencyInput(formatCurrencyForBlur(c.input))).toBe(c.parsed);
      expect(parseCurrencyInput(formatCurrencyForFocus(c.input))).toBe(c.parsed);
    }
  });
});

describe("modal-size helpers", () => {
  it("exposes expected responsive max-width classes for all sizes", () => {
    expect(MODAL_SIZE_CLASSES.sm).toBe("sm:max-w-md");
    expect(MODAL_SIZE_CLASSES.md).toBe("sm:max-w-xl");
    expect(MODAL_SIZE_CLASSES.lg).toBe("sm:max-w-3xl");
    expect(MODAL_SIZE_CLASSES.xl).toBe("sm:max-w-5xl");
    expect(MODAL_SIZE_CLASSES["2xl"]).toBe("sm:max-w-6xl");
    expect(MODAL_SIZE_CLASSES.full).toBe("sm:max-w-[95vw]");
  });

  it("resolves size classes and defaults to md", () => {
    expect(getModalSizeClass("sm")).toBe("sm:max-w-md");
    expect(getModalSizeClass("md")).toBe("sm:max-w-xl");
    expect(getModalSizeClass("lg")).toBe("sm:max-w-3xl");
    expect(getModalSizeClass("xl")).toBe("sm:max-w-5xl");
    expect(getModalSizeClass("2xl")).toBe("sm:max-w-6xl");
    expect(getModalSizeClass("full")).toBe("sm:max-w-[95vw]");
    expect(getModalSizeClass(undefined)).toBe("sm:max-w-xl");
  });

  it("coordinates LIFO modal stack so only the top-most modal responds to Escape", () => {
    resetOpenModalStack();
    const unregisterShell = registerOpenModal("modal-shell-1");
    expect(getOpenModalStack()).toEqual(["modal-shell-1"]);
    expect(isTopMostModal("modal-shell-1")).toBe(true);

    const unregisterConfirm = registerOpenModal("confirm-modal-2");
    expect(getOpenModalStack()).toEqual(["modal-shell-1", "confirm-modal-2"]);
    expect(isTopMostModal("modal-shell-1")).toBe(false);
    expect(isTopMostModal("confirm-modal-2")).toBe(true);

    unregisterConfirm();
    expect(getOpenModalStack()).toEqual(["modal-shell-1"]);
    expect(isTopMostModal("modal-shell-1")).toBe(true);

    unregisterShell();
    expect(getOpenModalStack()).toEqual([]);
    expect(isTopMostModal("modal-shell-1")).toBe(false);
  });
});

describe("theme-presets & WCAG contrast engine", () => {
  it("validates 3-digit and 6-digit hex colors and rejects invalid strings", () => {
    expect(isValidHexColor("#2563eb")).toBe(true);
    expect(isValidHexColor("#abc")).toBe(true);
    expect(isValidHexColor("not-a-color")).toBe(false);
    expect(isValidHexColor("#invalid")).toBe(false);
    expect(isValidHexColor("#12345")).toBe(false);
    expect(isValidHexColor("#123456; color: red")).toBe(false);
    expect(isValidHexColor(null)).toBe(false);
    expect(isValidHexColor(undefined)).toBe(false);
  });

  it("guarantees WCAG AA minimum contrast ratio (>= 4.5:1) for all presets", () => {
    expect(getLuminance("#000000")).toBeCloseTo(0, 3);
    expect(getLuminance("#ffffff")).toBeCloseTo(1, 3);
    expect(getContrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 1);

    const presetKeys = Object.keys(THEME_PRESETS) as ThemePaletteId[];
    for (const key of presetKeys) {
      if (key === "CUSTOM") continue;
      const preset = THEME_PRESETS[key];
      const primaryText = getContrastTextColor(preset.primary);
      const sidebarText = getContrastTextColor(preset.sidebar);
      expect(getContrastRatio(preset.primary, primaryText)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(preset.sidebar, sidebarText)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("resolves NAVY default and built-in presets", () => {
    const defaultTheme = resolveCompanyTheme(undefined);
    expect(defaultTheme.activePalette).toBe("NAVY");
    expect(defaultTheme.primary).toBe(THEME_PRESETS.NAVY.primary);
    expect(defaultTheme.sidebar).toBe(THEME_PRESETS.NAVY.sidebar);
    expect(defaultTheme.cssVariables["--brand-primary"]).toBe(THEME_PRESETS.NAVY.primary);
    expect(defaultTheme.cssVariables["--brand-sidebar"]).toBe(THEME_PRESETS.NAVY.sidebar);

    const emeraldTheme = resolveCompanyTheme({ themePalette: "EMERALD" });
    expect(emeraldTheme.activePalette).toBe("EMERALD");
    expect(emeraldTheme.primary).toBe(THEME_PRESETS.EMERALD.primary);
    expect(emeraldTheme.sidebar).toBe(THEME_PRESETS.EMERALD.sidebar);
  });

  it("resolves CUSTOM hex colors safely and falls back to NAVY on invalid hex", () => {
    const customTheme = resolveCompanyTheme({
      themePalette: "CUSTOM",
      customPrimaryColor: "#7c3aed",
      customSidebarColor: "#1e1035",
    });
    expect(customTheme.activePalette).toBe("CUSTOM");
    expect(customTheme.primary).toBe("#7c3aed");
    expect(customTheme.sidebar).toBe("#1e1035");
    expect(customTheme.sidebarText).toBe("#ffffff");

    const unsafeTheme = resolveCompanyTheme({
      themePalette: "CUSTOM",
      customPrimaryColor: "javascript:alert(1)",
      customSidebarColor: "#badhex",
    });
    expect(unsafeTheme.primary).toBe(THEME_PRESETS.NAVY.primary);
    expect(unsafeTheme.sidebar).toBe(THEME_PRESETS.NAVY.sidebar);
  });
});

describe("phone-utils normalization & formatting", () => {
  it("normalizes Indonesian phone numbers cleanly", () => {
    expect(normalizePhoneNumber("081234567890")).toBe("+62 812-3456-7890");
    expect(normalizePhoneNumber("+6281234567890")).toBe("+62 812-3456-7890");
    expect(normalizePhoneNumber("6281234567890")).toBe("+62 812-3456-7890");
    expect(normalizePhoneNumber("+62 0812-3456-7890")).toBe("+62 812-3456-7890");
    expect(normalizePhoneNumber("")).toBe("");
    expect(normalizePhoneNumber(null)).toBe("");
  });

  it("parses and formats international and Indonesian numbers", () => {
    expect(parsePhoneNumber("+65 81234567")).toEqual({
      countryCode: "+65",
      nationalDigits: "81234567",
    });
    expect(formatNationalDigits("81234567890")).toBe("812-3456-7890");
    expect(formatPhoneNumber("081234567890")).toBe("+62 812-3456-7890");
    expect(formatPhoneNumber("")).toBe("-");
    expect(COUNTRY_CODES.some((c) => c.code === "+62" && c.iso === "ID")).toBe(true);
  });
});

describe("Zero Unicode emoji audit", () => {
  it("contains zero Unicode emoji characters in src/components/ and src/app/", () => {
    const projectRoot = process.cwd();
    const files = [
      ...collectSourceFiles(path.join(projectRoot, "src", "components")),
      ...collectSourceFiles(path.join(projectRoot, "src", "app")),
    ];

    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, "utf8");
      const lines = content.split("\n");
      lines.forEach((line, idx) => {
        if (EMOJI_REGEX.test(line)) {
          violations.push(`${path.relative(projectRoot, filePath)}:${idx + 1}`);
        }
      });
    }

    expect(violations).toEqual([]);
  });
});

describe("Sidebar navigation standard", () => {
  const sidebarPath = path.join(
    process.cwd(),
    "src",
    "components",
    "layout",
    "Sidebar.tsx"
  );
  const sidebarSource = fs.readFileSync(sidebarPath, "utf8");
  const navBlockMatch = sidebarSource.match(
    /export const SIDEBAR_NAV_ITEMS[\s\S]*?=\s*\[([\s\S]*?)\]\s*as const;/
  );
  const navEntries = Array.from(
    (navBlockMatch?.[1] ?? "").matchAll(
      /label:\s*"([^"]+)"[\s\S]*?href:\s*"([^"]+)"[\s\S]*?permissionCode:\s*"([^"]+)"/g
    )
  ).map((m) => ({
    label: m[1],
    href: m[2],
    permissionCode: m[3],
  }));

  it("places Invoicing PO (/invoicing) and Pencairan Project (/disbursements) as standalone consecutive items", () => {
    const invoicingIdx = navEntries.findIndex(
      (item) => item.href === "/invoicing"
    );
    const disbursementsIdx = navEntries.findIndex(
      (item) => item.href === "/disbursements"
    );

    expect(invoicingIdx).toBeGreaterThanOrEqual(0);
    expect(disbursementsIdx).toBe(invoicingIdx + 1);
    expect(navEntries[invoicingIdx]?.label).toBe("Invoicing PO");
    expect(navEntries[disbursementsIdx]?.label).toBe("Pencairan Project");
    expect(sidebarSource.includes("Pencairan Lumpsum")).toBe(false);
    expect(sidebarSource).toContain("hasPermission(item.permissionCode)");
  });

  it("maps all 16 expected routes to RBAC permission codes", () => {
    const expectedRoutes: Array<[string, string]> = [
      ["/", "dashboard.read"],
      ["/projects", "projects.read"],
      ["/approvals", "approvals.read"],
      ["/invoicing", "invoicing.read"],
      ["/disbursements", "disbursements.read"],
      ["/documents", "documents.read"],
      ["/document-generator", "document_generator.read"],
      ["/journal", "journal.read"],
      ["/accounts", "accounts.read"],
      ["/petty-cash", "petty_cash.read"],
      ["/reports", "reports.read"],
      ["/master", "master.read"],
      ["/company", "company.read"],
      ["/users", "users.read"],
      ["/roles", "roles.read"],
      ["/settings", "settings.read"],
    ];

    expect(navEntries).toHaveLength(16);
    for (const [href, permissionCode] of expectedRoutes) {
      const found = navEntries.find((item) => item.href === href);
      expect(found).toBeDefined();
      expect(found?.permissionCode).toBe(permissionCode);
    }
  });
});
