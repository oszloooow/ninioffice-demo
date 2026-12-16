import { cn, formatRupiah } from "@/ui/niniworks";

type Level = "item" | "subtotal" | "total";

const levels: Record<Level, string> = {
  item: "pl-3 text-ink-muted",
  subtotal: "border-t border-line font-bold text-ink",
  total: "border-t-2 border-ink text-base font-extrabold text-ink",
};

const GRID = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 @xl:grid-cols-[minmax(0,1fr)_10rem_10rem]";

/** Satu baris laporan. Di wadah sempit angka pembanding turun ke bawah angka utama. */
export function StatementRow({
  label,
  value,
  compare,
  compareLabel,
  level = "item",
}: {
  label: string;
  value: number;
  compare?: number;
  compareLabel?: string;
  level?: Level;
}) {
  return (
    <div className={cn(GRID, "py-2 text-sm", levels[level])}>
      <span className="min-w-0 break-words">{label}</span>
      <span className="text-right tabular-nums">{formatRupiah(value)}</span>
      {compare !== undefined && (
        <span className="col-start-2 text-right text-xs font-medium tabular-nums text-ink-subtle @xl:col-start-3 @xl:text-sm">
          <span className="@xl:hidden">{compareLabel}: </span>
          {formatRupiah(compare)}
        </span>
      )}
    </div>
  );
}

export function StatementHead({ current, compare }: { current: string; compare: string }) {
  return (
    <div className={cn(GRID, "hidden pb-2 text-xs font-bold uppercase tracking-wide text-ink-subtle @xl:grid")}>
      <span />
      <span className="text-right">{current}</span>
      <span className="text-right">{compare}</span>
    </div>
  );
}

export function StatementSection({ title }: { title: string }) {
  return <p className="pb-1 pt-4 text-xs font-bold uppercase tracking-wide text-accent-strong">{title}</p>;
}

export function StatementFootnote() {
  return <p className="mt-4 text-xs text-ink-subtle">Contoh demo, mengacu pada PSAK 118. Belum laporan resmi.</p>;
}
