"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { cn } from "./cn";
import { Button } from "./button";
import { control, describedBy, FieldShell } from "./form";
import {
  canCreateComboboxOption,
  filterComboboxOptions,
  type ComboboxOption,
} from "./combobox-logic";

export type { ComboboxOption } from "./combobox-logic";

const MAX_SHOWN = 60;

export interface ComboboxProps {
  options: readonly ComboboxOption[];
  value: string;
  onValueChange: (value: string) => void;
  /** Tambah master data baru langsung dari dialog pilihan; `{ error }` ditampilkan inline. */
  onCreate?: (
    label: string,
  ) => ComboboxOption | { error: string } | Promise<ComboboxOption | { error: string }>;
  label?: string;
  hint?: string;
  error?: string;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  dialogTitle?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  wrapperClassName?: string;
}

/**
 * Pilihan dengan pencarian multi-kata dan tombol "+ Tambah" di tempat untuk master data dinamis.
 * Daftar dibuka dalam `<dialog>` (lembar bawah di HP) agar tidak terpotong wadah scroll.
 */
export function Combobox({
  options,
  value,
  onValueChange,
  onCreate,
  label,
  hint,
  error,
  placeholder = "Pilih...",
  searchPlaceholder = "Ketik untuk mencari...",
  emptyText = "Tidak ditemukan.",
  dialogTitle,
  id,
  name,
  required,
  disabled,
  clearable = true,
  wrapperClassName,
}: ComboboxProps) {
  const auto = useId();
  const fid = id ?? auto;
  const listId = `${fid}-list`;
  const titleText = dialogTitle ?? label ?? "Pilih data";

  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState("");
  const [missing, setMissing] = useState(false);
  const [created, setCreated] = useState<ComboboxOption | null>(null);

  const selected =
    options.find((o) => o.value === value) ??
    (created && created.value === value ? created : undefined);

  const { items: shown, total } = filterComboboxOptions(options, query, MAX_SHOWN);
  const trimmed = query.trim();
  const canCreate = canCreateComboboxOption(options, query, Boolean(onCreate));
  const rowCount = shown.length + (canCreate ? 1 : 0);
  const current = rowCount > 0 ? Math.min(active, rowCount - 1) : -1;
  const rowId = (i: number) => `${listId}-${i}`;

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (open) {
      if (!d.open) d.showModal();
      searchRef.current?.focus();
    } else if (d.open) {
      d.close();
    }
  }, [open]);

  useEffect(() => {
    if (open && current >= 0) {
      document.getElementById(rowId(current))?.scrollIntoView({ block: "nearest" });
    }
  });

  const openPicker = () => {
    if (disabled) return;
    setQuery("");
    setCreateError("");
    const idx = options.slice(0, MAX_SHOWN).findIndex((o) => o.value === value);
    setActive(Math.max(0, idx));
    setOpen(true);
  };

  const closePicker = () => {
    setOpen(false);
  };

  const pick = (opt: ComboboxOption) => {
    if (opt.disabled) return;
    onValueChange(opt.value);
    setMissing(false);
    setOpen(false);
  };

  const handleCreate = async () => {
    if (!onCreate || busy || !trimmed) return;
    setBusy(true);
    setCreateError("");
    try {
      const result = await onCreate(trimmed);
      if (result && "error" in result && typeof result.error === "string") {
        setCreateError(result.error);
        return;
      }
      const opt = result as ComboboxOption;
      setCreated(opt);
      pick(opt);
    } catch {
      setCreateError("Gagal menambah. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  const onSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (rowCount > 0) {
        setActive((prev) => (prev + (e.key === "ArrowDown" ? 1 : rowCount - 1)) % rowCount);
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (current < 0) return;
      if (current < shown.length) pick(shown[current]);
      else void handleCreate();
    }
  };

  const shownError = error ?? (missing && !value ? "Pilih dulu." : undefined);

  return (
    <FieldShell
      id={fid}
      label={label}
      hint={hint}
      error={shownError}
      required={required}
      className={wrapperClassName}
    >
      <div className="relative">
        <div className="flex gap-1.5">
          <button
            ref={triggerRef}
            id={fid}
            type="button"
            disabled={disabled}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-invalid={shownError ? true : undefined}
            aria-describedby={describedBy(fid, { hint, error: shownError })}
            onClick={openPicker}
            className={cn(
              control,
              "flex items-center justify-between gap-2 text-left",
              !selected && "text-ink-subtle",
            )}
          >
            <span className="min-w-0 truncate">{selected?.label ?? placeholder}</span>
            <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle" />
          </button>
          {clearable && selected && !disabled && (
            <Button
              variant="ghost"
              aria-label="Hapus pilihan"
              className="shrink-0 px-3"
              onClick={() => onValueChange("")}
            >
              <X aria-hidden className="h-4 w-4" />
            </Button>
          )}
        </div>

        {/* Input tersembunyi agar form HTML native ikut mengirim nilai dan mengecek required. */}
        <input
          tabIndex={-1}
          aria-hidden
          name={name}
          value={value}
          required={required}
          disabled={disabled}
          onChange={() => {}}
          onInvalid={(e) => {
            e.preventDefault();
            setMissing(true);
            if (e.currentTarget.form?.querySelector(":invalid") === e.currentTarget) {
              triggerRef.current?.focus();
            }
          }}
          className="pointer-events-none absolute bottom-0 left-0 h-px w-px opacity-0"
        />

        <dialog
          ref={dialogRef}
          aria-label={titleText}
          onCancel={(e) => {
            e.preventDefault();
            closePicker();
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) closePicker();
          }}
          className="nw-anim-up m-0 mt-auto max-h-[85dvh] w-full max-w-none rounded-t-modal border-[1.5px] border-line-strong bg-canvas p-0 text-ink shadow-pop backdrop:bg-ink/40 sm:m-auto sm:max-w-md sm:rounded-modal"
        >
          <div className="flex items-center justify-between gap-3 border-b-[1.5px] border-line-strong px-4 py-3">
            <h2 className="min-w-0 truncate text-base font-bold text-ink">{titleText}</h2>
            <Button
              variant="ghost"
              aria-label="Tutup pilihan"
              className="shrink-0 px-2.5"
              onClick={closePicker}
            >
              <X aria-hidden className="h-4 w-4" />
            </Button>
          </div>

          <div className="p-4">
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
              />
              <input
                ref={searchRef}
                type="search"
                role="combobox"
                aria-label="Cari pilihan"
                aria-expanded={open}
                aria-controls={listId}
                aria-activedescendant={current >= 0 ? rowId(current) : undefined}
                enterKeyHint="done"
                placeholder={searchPlaceholder}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                  setCreateError("");
                }}
                onKeyDown={onSearchKeyDown}
                className={cn(control, "pl-10 [&::-webkit-search-cancel-button]:hidden")}
              />
            </div>

            <div className="mt-3 max-h-[45dvh] overflow-y-auto sm:max-h-72">
              <div role="listbox" id={listId} aria-label={titleText} className="space-y-1">
                {shown.map((o, i) => {
                  const isSelected = o.value === value;
                  const isActive = i === current;
                  return (
                    <button
                      key={o.value}
                      id={rowId(i)}
                      type="button"
                      role="option"
                      disabled={o.disabled}
                      aria-selected={isSelected}
                      onClick={() => pick(o)}
                      className={cn(
                        "flex min-h-11 w-full items-center gap-2 rounded-control px-3 py-2 text-left text-sm transition-colors hover:bg-soft disabled:pointer-events-none disabled:opacity-50",
                        isActive && "bg-soft",
                        isSelected && "bg-accent-soft font-semibold text-ink",
                      )}
                    >
                      <span className="min-w-0 flex-1 break-words">
                        <span className="block">{o.label}</span>
                        {o.sublabel && (
                          <span className="block text-xs font-normal text-ink-muted">
                            {o.sublabel}
                          </span>
                        )}
                      </span>
                      {isSelected && <Check aria-hidden className="h-4 w-4 shrink-0 text-accent-strong" />}
                    </button>
                  );
                })}
              </div>

              {total === 0 && (
                <p className="px-3 py-4 text-center text-sm text-ink-muted">{emptyText}</p>
              )}
              {total > MAX_SHOWN && (
                <p className="px-3 py-2 text-xs text-ink-muted">
                  Menampilkan {MAX_SHOWN} dari {total}. Ketik untuk mempersempit.
                </p>
              )}
            </div>

            {canCreate && (
              <Button
                id={rowId(shown.length)}
                variant="secondary"
                className={cn("mt-3 w-full", current === shown.length && "bg-soft")}
                loading={busy}
                leftIcon={<Plus className="h-4 w-4" />}
                onClick={() => void handleCreate()}
              >
                <span className="truncate">Tambah &ldquo;{trimmed}&rdquo;</span>
              </Button>
            )}

            {createError && (
              <p role="alert" className="mt-2 text-xs font-medium text-danger">
                {createError}
              </p>
            )}
          </div>
        </dialog>
      </div>
    </FieldShell>
  );
}

export const SearchableSelect = Combobox;
