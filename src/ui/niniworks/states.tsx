import type { ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Button } from "./button";
import { copy } from "./copy";
import { cn } from "./cn";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  headingLevel = 3,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
  /** Tingkat judul: 3 untuk bagian dari halaman, 1 untuk layar penuh (403, 404, error). */
  headingLevel?: 1 | 2 | 3;
}) {
  const Heading = `h${headingLevel}` as "h1" | "h2" | "h3";
  return (
    <div
      className={cn(
        "flex flex-col items-center px-6 py-12 text-center",
        className,
      )}
    >
      {icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent-strong [&>svg]:h-7 [&>svg]:w-7">
          {icon}
        </div>
      )}
      <Heading className="text-base font-bold text-ink">{title}</Heading>
      {description && (
        <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn("animate-pulse rounded-control bg-line", className)}
    />
  );
}

/** Daftar gagal dimuat. `message` menjelaskan apa yang salah. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert">
      <EmptyState
        icon={<TriangleAlert />}
        title="Gagal memuat data"
        description={message}
        action={
          onRetry && (
            <Button variant="secondary" onClick={onRetry} leftIcon={<RotateCw className="h-4 w-4" />}>
              {copy.retry}
            </Button>
          )
        }
      />
    </div>
  );
}
