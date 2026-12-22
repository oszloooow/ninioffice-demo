export interface CountryCode {
  code: string;
  iso: string;
  flag: string;
  name: string;
}

export const COUNTRY_CODES: CountryCode[] = [
  { code: "+62", iso: "ID", flag: "[ID]", name: "Indonesia" },
  { code: "+65", iso: "SG", flag: "[SG]", name: "Singapura" },
  { code: "+60", iso: "MY", flag: "[MY]", name: "Malaysia" },
  { code: "+1", iso: "US", flag: "[US]", name: "Amerika Serikat" },
  { code: "+81", iso: "JP", flag: "[JP]", name: "Jepang" },
  { code: "+86", iso: "CN", flag: "[CN]", name: "Tiongkok" },
  { code: "+82", iso: "KR", flag: "[KR]", name: "Korea Selatan" },
  { code: "+61", iso: "AU", flag: "[AU]", name: "Australia" },
  { code: "+44", iso: "GB", flag: "[GB]", name: "Inggris" },
  { code: "+49", iso: "DE", flag: "[DE]", name: "Jerman" },
  { code: "+966", iso: "SA", flag: "[SA]", name: "Arab Saudi" },
  { code: "+971", iso: "AE", flag: "[AE]", name: "Uni Emirat Arab" },
  { code: "+91", iso: "IN", flag: "[IN]", name: "India" },
  { code: "+84", iso: "VN", flag: "[VN]", name: "Vietnam" },
  { code: "+66", iso: "TH", flag: "[TH]", name: "Thailand" },
  { code: "+63", iso: "PH", flag: "[PH]", name: "Filipina" },
  { code: "+31", iso: "NL", flag: "[NL]", name: "Belanda" },
  { code: "+33", iso: "FR", flag: "[FR]", name: "Prancis" },
  { code: "+39", iso: "IT", flag: "[IT]", name: "Italia" },
  { code: "+41", iso: "CH", flag: "[CH]", name: "Swiss" },
  { code: "+886", iso: "TW", flag: "[TW]", name: "Taiwan" },
  { code: "+852", iso: "HK", flag: "[HK]", name: "Hong Kong" },
];

/**
 * Parses any phone string into its country code and national digits.
 */
export function parsePhoneNumber(rawPhone?: string | null): {
  countryCode: string;
  nationalDigits: string;
} {
  if (!rawPhone || typeof rawPhone !== "string") {
    return { countryCode: "+62", nationalDigits: "" };
  }

  const clean = rawPhone.trim();
  if (!clean) return { countryCode: "+62", nationalDigits: "" };

  // Sort country codes by descending length to match +966 before +91, +886 before +86
  const sorted = [...COUNTRY_CODES].sort(
    (a, b) => b.code.length - a.code.length
  );

  for (const item of sorted) {
    if (clean.startsWith(item.code)) {
      const rest = clean.slice(item.code.length).replace(/\D/g, "");
      return {
        countryCode: item.code,
        nationalDigits: rest.replace(/^0+/, ""),
      };
    }
  }

  for (const item of sorted) {
    const rawDigits = item.code.replace("+", "");
    if (clean.startsWith(rawDigits) && clean.length > rawDigits.length + 5) {
      const rest = clean.slice(rawDigits.length).replace(/\D/g, "");
      return {
        countryCode: item.code,
        nationalDigits: rest.replace(/^0+/, ""),
      };
    }
  }

  const allDigits = clean.replace(/\D/g, "");
  if (allDigits.startsWith("0")) {
    return {
      countryCode: "+62",
      nationalDigits: allDigits.replace(/^0+/, ""),
    };
  }

  return { countryCode: "+62", nationalDigits: allDigits };
}

/**
 * Formats national digits into readable hyphen-separated groups.
 */
export function formatNationalDigits(digits: string): string {
  const d = digits.replace(/\D/g, "");
  if (!d) return "";

  if (d.startsWith("8")) {
    if (d.length <= 3) return d;
    if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
    if (d.length <= 11) return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 11)}-${d.slice(11)}`;
  }

  if (d.length <= 4) return d;
  if (d.length <= 8) return `${d.slice(0, 4)}-${d.slice(4)}`;
  if (d.length <= 12) return `${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 8)}-${d.slice(8, 12)}-${d.slice(12)}`;
}

/**
 * Normalizes a phone string into canonical `+XX XXX-XXXX-XXXX` format, or returns `""` if empty.
 */
export function normalizePhoneNumber(rawPhone?: string | null): string {
  if (!rawPhone || !rawPhone.trim()) return "";

  const { countryCode, nationalDigits } = parsePhoneNumber(rawPhone);
  if (!nationalDigits) return "";

  return `${countryCode} ${formatNationalDigits(nationalDigits)}`;
}

/**
 * Full phone formatter for UI display. Returns `"+62 812-3456-7890"` or `"-"` if empty.
 */
export function formatPhoneNumber(rawPhone?: string | null): string {
  if (!rawPhone || !rawPhone.trim()) return "-";

  const { countryCode, nationalDigits } = parsePhoneNumber(rawPhone);
  if (!nationalDigits) return rawPhone.trim();

  const formattedNational = formatNationalDigits(nationalDigits);
  return `${countryCode} ${formattedNational}`;
}
