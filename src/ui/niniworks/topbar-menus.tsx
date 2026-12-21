"use client";

import { useId, useRef, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { Bell, ChevronDown, KeyRound, LogOut, UserRound } from "lucide-react";
import { cn } from "./cn";

export interface AppNotification {
  id: string;
  title: string;
  href?: string;
  read: boolean;
}

export interface AppAccount {
  name: string;
  role: string;
  onProfile?(): void;
  /** Kosongkan bila aplikasinya tidak memakai password sendiri (mis. masuk lewat Google). */
  onChangePassword?(): void;
  onLogout(): void;
}

/** Angka kecil di menu dan lonceng. Nol atau kosong tidak tampil. */
export function CountBadge({ count, className }: { count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        "inline-flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-accent-strong px-1 text-[10px] font-bold leading-none text-on-accent tabular-nums",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const trigger =
  "relative inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-control text-ink hover:bg-soft";

const row =
  "flex min-h-11 w-full items-center gap-3 rounded-control px-3 text-left text-sm font-semibold text-ink";

/*
 * Panel memakai atribut popover bawaan browser: tutup dengan Escape atau klik di luar
 * sudah ditangani. Tersembunyi secara bawaan dan hanya tampil lewat :popover-open, supaya
 * browser tanpa dukungan popover tidak menampilkan panelnya terus-menerus.
 */
function Menu({
  id,
  panel,
  label,
  button,
  children,
}: {
  id: string;
  panel: RefObject<HTMLDivElement | null>;
  label: string;
  button: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <button type="button" popoverTarget={id} aria-label={label} title={label} className={trigger}>
        {button}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        className="hidden [&:popover-open]:block fixed bottom-auto left-auto right-3 top-[3.75rem] m-0 max-h-[70dvh] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-card border-0 bg-surface p-1.5 text-ink shadow-pop md:right-6 md:top-[4.25rem]"
      >
        {children}
      </div>
    </>
  );
}

export function NotificationMenu({ items }: { items: AppNotification[] }) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const unread = items.filter((n) => !n.read).length;
  return (
    <Menu
      id={id}
      panel={panel}
      label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
      button={
        <>
          <Bell aria-hidden className="h-5 w-5" />
          <CountBadge count={unread} className="absolute right-0 top-0.5" />
        </>
      }
    >
      <p className="px-3 py-2 text-sm font-bold">Notifikasi</p>
      {items.length === 0 ? (
        <p className="px-3 pb-3 text-sm text-ink-muted">Belum ada notifikasi.</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {items.map((n) => {
            const content = (
              <>
                <span
                  aria-hidden
                  className={cn("h-2 w-2 shrink-0 rounded-full", !n.read && "bg-accent")}
                />
                <span className={cn("min-w-0 break-words py-2", n.read && "font-medium text-ink-muted")}>
                  {n.title}
                  {!n.read && <span className="sr-only"> (belum dibaca)</span>}
                </span>
              </>
            );
            return (
              <li key={n.id}>
                {n.href ? (
                  <Link
                    href={n.href}
                    onClick={() => panel.current?.hidePopover()}
                    className={cn(row, "hover:bg-soft")}
                  >
                    {content}
                  </Link>
                ) : (
                  <div className={row}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Menu>
  );
}

export function AccountMenu({ name, role, onProfile, onChangePassword, onLogout }: AppAccount) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
  const actions = [
    { label: "Profil", icon: UserRound, run: onProfile },
    { label: "Ganti password", icon: KeyRound, run: onChangePassword },
    { label: "Keluar", icon: LogOut, run: onLogout },
  ];
  return (
    <Menu
      id={id}
      panel={panel}
      label="Menu akun"
      button={
        <>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-bold text-accent-strong">
            {initials}
          </span>
          <ChevronDown aria-hidden className="mr-1 hidden h-4 w-4 sm:block" />
        </>
      }
    >
      <div className="border-b border-line px-3 py-2">
        <p className="truncate text-sm font-bold">{name}</p>
        <p className="truncate text-xs text-ink-muted">{role}</p>
      </div>
      {actions.map(
        ({ label, icon: Icon, run }) =>
          run && (
            <button
              key={label}
              type="button"
              onClick={() => {
                panel.current?.hidePopover();
                run();
              }}
              className={cn(row, "mt-1 hover:bg-soft")}
            >
              <Icon aria-hidden className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ),
      )}
    </Menu>
  );
}
