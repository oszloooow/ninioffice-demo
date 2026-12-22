"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { flushSync } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "./cn";
import { formatAngka } from "./format";
import { parseDecimal, parseMoney, sanitizeNumberTyping, toggleSign } from "./input-rules";

export const control =
  "block w-full min-w-0 max-w-full box-border min-h-11 rounded-control border-[1.5px] border-line-strong bg-surface px-4 py-2.5 text-base text-ink placeholder:text-ink-subtle transition-shadow md:text-sm focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/20 disabled:bg-canvas disabled:text-ink-subtle aria-[invalid=true]:border-danger aria-[invalid=true]:ring-danger/15";

interface FieldMeta {
  label?: string;
  hint?: string;
  error?: string;
}

export function FieldShell({
  id,
  label,
  hint,
  error,
  required,
  className,
  children,
}: FieldMeta & {
  id: string;
  required?: boolean;
  className?: string;
  children: ReactNode;
}) {
  // Anak selalu di posisi kedua, sama dengan bentuk berlabel di bawah. Kalau posisinya bergeser saat
  // error pertama muncul, React memasang ulang isian: fokus dan setCustomValidity hilang.
  if (!label && !hint && !error)
    return (
      <div className={className}>
        {null}
        {children}
        {null}
      </div>
    );
  return (
    <div className={cn("min-w-0", className)}>
      {label && (
        <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
          {label}
          {required && <span className="ml-0.5 text-danger" aria-hidden>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-msg`} role="alert" className="mt-1.5 text-xs font-medium text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-msg`} className="mt-1.5 text-xs text-ink-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function describedBy(id: string, meta: FieldMeta) {
  return meta.error || meta.hint ? `${id}-msg` : undefined;
}

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size">,
    FieldMeta {
  wrapperClassName?: string;
  unstyled?: boolean;
  ref?: Ref<HTMLInputElement>;
}

export function Input({
  label,
  hint,
  error,
  wrapperClassName,
  className,
  id,
  required,
  unstyled,
  ...props
}: InputProps) {
  const auto = useId();
  const fid = id ?? auto;
  if (unstyled) {
    return (
      <input
        id={fid}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fid, { hint, error })}
        className={className}
        {...props}
      />
    );
  }
  return (
    <FieldShell
      id={fid}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <input
        id={fid}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fid, { hint, error })}
        className={cn(control, props.type === "date" && "appearance-none", className)}
        {...props}
      />
    </FieldShell>
  );
}

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    FieldMeta {
  wrapperClassName?: string;
}

export function Textarea({
  label,
  hint,
  error,
  wrapperClassName,
  className,
  id,
  required,
  rows = 4,
  ...props
}: TextareaProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell
      id={fid}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <textarea
        id={fid}
        rows={rows}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(fid, { hint, error })}
        className={cn(control, "resize-y", className)}
        {...props}
      />
    </FieldShell>
  );
}

export interface SelectProps
  extends SelectHTMLAttributes<HTMLSelectElement>,
    FieldMeta {
  wrapperClassName?: string;
}

export function Select({
  label,
  hint,
  error,
  wrapperClassName,
  className,
  id,
  required,
  children,
  ...props
}: SelectProps) {
  const auto = useId();
  const fid = id ?? auto;
  return (
    <FieldShell
      id={fid}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative">
        <select
          id={fid}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fid, { hint, error })}
          className={cn(control, "appearance-none pr-10", className)}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
        />
      </div>
    </FieldShell>
  );
}

interface NumberFieldProps extends FieldMeta {
  value: number | null;
  onValueChange: (value: number | null) => void;
  id?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  wrapperClassName?: string;
}

/**
 * Angka polos saat fokus, format id-ID saat blur. Fokus memilih semua angka, jadi ketikan baru
 * mengganti nilai lama, bukan menyambungnya; ketukan berikutnya menaruh kursor. Selama fokus, ketikan disimpan
 * apa adanya supaya koma tidak hilang sebelum angka di belakangnya diketik.
 * Nilai negatif dari induk tidak pernah dibalik diam-diam jadi positif saat diedit, walau
 * `allowNegative` mati. Dengan `allowNegative`, tombol ± tampil (papan angka iPhone tanpa minus).
 */
