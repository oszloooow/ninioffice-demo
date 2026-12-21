import type { ReactNode } from "react";
import { cn } from "./cn";
import { Disclosure } from "./accordion";

/** Grid form: 1 kolom di HP, 2 kolom mulai layar kecil, 3 kolom jika diminta. */
export function FormGrid({
  columns = 2,
  className,
  children,
}: {
  columns?: 1 | 2 | 3;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid gap-4",
        columns === 2 && "sm:grid-cols-2",
        columns === 3 && "sm:grid-cols-2 lg:grid-cols-3",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Satu bagian form dalam kartu. `collapsible` membuatnya accordion,
 * cocok untuk form panjang agar halaman tidak terlalu panjang di HP.
 */
export function FormSection({
  title,
  description,
  collapsible = false,
  defaultOpen = true,
  children,
}: {
  title: string;
  description?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const header = (
    <div className="min-w-0">
      <h2 className="text-base font-bold text-ink">{title}</h2>
      {description && (
        <p className="mt-0.5 text-sm font-normal text-ink-muted">{description}</p>
      )}
    </div>
  );

  return (
    <section className="min-w-0 rounded-card border-[1.5px] border-line-strong bg-canvas p-4 sm:p-6">
      {collapsible ? (
        <Disclosure title={header} defaultOpen={defaultOpen}>
          <div className="pt-4">{children}</div>
        </Disclosure>
      ) : (
        <>
          <div className="mb-4">{header}</div>
          {children}
        </>
      )}
    </section>
  );
}

/** Baris tombol simpan/batal. Menempel di bawah layar saat form panjang. */
export function FormActions({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col-reverse gap-2 border-t-[1.5px] border-line-strong bg-canvas/95 px-4 py-3 backdrop-blur sm:flex-row sm:justify-end md:bottom-0 md:mx-0 md:rounded-card md:border-[1.5px] md:px-6",
        className,
      )}
    >
      {children}
    </div>
  );
}
