export type ClassValue = string | number | false | null | undefined | ClassValue[];

/**
 * Gabungkan class. Tidak menyelesaikan konflik utilitas Tailwind,
 * jadi jangan menimpa class yang sama dari luar (mis. h-11 dan h-9).
 */
export function cn(...values: ClassValue[]): string {
  const out: string[] = [];
  const walk = (v: ClassValue) => {
    if (v === 0) {
      out.push("0");
      return;
    }
    if (!v) return;
    if (Array.isArray(v)) v.forEach(walk);
    else out.push(String(v));
  };
  values.forEach(walk);
  return out.join(" ");
}
