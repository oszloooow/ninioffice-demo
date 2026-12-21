"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "./cn";
import { DIALOG_EVENT } from "./overlay";

type Tone = "success" | "danger" | "warning" | "info";

interface ToastItem {
  id: number;
  title: string;
  description?: string;
  tone: Tone;
  action?: ToastAction;
}

export interface ToastAction {
  label: string;
  onClick(): void;
}

interface ToastApi {
  toast: (t: { title: string; description?: string; tone?: Tone; action?: ToastAction }) => void;
}

/** Pintasan papan ketik ke toast terbaru: Alt+T (Option+T di Mac; dicocokkan lewat kode tombol). */
const TOAST_HOTKEY_CODE = "KeyT";

/** Berhasil hilang sendiri; gagal tetap sampai ditutup. */
const AUTO_HIDE_MS = 4000;
const MAX_TOASTS = 3;

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast harus dipakai di dalam <ToastProvider>");
  return ctx;
}

const toneUi = {
  success: { Icon: CheckCircle2, cls: "text-success" },
  danger: { Icon: XCircle, cls: "text-danger" },
  warning: { Icon: AlertTriangle, cls: "text-warning" },
  info: { Icon: Info, cls: "text-info" },
} as const;

const noopSubscribe = () => () => {};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [dialogs, setDialogs] = useState<HTMLDialogElement[]>([]);
  const [announcement, setAnnouncement] = useState("");
  const nextId = useRef(1);
  const announceTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const itemsRef = useRef<ToastItem[]>([]);
  const timers = useRef(new Map<number, { timer: ReturnType<typeof setTimeout>; left: number; since: number }>());

  const commit = useCallback((next: ToastItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const clearTimer = useCallback((id: number) => {
    const t = timers.current.get(id);
    if (t) clearTimeout(t.timer);
    timers.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      commit(itemsRef.current.filter((x) => x.id !== id));
    },
    [clearTimer, commit],
  );

  const schedule = useCallback(
    (id: number, ms: number) => {
      clearTimer(id);
      timers.current.set(id, { timer: setTimeout(() => dismiss(id), ms), left: ms, since: Date.now() });
    },
    [clearTimer, dismiss],
  );
  const pause = useCallback(
    (id: number) => {
      const t = timers.current.get(id);
      if (!t) return;
      clearTimeout(t.timer);
      timers.current.set(id, { ...t, left: Math.max(500, t.left - (Date.now() - t.since)) });
    },
    [],
  );
  const resume = useCallback(
    (id: number) => {
      const t = timers.current.get(id);
      if (t) schedule(id, t.left);
    },
    [schedule],
  );

  useEffect(() => {
    const all = timers.current;
    return () => {
      clearTimeout(announceTimer.current);
      all.forEach((t) => clearTimeout(t.timer));
      all.clear();
    };
  }, []);

  const toast = useCallback<ToastApi["toast"]>(
    ({ title, description, tone = "success", action }) => {
      const id = nextId.current++;
      let next = [...itemsRef.current, { id, title, description, tone, action }];
      // Lewat batas: buang yang paling lama, tapi yang gagal dan yang beraksi dipertahankan selama bisa.
      while (next.length > MAX_TOASTS) {
        // Toast yang baru tidak pernah dibuang sendiri.
        const older = next.filter((x) => x.id !== id);
        const victim =
          older.find((x) => x.tone !== "danger" && !x.action) ??
          older.find((x) => x.tone !== "danger") ??
          older[0];
        clearTimer(victim.id);
        next = next.filter((x) => x !== victim);
      }
      commit(next);
      // Gagal dan toast beraksi (Urungkan) tetap sampai ditutup.
      if (tone !== "danger" && !action) schedule(id, AUTO_HIDE_MS);
      if (tone !== "danger") {
        // Kosongkan dulu supaya teks yang sama berturut-turut tetap diumumkan.
        const text = `${title}${description ? `. ${description}` : ""}`;
        setAnnouncement("");
        clearTimeout(announceTimer.current);
        announceTimer.current = setTimeout(() => setAnnouncement(text), 60);
      }
    },
    [clearTimer, commit, schedule],
  );

  // Dialog modal membuat semua yang di luarnya tidak bisa diklik. Wadah toast pindah
  // ke dalam dialog paling atas, jadi tetap terlihat dan bisa dipakai.
  useEffect(() => {
    function onDialog(e: Event) {
      const { el, open } = (e as CustomEvent<{ el: HTMLDialogElement; open: boolean }>).detail;
      setDialogs((prev) => [...prev.filter((d) => d !== el), ...(open ? [el] : [])]);
    }
    window.addEventListener(DIALOG_EVENT, onDialog);
    return () => window.removeEventListener(DIALOG_EVENT, onDialog);
  }, []);

  const api = useMemo(() => ({ toast }), [toast]);
  const live = dialogs.filter((d) => d.isConnected && d.open);
  // Server dan render hidrasi pertama tidak punya document: portal baru dipasang setelah mount,
  // kalau tidak HTML server dan klien berbeda (React #418).
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const host = mounted ? (live.at(-1) ?? document.body) : null;

  return (
    <ToastContext.Provider value={api}>
      {children}
      {host &&
        createPortal(
          <>
            {/* Satu live region tetap terpasang; isinya diganti, bukan role per toast. */}
            <div role="status" aria-live="polite" className="sr-only">
              {announcement}
            </div>
            {items.length > 0 && (
              <ToastLayer items={items} onDismiss={dismiss} onPause={pause} onResume={resume} />
            )}
          </>,
          host,
        )}
    </ToastContext.Provider>
  );
}

function ToastLayer({
  items,
  onDismiss,
  onPause,
  onResume,
}: {
  items: ToastItem[];
  onDismiss: (id: number) => void;
  onPause: (id: number) => void;
  onResume: (id: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // popover="manual" membawa wadah ke top layer, di atas dialog modal.
  useEffect(() => {
    const el = ref.current;
    // Dialog yang dilepas di render yang sama ikut membawa wadah ini: showPopover pada elemen lepas
    // melempar InvalidStateError. Wadahnya dipasang lagi begitu toast pindah ke host berikutnya.
    if (!el?.isConnected || typeof el.showPopover !== "function") return;
    if (!el.matches(":popover-open")) el.showPopover();
  }, []);

  // Alt+T: lompat ke toast terbaru (tombol aksinya atau Tutup) tanpa menelusuri seluruh halaman.
  // Escape menutup toast yang sedang difokus.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== TOAST_HOTKEY_CODE) return;
      const toasts = ref.current?.querySelectorAll<HTMLElement>("[data-toast]");
      const target = toasts?.[toasts.length - 1]?.querySelector<HTMLElement>("button");
      if (!target) return;
      e.preventDefault();
      target.focus();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div
      ref={ref}
      popover="manual"
      role="region"
      aria-label="Pemberitahuan (Alt+T)"
      className="pointer-events-none fixed inset-x-0 top-3 m-0 flex w-full flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 px-4 text-ink md:inset-x-auto md:left-auto md:right-4 md:top-4 md:w-96 md:max-w-[calc(100vw-2rem)] md:items-stretch md:px-0"
    >
      {items.map((t) => {
        const { Icon, cls } = toneUi[t.tone];
        return (
          <div
            key={t.id}
            data-toast
            role={t.tone === "danger" ? "alert" : undefined}
            onMouseEnter={() => onPause(t.id)}
            onMouseLeave={() => onResume(t.id)}
            onFocus={() => onPause(t.id)}
            onBlur={() => onResume(t.id)}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault(); // jangan ikut menutup dialog di bawahnya
              onDismiss(t.id);
            }}
            className="nw-anim-up pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-card border-[1.5px] border-line-strong bg-surface p-4 md:max-w-none"
          >
            <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", cls)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold text-ink">{t.title}</p>
              {t.description && (
                <p className="mt-0.5 break-words text-sm text-ink-muted">{t.description}</p>
              )}
              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    t.action!.onClick();
                    onDismiss(t.id);
                  }}
                  className="mt-1 flex min-h-11 items-center rounded-control text-sm font-bold text-accent-strong hover:underline"
                >
                  {t.action.label}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Tutup"
              className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-ink-subtle hover:bg-canvas hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
