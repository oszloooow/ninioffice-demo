"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Button } from "@/ui/niniworks";

/** Bar kecil mode demo: kembali ke Hub dan reset data pengunjung. */
export function DemoBar() {
  const [busy, setBusy] = useState(false);

  async function reset() {
    if (!window.confirm("Kembalikan semua data demo ke kondisi awal?")) return;
    setBusy(true);
    try {
      await fetch("/api/demo/reset", { method: "POST" });
    } finally {
      window.location.href = "/demo";
    }
  }

  return (
    <div className="no-print fixed bottom-20 right-3 z-40 md:bottom-3 flex items-center gap-2 rounded-control border border-line-strong bg-surface p-1.5 shadow-lg">
      <span className="px-2 text-xs font-bold text-ink-muted">Demo</span>
      <a
        href="/demo"
        className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-ink hover:bg-soft"
      >
        Ganti peran
      </a>
      <Button type="button" variant="secondary" size="sm" onClick={reset} loading={busy} leftIcon={<RotateCcw className="h-4 w-4" />}>
        Reset
      </Button>
    </div>
  );
}
