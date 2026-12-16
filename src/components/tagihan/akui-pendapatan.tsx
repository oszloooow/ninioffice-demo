"use client";

import { useState } from "react";
import { Button, Input, Modal, MoneyInput, formatRupiah, useToast } from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import { todayIso, type Invoice } from "@/lib/demo-store";

export const remainingAdvance = (i: Invoice) =>
  i.kind === "uang_muka" ? i.amount - i.recognitions.reduce((n, r) => n + r.amount, 0) : 0;

/** Dipasang hanya saat dibuka, jadi isian selalu mulai dari sisa terbaru. */
export function AkuiPendapatanModal({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const { recognizeRevenue } = useDemoStore();
  const { toast: push } = useToast();
  const remaining = remainingAdvance(invoice);
  const [amount, setAmount] = useState<number | null>(remaining);
  const [date, setDate] = useState(todayIso());

  function save() {
    const res = recognizeRevenue(invoice.id, { date, amount: amount ?? 0 });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal mengakui pendapatan", description: res.error });
      return;
    }
    push({ tone: "success", title: "Pendapatan diakui", description: "Laba Rugi dan Neraca ikut berubah." });
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Akui Pendapatan"
      description={`${invoice.number}, sisa uang muka ${formatRupiah(remaining)}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button onClick={save}>Simpan</Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">Isi senilai pekerjaan yang sudah selesai dari uang muka ini.</p>
        <MoneyInput label="Nominal" required value={amount} onValueChange={setAmount} />
        <Input
          label="Tanggal"
          type="date"
          min={invoice.date}
          max={todayIso()}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
    </Modal>
  );
}
