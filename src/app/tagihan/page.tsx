"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import {
  Badge,
  ActionGroup,
  Button,
  Card,
  DataTable,
  FormGrid,
  Input,
  Modal,
  MoneyInput,
  PageHeader,
  Select,
  StatCard,
  Tabs,
  formatRupiah,
  formatTanggal,
  useToast,
  type ColumnDef,
} from "@/ui/niniworks";
import { useDemoStore } from "@/lib/demo-context";
import {
  getActiveAccounts,
  getActiveClients,
  type Invoice,
  type InvoiceItem,
} from "@/lib/demo-store";
import { can } from "@/lib/rbac";
import { AkuiPendapatanModal, remainingAdvance } from "@/components/tagihan/akui-pendapatan";
import { UtangPemasok } from "@/components/tagihan/utang-pemasok";

export default function TagihanPage() {
  const { state, createInvoice, markInvoicePaid } = useDemoStore();
  const { toast: push } = useToast();

  const activeClients = useMemo(() => getActiveClients(state), [state]);
  const activeAccounts = useMemo(() => getActiveAccounts(state), [state]);

  const canCreate = can(state.role, "tagihan:create");
  const canMarkPaid = can(state.role, "tagihan:mark_paid");

  const [createOpen, setCreateOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAccountId, setPayAccountId] = useState(activeAccounts[0]?.id ?? "");
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);
  const [recognizeTarget, setRecognizeTarget] = useState<Invoice | null>(null);
  const [kind, setKind] = useState<Invoice["kind"]>("pekerjaan");

  // Form buat invoice
  const [clientId, setClientId] = useState(activeClients[0]?.id ?? "");
  const [projectId, setProjectId] = useState(state.projects[0]?.id ?? "");
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("2026-12-30");
  const [items, setItems] = useState<InvoiceItem[]>([
    { description: "", qty: 1, unitPrice: 0 },
  ]);

  const totals = useMemo(() => {
    let unpaid = 0;
    let paid = 0;
    for (const inv of state.invoices) {
      if (inv.status === "lunas") paid += inv.amount;
      else unpaid += inv.amount;
    }
    return { unpaid, paid, all: unpaid + paid };
  }, [state.invoices]);

  function openCreate() {
    setClientId(activeClients[0]?.id ?? "");
    setProjectId(state.projects[0]?.id ?? "");
    setTitle("");
    setKind("pekerjaan");
    setDueDate("2026-12-30");
    setItems([{ description: "", qty: 1, unitPrice: 0 }]);
    setCreateOpen(true);
  }

  function handleSaveInvoice() {
    const res = createInvoice({
      clientId,
      projectId,
      title,
      dueDate,
      items,
      kind,
    });
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal membuat invoice", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: "Invoice diterbitkan",
      description: "Siap dicetak A4 atau ditandai lunas saat pembayaran diterima.",
    });
    setCreateOpen(false);
  }

  function handleConfirmPaid() {
    if (!payTarget) return;
    const res = markInvoicePaid(payTarget.id, payAccountId);
    if (!res.ok) {
      push({ tone: "danger", title: "Gagal menandai lunas", description: res.error });
      return;
    }
    push({
      tone: "success",
      title: `${payTarget.number} ditandai Lunas`,
      description: "Saldo rekening tujuan otomatis bertambah & tercatat di Riwayat Kas.",
    });
    setPayTarget(null);
  }

  // Mode Preview & Cetak Invoice A4
  if (printInvoice) {
    const client = state.clients.find((c) => c.id === printInvoice.clientId);
    const project = state.projects.find((p) => p.id === printInvoice.projectId);
    return (
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <Button variant="secondary" onClick={() => setPrintInvoice(null)}>
            <ArrowLeft className="h-4 w-4" aria-hidden />
            <span>Kembali ke Daftar Tagihan</span>
          </Button>
          <Button onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden />
            <span>Cetak / Simpan PDF (A4)</span>
          </Button>
        </div>

        <article className="print-sheet mx-auto max-w-3xl rounded-card border border-line bg-surface p-6 shadow-card sm:p-10">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-ink pb-5">
            <div>
              <h1 className="text-xl font-extrabold text-ink">
                {state.company.name}
              </h1>
              <p className="mt-1 text-xs text-ink-muted">{state.company.address}</p>
              <p className="text-xs text-ink-muted">
                Telp: {state.company.phone} · Email: {state.company.email}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-2xl font-extrabold tracking-tight text-accent-strong">
                INVOICE
              </p>
              <p className="mt-1 text-sm font-bold text-ink">{printInvoice.number}</p>
              <p className="text-xs text-ink-muted">
                Status: {printInvoice.status === "lunas" ? "LUNAS" : "BELUM LUNAS"}
              </p>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-ink-subtle">
                Ditagihkan Kepada
              </p>
              <p className="mt-1 font-bold text-ink">{client?.name ?? "-"}</p>
              <p className="text-xs text-ink-muted">{client?.address ?? "-"}</p>
              <p className="text-xs text-ink-muted">Up. {client?.contactRole ?? "-"}</p>
            </div>
            <div className="space-y-1 sm:text-right">
              <p className="text-xs text-ink-muted">
                Tanggal Terbit:{" "}
                <strong className="text-ink">{formatTanggal(printInvoice.date)}</strong>
              </p>
              <p className="text-xs text-ink-muted">
                Jatuh Tempo:{" "}
                <strong className="text-ink">{formatTanggal(printInvoice.dueDate)}</strong>
              </p>
              <p className="text-xs text-ink-muted">
                Proyek:{" "}
                <strong className="text-ink">{project?.code ?? "-"}</strong>
              </p>
            </div>
          </div>

          <p className="mt-5 rounded-control bg-canvas px-3.5 py-2 text-sm font-semibold text-ink">
            Perihal: {printInvoice.title}
          </p>

          <table className="mt-5 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-line-strong text-left text-xs uppercase text-ink-subtle">
                <th className="py-2.5 pr-3">Deskripsi Pekerjaan / Barang</th>
                <th className="py-2.5 px-2 text-center">Qty</th>
                <th className="py-2.5 px-2 text-right">Harga Satuan</th>
                <th className="py-2.5 pl-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {printInvoice.items.map((it, idx) => (
                <tr key={idx}>
                  <td className="py-3 pr-3 font-medium text-ink">{it.description}</td>
                  <td className="py-3 px-2 text-center tabular-nums">{it.qty}</td>
                  <td className="py-3 px-2 text-right tabular-nums">
                    {formatRupiah(it.unitPrice)}
                  </td>
                  <td className="py-3 pl-2 text-right font-semibold tabular-nums">
                    {formatRupiah(it.qty * it.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-ink">
                <td colSpan={3} className="py-3.5 pr-3 text-right font-bold text-ink">
                  TOTAL TAGIHAN
                </td>
                <td className="py-3.5 pl-2 text-right text-base font-extrabold tabular-nums text-ink">
                  {formatRupiah(printInvoice.amount)}
                </td>
              </tr>
            </tfoot>
          </table>

          <div className="mt-8 grid grid-cols-1 gap-6 border-t border-line pt-6 text-xs sm:grid-cols-2">
            <div>
              <p className="font-bold text-ink">Instruksi Pembayaran</p>
              <p className="mt-1 text-ink-muted">
                Mohon transfer sesuai nominal ke rekening resmi berikut:
              </p>
              <p className="mt-1 font-semibold text-ink">{state.company.bankInfo}</p>
            </div>
            <div className="sm:text-right">
              <p className="text-ink-muted">Hormat kami,</p>
              <p className="font-bold text-ink">{state.company.name}</p>
              <div className="mt-12 inline-block border-t border-ink-subtle pt-1 font-semibold text-ink">
                Admin Keuangan / Direktur
              </div>
            </div>
          </div>
        </article>
      </div>
    );
  }

  const columns: ColumnDef<Invoice>[] = [
    {
      key: "number",
      header: "Invoice",
      priority: 1,
      accessor: (i) => `${i.number} ${i.title}`,
      cell: (i) => (
        <div className="min-w-0">
          <p className="font-bold text-ink">{i.number}</p>
          <p className="break-words text-xs text-ink-muted">{i.title}</p>
          {i.kind === "uang_muka" && <Badge tone="info">DP</Badge>}
        </div>
      ),
    },
    {
      key: "client",
      header: "Klien & Proyek",
      priority: 2,
      accessor: (i) => state.clients.find((c) => c.id === i.clientId)?.name ?? "-",
      cell: (i) => {
        const c = state.clients.find((x) => x.id === i.clientId);
        const p = state.projects.find((x) => x.id === i.projectId);
        return (
          <div className="min-w-0">
            <p className="break-words font-medium text-ink">{c?.name ?? "-"}</p>
            <p className="break-words text-xs text-ink-subtle">{p?.code ?? "-"}</p>
          </div>
        );
      },
    },
    {
      key: "dueDate",
      header: "Jatuh Tempo",
      priority: 3,
      accessor: (i) => i.dueDate,
      cell: (i) => (
        <span className="text-xs text-ink-muted">{formatTanggal(i.dueDate)}</span>
      ),
    },
    {
      key: "amount",
      header: "Nominal",
      priority: 1,
      align: "right",
      accessor: (i) => i.amount,
      cell: (i) => (
        <span className="whitespace-nowrap font-bold tabular-nums text-ink">
          {formatRupiah(i.amount)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      priority: 1,
      accessor: (i) => (i.status === "lunas" ? "Lunas" : "Belum Lunas"),
      cell: (i) => (
        <Badge tone={i.status === "lunas" ? "success" : "warning"} dot>
          {i.status === "lunas" ? "Lunas" : "Belum Lunas"}
        </Badge>
      ),
    },
    {
      key: "aksi",
      header: "Aksi",
      priority: 1,
      sortable: false,
      searchable: false,
      align: "right",
      cell: (i) => {
        const canRecognize = canCreate && remainingAdvance(i) > 0;
        // Tinggal dua tombol (tanpa Lunas): tumpuk penuh, "Akui Pendapatan" tidak muat setengah lebar.
        const stacked = canRecognize && !(i.status === "belum_lunas" && canMarkPaid);
        const full = stacked ? "@max-2xl:col-span-2" : undefined;
        return (
        <ActionGroup>
          <Button size="sm" variant="secondary" className={full} onClick={() => setPrintInvoice(i)}>
            <Printer className="h-3.5 w-3.5" aria-hidden />
            <span>Cetak A4</span>
          </Button>
          {i.status === "belum_lunas" && canMarkPaid && (
            <Button
              size="sm"
              onClick={() => {
                setPayAccountId(activeAccounts[0]?.id ?? "");
                setPayTarget(i);
              }}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
              <span>Lunas</span>
            </Button>
          )}
          {canRecognize && (
            <Button size="sm" variant="soft" className={full} onClick={() => setRecognizeTarget(i)}>
              <span>Akui Pendapatan</span>
            </Button>
          )}
        </ActionGroup>
        );
      },
    },
  ];

  const draftTotal = items.reduce(
    (sum, it) => sum + Math.round((it.qty || 0) * (it.unitPrice || 0)),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tagihan & Invoicing"
        description="Kelola tagihan termin klien, cetak Invoice A4 bersih, dan tandai lunas agar saldo rekening otomatis bertambah."
        actions={
          canCreate ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden />
              <span>Buat Invoice</span>
            </Button>
          ) : (
            <Badge tone="neutral">Mode Lihat (Peran saat ini tidak membuat invoice)</Badge>
          )
        }
      />

      {(() => {
        const invoiceView = (
          <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <StatCard
                    label="Belum Lunas"
                    value={formatRupiah(totals.unpaid)}
                    icon={<FileText />}
                    tone="warning"
                  />
                  <StatCard
                    label="Sudah Lunas"
                    value={formatRupiah(totals.paid)}
                    icon={<CheckCircle2 />}
                    tone="success"
                  />
                  <StatCard
                    label="Total Nilai Invoice"
                    value={formatRupiah(totals.all)}
                    icon={<FileText />}
                    tone="info"
                  />
                </div>

                <DataTable
                  rows={state.invoices}
                  columns={columns}
                  rowKey={(i) => i.id}
                  searchPlaceholder="Cari nomor invoice, klien, proyek..."
                  emptyTitle="Belum ada invoice"
                />
          </div>
        );
        // Daftar utang ke pemasok hanya untuk yang boleh melihat keuangan.
        if (!can(state.role, "keuangan:view")) return invoiceView;
        return (
          <Tabs
            key={state.role}
            tabs={[
              { id: "klien", label: <span className="whitespace-nowrap">Tagihan Klien</span>, content: invoiceView },
              { id: "utang", label: <span className="whitespace-nowrap">Utang Pemasok</span>, content: <UtangPemasok /> },
            ]}
          />
        );
      })()}

      {recognizeTarget && (
        <AkuiPendapatanModal invoice={recognizeTarget} onClose={() => setRecognizeTarget(null)} />
      )}

      {/* Modal Buat Invoice */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Invoice Baru"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button onClick={handleSaveInvoice}>Terbitkan Invoice</Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormGrid>
            <Select
              label="Klien"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            >
              {activeClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select
              label="Proyek"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              {state.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </Select>
          </FormGrid>

          <Select label="Jenis" value={kind} onChange={(e) => setKind(e.target.value as Invoice["kind"])}>
            <option value="pekerjaan">Pekerjaan</option>
            <option value="uang_muka">Uang Muka (DP)</option>
          </Select>

          <FormGrid>
            <Input
              label="Judul / Termin"
              required
              placeholder="Contoh: Termin 2 Pekerjaan Instalasi"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <Input
              label="Jatuh Tempo"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </FormGrid>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-ink">Rincian Item</p>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  setItems((prev) => [
                    ...prev,
                    { description: "", qty: 1, unitPrice: 0 },
                  ])
                }
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Tambah Baris</span>
              </Button>
            </div>

            {items.map((it, idx) => (
              <Card key={idx} padded={false} className="p-3">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Input
                      placeholder="Deskripsi pekerjaan/barang"
                      value={it.description}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row,
                          ),
                        )
                      }
                      wrapperClassName="flex-1"
                    />
                    {items.length > 1 && (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Hapus baris"
                        onClick={() =>
                          setItems((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-4 w-4 text-danger" />
                      </Button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label="Qty"
                      type="number"
                      min={1}
                      value={String(it.qty)}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? { ...row, qty: Math.max(1, Number(e.target.value) || 1) }
                              : row,
                          ),
                        )
                      }
                    />
                    <MoneyInput
                      label="Harga Satuan"
                      value={it.unitPrice || null}
                      onValueChange={(v) =>
                        setItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unitPrice: v ?? 0 } : row,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              </Card>
            ))}

            <div className="flex items-center justify-between rounded-control bg-canvas px-4 py-2.5 text-sm font-bold text-ink">
              <span>Total Tagihan</span>
              <span className="tabular-nums">{formatRupiah(draftTotal)}</span>
            </div>
          </div>
        </div>
      </Modal>

      {/* Modal Tandai Lunas */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="Konfirmasi Pelunasan Invoice"
        description={
          payTarget
            ? `${payTarget.number} — ${formatRupiah(payTarget.amount)}`
            : ""
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayTarget(null)}>
              Batal
            </Button>
            <Button onClick={handleConfirmPaid}>Tandai Lunas</Button>
          </>
        }
      >
        <Select
          label="Masuk ke Rekening / Kas"
          value={payAccountId}
          onChange={(e) => setPayAccountId(e.target.value)}
          hint="Saldo rekening tujuan otomatis bertambah dan tercatat di Riwayat Kas."
        >
          {activeAccounts.map((acc) => (
            <option key={acc.id} value={acc.id}>
              {acc.name} — Saldo {formatRupiah(acc.balance)}
            </option>
          ))}
        </Select>
      </Modal>
    </div>
  );
}