function NumberField({
  value,
  onValueChange,
  label,
  hint,
  error,
  id,
  required,
  wrapperClassName,
  parse,
  plain,
  format,
  allowNegative,
  prefix,
  className,
  disabled,
  ...props
}: NumberFieldProps & {
  parse: (raw: string, allowNegative: boolean) => number | null;
  plain: (value: number) => string;
  format: (value: number) => string;
  allowNegative?: boolean;
  prefix?: ReactNode;
  className?: string;
  inputMode: "numeric" | "decimal";
}) {
  const auto = useId();
  const fid = id ?? auto;
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  /** Ketukan yang sedang memberi fokus: mouseup-nya ditahan supaya pilihan semua tidak batal. */
  const focusing = useRef(false);
  /** Seleksi saat jendela ditinggal; isian tetap elemen aktif, jadi dipulihkan saat kembali. */
  const away = useRef<[number, number] | null>(null);
  // Minus boleh diketik bila diizinkan, atau bila nilainya memang sudah negatif.
  const negative = Boolean(allowNegative) || (value !== null && value < 0);
  const read = (raw: string) => parse(raw, negative);

  let shown = "";
  // Ketikan dipakai hanya selama masih cocok dengan nilai dari induk.
  if (focused && draft !== null && read(draft) === value) shown = draft;
  else if (value !== null) shown = focused ? plain(value) : format(value);

  // Teks yang ditulis ulang (karakter dibuang, format berganti) memindahkan kursor ke akhir;
  // kembalikan ke posisi yang dicatat.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (caret.current === null || !el || document.activeElement !== el) return;
    const at = Math.min(caret.current, el.value.length);
    caret.current = null;
    el.setSelectionRange(at, at);
  });

  function edit(next: string, at: number) {
    caret.current = at;
    setDraft(next);
    onValueChange(read(next));
  }

  return (
    <FieldShell
      id={fid}
      label={label}
      hint={hint}
      error={error}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative">
        {prefix}
        <input
          ref={inputRef}
          id={fid}
          autoComplete="off"
          required={required}
          disabled={disabled}
          value={shown}
          onPointerDown={(e) => {
            focusing.current = document.activeElement !== e.currentTarget;
          }}
          onMouseUp={(e) => {
            if (focusing.current) e.preventDefault();
            focusing.current = false;
          }}
          onFocus={(e) => {
            const el = e.currentTarget;
            const back = away.current;
            away.current = null;
            flushSync(() => setFocused(true));
            if (back) el.setSelectionRange(...back);
            else el.select();
          }}
          onBlur={(e) => {
            const el = e.currentTarget;
            away.current =
              document.activeElement === el ? [el.selectionStart ?? 0, el.selectionEnd ?? 0] : null;
            focusing.current = false;
            setFocused(false);
            setDraft(null);
          }}
          onChange={(e) => {
            const el = e.target;
            const next = sanitizeNumberTyping(el.value, el.selectionStart ?? el.value.length, negative);
            // Karakter yang dibuang: tulis langsung ke DOM dengan kursor di tempatnya. Kalau
            // diserahkan ke React (state bisa sama), React menulis ulang nilai dan kursor ke akhir.
            if (next.text !== el.value) {
              el.value = next.text;
              el.setSelectionRange(next.caret, next.caret);
            }
            edit(next.text, next.caret);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(fid, { hint, error })}
          className={cn(control, "tabular-nums", allowNegative && "pr-12", className)}
          {...props}
        />
        {allowNegative && (
          <button
            type="button"
            aria-label="Ubah tanda plus/minus"
            title="Ubah tanda plus/minus"
            disabled={disabled}
            // Fokus tetap di isian, jadi papan ketik HP tidak tertutup.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => {
              const el = inputRef.current;
              const current = focused ? shown : value !== null ? plain(value) : "";
              const next = toggleSign(current);
              // Fokus dulu, supaya kursor bisa ditaruh di akhir sesudah teks baru tergambar.
              el?.focus();
              edit(next, next.length);
            }}
            className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-control text-base font-bold text-ink-muted hover:text-ink disabled:opacity-50"
          >
            ±
          </button>
        )}
      </div>
    </FieldShell>
  );
}

export interface MoneyInputProps extends NumberFieldProps {
  allowNegative?: boolean;
}

/** Input nominal Rupiah: tampil 1.500.000, nilai tersimpan angka bulat. */
export function MoneyInput({ allowNegative, placeholder = "0", ...props }: MoneyInputProps) {
  return (
    <NumberField
      {...props}
      placeholder={placeholder}
      inputMode="numeric"
      allowNegative={allowNegative}
      parse={(raw, negative) => parseMoney(raw, { allowNegative: negative })}
      plain={(v) => String(Math.round(v))}
      format={(v) => formatAngka(Math.round(v))}
      className="pl-11"
      prefix={
        <span
          aria-hidden
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-subtle"
        >
          Rp
        </span>
      }
    />
  );
}

// Tampilan blur dibulatkan 6 angka; saat diedit semua angka ditampilkan, jadi menyunting
// angka lain tidak ikut membulatkan nilai yang tersimpan.
const desimal = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 6 });
const desimalPolos = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 20,
  useGrouping: false,
});

export interface DecimalInputProps extends NumberFieldProps {
  allowNegative?: boolean;
}

/** Input jumlah berkoma (kg, meter, jam): tampil 1.234,5. */
export function DecimalInput({ allowNegative, ...props }: DecimalInputProps) {
  return (
    <NumberField
      {...props}
      inputMode="decimal"
      allowNegative={allowNegative}
      parse={(raw, negative) => parseDecimal(raw, { allowNegative: negative })}
      plain={(v) => desimalPolos.format(v)}
      format={(v) => desimal.format(v)}
    />
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = "Cari...",
  className,
  "aria-label": ariaLabel = "Cari",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div className={cn("relative min-w-0", className)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={cn(control, "pl-10 pr-11 [&::-webkit-search-cancel-button]:hidden")}
      />
      {value && (
        <button
          type="button"
          aria-label="Hapus pencarian"
          onClick={() => onChange("")}
          className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-control text-ink-subtle hover:text-ink"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Checkbox({
  label,
  className,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode }) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium text-ink",
        className,
      )}
    >
      {/* Kotak digambar sendiri: kotak bawaan browser tidak bisa diberi garis tinta 1,5px. */}
      <span className="relative inline-flex h-5 w-5 shrink-0">
        <input
          type="checkbox"
          className="peer h-5 w-5 appearance-none rounded-control border-[1.5px] border-line-strong bg-surface checked:bg-accent-strong disabled:opacity-50 aria-[invalid=true]:border-danger"
          {...props}
        />
        <Check
          aria-hidden
          strokeWidth={3}
          className="pointer-events-none absolute inset-0 m-auto hidden h-3.5 w-3.5 text-on-accent peer-checked:block"
        />
      </span>
      <span className="min-w-0">{label}</span>
    </label>
  );
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}) {
  const [focus, setFocus] = useState(false);
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{label}</p>
        {description && <p className="text-xs text-ink-subtle">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={typeof label === "string" ? label : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        className={cn(
          "relative h-7 w-12 shrink-0 rounded-full border-[1.5px] border-line-strong transition-colors disabled:opacity-50",
          checked ? "bg-accent-strong" : "bg-soft",
          focus && "ring-4 ring-accent/20",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 h-5 w-5 -translate-y-1/2 rounded-full border-[1.5px] border-line-strong bg-surface transition-[left] duration-200",
            checked ? "left-[calc(100%-22px)]" : "left-0.5",
          )}
        />
      </button>
    </div>
  );
}
