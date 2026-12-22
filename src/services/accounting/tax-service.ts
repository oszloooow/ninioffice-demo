import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  accounts,
  journalTransactions,
  projects,
  purchaseOrders,
  taxEntries,
} from "@/db/schema";
import {
  calculatePoTax,
  extractNilaiBarangFromContract,
  roundPrecision,
} from "@/lib/accounting-math";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import {
  assertDateNotInClosedPeriod,
  upsertDeterministicJournal,
  type JournalTransactionDTO,
} from "@/services/accounting/journal-service";
import { recordAuditLog } from "@/services/admin/audit-service";

export const INDONESIAN_MONTH_NAMES = [
  "JANUARI",
  "FEBRUARI",
  "MARET",
  "APRIL",
  "MEI",
  "JUNI",
  "JULI",
  "AGUSTUS",
  "SEPTEMBER",
  "OKTOBER",
  "NOVEMBER",
  "DESEMBER",
] as const;

export interface TaxEntryDTO {
  id: string;
  year: number;
  month: number;
  monthName: string;
  omset: number;
  pajakMasukan: number;
  ppn: number;
  status: "PENDING" | "LUNAS";
  ntpn: string | null;
  paidDate: string | null;
}

export interface MonthlyTaxSummaryRow {
  id: string;
  year: number;
  month: number;
  monthName: string;
  monthLabel: string;
  invoiceCount: number;
  omset: number;
  nilaiBarang: number;
  ppnKeluaranTotal: number;
  ppnSudahCair: number;
  ppnBelumCair: number;
  pajakMasukan: number;
  ppnWajibBayar: number;
  ppnNetSigned: number;
  accruedIn2400: number;
  paidToTaxJournal2400: number;
  status: "PENDING" | "LUNAS";
  ntpn: string | null;
  paidDate: string | null;
  isHistoricalLocked: boolean;
  paymentJournalId: string | null;
  adjustmentJournalId: string | null;
}

export interface MonthlyTaxSummaryResult {
  year: number;
  months: MonthlyTaxSummaryRow[];
  totals: {
    omset: number;
    ppnKeluaranTotal: number;
    ppnSudahCair: number;
    ppnBelumCair: number;
    pajakMasukan: number;
    ppnWajibBayar: number;
    accruedIn2400: number;
    paidCount: number;
    pendingCount: number;
  };
}

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function parseValidIsoDate(raw: string): string {
  const clean = raw.trim().slice(0, 10);
  if (!DATE_REGEX.test(clean)) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      "Tanggal setoran pajak wajib menggunakan format YYYY-MM-DD."
    );
  }
  const [yStr, mStr, dStr] = clean.split("-");
  const year = Number.parseInt(yStr, 10);
  const month = Number.parseInt(mStr, 10);
  const day = Number.parseInt(dStr, 10);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(probe.getTime()) ||
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new ApiError(
      400,
      "INVALID_DATE",
      `Tanggal setoran pajak tidak valid: ${clean}.`
    );
  }
  return clean;
}

export const updateTaxEntrySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  pajakMasukan: z.coerce
    .number({ invalid_type_error: "Pajak Masukan harus berupa angka." })
    .finite("Pajak Masukan tidak valid.")
    .min(0, "Pajak Masukan tidak boleh negatif.")
    .transform((v) => roundPrecision(v))
    .optional(),
  status: z
    .preprocess(
      (v) =>
        typeof v === "string"
          ? v.trim().toUpperCase() === "BELUM_LUNAS"
            ? "PENDING"
            : v.trim().toUpperCase()
          : v,
      z.enum(["PENDING", "LUNAS"])
    )
    .optional(),
  ntpn: z
    .string()
    .trim()
    .max(64, "Nomor NTPN maksimal 64 karakter.")
    .transform((v) => (v === "" ? null : v.toUpperCase()))
    .nullable()
    .optional(),
  paidDate: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional(),
  recordPaymentJournal: z.boolean().optional().default(false),
  adjustPajakMasukanJournal: z.boolean().optional().default(false),
  bankAccountCode: z.string().trim().min(1).max(32).optional().default("1112"),
});

export type UpdateTaxEntryInput = z.input<typeof updateTaxEntrySchema>;

function mapTaxEntryRow(
  row: typeof taxEntries.$inferSelect
): TaxEntryDTO {
  const statusNormalized =
    row.status === "LUNAS" || row.status === "DONE" ? "LUNAS" : "PENDING";
  return {
    id: row.id,
    year: row.year,
    month: row.month,
    monthName: row.monthName,
    omset: roundPrecision(Number(row.omset ?? 0)),
    pajakMasukan: roundPrecision(Number(row.pajakMasukan ?? 0)),
    ppn: roundPrecision(Number(row.ppn ?? 0)),
    status: statusNormalized,
    ntpn: row.ntpn ?? null,
    paidDate: row.paidDate ? String(row.paidDate).slice(0, 10) : null,
  };
}

function computeProjectItemTax(
  proj: typeof projects.$inferSelect,
  linkedPo?: typeof purchaseOrders.$inferSelect
): { nilaiBarang: number; dpp: number; ppn: number; isCair: boolean } {
  const storedDpp = roundPrecision(Number(proj.dppAmount ?? 0));
  const storedPpn = roundPrecision(Number(proj.ppnAmount ?? 0));
  const explicitBeforeTax = roundPrecision(Number(proj.poTotalBeforeTax ?? 0));
  const qty = Number(proj.qty ?? 1);
  const unitPrice = Number(proj.poUnitPrice ?? 0);
  const contractValue = roundPrecision(Number(proj.contractValue ?? 0));

  const nilaiBarang =
    explicitBeforeTax > 0
      ? explicitBeforeTax
      : qty > 0 && unitPrice > 0
        ? roundPrecision(qty * unitPrice)
        : extractNilaiBarangFromContract(contractValue, true);

  const fallback = calculatePoTax(nilaiBarang, true);
  const dpp = storedDpp > 0 ? storedDpp : fallback.dpp;
  const ppn = storedPpn > 0 ? storedPpn : fallback.ppn;
  const isCair =
    (proj.disbursementStatus || linkedPo?.disbursementStatus) === "CAIR";

  return { nilaiBarang, dpp, ppn, isCair };
}

function computeStandalonePoTax(po: typeof purchaseOrders.$inferSelect): {
  nilaiBarang: number;
  dpp: number;
  ppn: number;
  isCair: boolean;
} {
  const storedDpp = roundPrecision(Number(po.dppAmount ?? 0));
  const storedPpn = roundPrecision(Number(po.ppnAmount ?? 0));
  const contractValue = roundPrecision(Number(po.contractValue ?? 0));
  const nilaiBarang = extractNilaiBarangFromContract(contractValue, true);
  const fallback = calculatePoTax(nilaiBarang, true);
  const dpp = storedDpp > 0 ? storedDpp : fallback.dpp;
  const ppn = storedPpn > 0 ? storedPpn : fallback.ppn;
  const isCair = po.disbursementStatus === "CAIR";

  return { nilaiBarang, dpp, ppn, isCair };
}

interface MonthInvoiceAggregation {
  invoiceCount: number;
  nilaiBarang: number;
  dpp: number;
  ppnKeluaran: number;
  ppnSudahCair: number;
  ppnBelumCair: number;
}

function aggregateInvoicedTaxByMonth(
  year: number,
  projRows: Array<typeof projects.$inferSelect>,
  poRows: Array<typeof purchaseOrders.$inferSelect>
): Map<number, MonthInvoiceAggregation> {
  const poMap = new Map(poRows.map((p) => [p.id, p]));
  const poIdsWithProjects = new Set<string>();
  const buckets = new Map<number, MonthInvoiceAggregation>();

  const ensureBucket = (month: number): MonthInvoiceAggregation => {
    const existing = buckets.get(month);
    if (existing) return existing;
    const fresh: MonthInvoiceAggregation = {
      invoiceCount: 0,
      nilaiBarang: 0,
      dpp: 0,
      ppnKeluaran: 0,
      ppnSudahCair: 0,
      ppnBelumCair: 0,
    };
    buckets.set(month, fresh);
    return fresh;
  };

  for (const proj of projRows) {
    if (proj.internalPoCode) {
      poIdsWithProjects.add(proj.internalPoCode);
    }
    if (proj.workStatus === "DIBATALKAN") continue;

    const linkedPo = proj.internalPoCode
      ? poMap.get(proj.internalPoCode)
      : undefined;

    const hasPpn =
      proj.hasPpn !== null && proj.hasPpn !== undefined
        ? proj.hasPpn
        : linkedPo?.hasPpn !== false;
    if (!hasPpn) continue;

    const rawInvDate = proj.invoiceDate || linkedPo?.invoiceDate;
    if (!rawInvDate) continue;
    const invDate = String(rawInvDate).slice(0, 10);
    const invYear = Number.parseInt(invDate.slice(0, 4), 10);
    const invMonth = Number.parseInt(invDate.slice(5, 7), 10);
    if (invYear !== year || invMonth < 1 || invMonth > 12) continue;

    const hasNonVsoInvoice =
      !proj.invoiceNumber?.trim().toUpperCase().startsWith("VSO-") ||
      Boolean(
        proj.fakturPajakNumber ||
          proj.taxInvoiceNumber ||
          linkedPo?.taxInvoiceNumber
      );
    if (!hasNonVsoInvoice) continue;

    const computed = computeProjectItemTax(proj, linkedPo);
    const bucket = ensureBucket(invMonth);
    bucket.invoiceCount += 1;
    bucket.nilaiBarang = roundPrecision(bucket.nilaiBarang + computed.nilaiBarang);
    bucket.dpp = roundPrecision(bucket.dpp + computed.dpp);
    bucket.ppnKeluaran = roundPrecision(bucket.ppnKeluaran + computed.ppn);
    if (computed.isCair) {
      bucket.ppnSudahCair = roundPrecision(bucket.ppnSudahCair + computed.ppn);
    } else {
      bucket.ppnBelumCair = roundPrecision(bucket.ppnBelumCair + computed.ppn);
    }
  }

  for (const po of poRows) {
    if (poIdsWithProjects.has(po.id)) continue;
    if (po.hasPpn === false) continue;
    if (!po.invoiceDate) continue;

    const invDate = String(po.invoiceDate).slice(0, 10);
    const invYear = Number.parseInt(invDate.slice(0, 4), 10);
    const invMonth = Number.parseInt(invDate.slice(5, 7), 10);
    if (invYear !== year || invMonth < 1 || invMonth > 12) continue;

    const computed = computeStandalonePoTax(po);
    const bucket = ensureBucket(invMonth);
    bucket.invoiceCount += 1;
    bucket.nilaiBarang = roundPrecision(bucket.nilaiBarang + computed.nilaiBarang);
    bucket.dpp = roundPrecision(bucket.dpp + computed.dpp);
    bucket.ppnKeluaran = roundPrecision(bucket.ppnKeluaran + computed.ppn);
    if (computed.isCair) {
      bucket.ppnSudahCair = roundPrecision(bucket.ppnSudahCair + computed.ppn);
    } else {
      bucket.ppnBelumCair = roundPrecision(bucket.ppnBelumCair + computed.ppn);
    }
  }

  return buckets;
}

/**
 * Lists stored `tax_entries` rows ordered by year and month descending.
 */
export async function listTaxEntries(year?: number): Promise<TaxEntryDTO[]> {
  const rows = year
    ? await db
        .select()
        .from(taxEntries)
        .where(eq(taxEntries.year, year))
        .orderBy(desc(taxEntries.year), desc(taxEntries.month))
    : await db
        .select()
        .from(taxEntries)
        .orderBy(desc(taxEntries.year), desc(taxEntries.month));

  return rows.map(mapTaxEntryRow);
}

/**
 * Computes the 12-month PPN obligation summary (`Jan..Dec`) for `year` grouped by
 * `invoiceDate` month across non-`DIBATALKAN` projects & purchase orders, separating
 * `ppnSudahCair` vs `ppnBelumCair`, subtracting `pajakMasukan`, and preserving
 * historical `LUNAS` months verbatim without mutating stored `omset` or `ppn`.
 */
export async function getMonthlyTaxSummary(
  year = 2026
): Promise<MonthlyTaxSummaryResult> {
  const safeYear =
    Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : 2026;
  const yearStart = `${safeYear}-01-01`;
  const yearEnd = `${safeYear}-12-31`;

  const [entryRows, projRows, poRows, journal2400Rows] = await Promise.all([
    db.select().from(taxEntries).where(eq(taxEntries.year, safeYear)),
    db.select().from(projects),
    db.select().from(purchaseOrders),
    db
      .select({
        id: journalTransactions.id,
        date: journalTransactions.date,
        debitAccount: journalTransactions.debitAccount,
        debit: journalTransactions.debit,
        creditAccount: journalTransactions.creditAccount,
        credit: journalTransactions.credit,
      })
      .from(journalTransactions)
      .where(
        and(
          eq(journalTransactions.status, "approved"),
          gte(journalTransactions.date, yearStart),
          lte(journalTransactions.date, yearEnd)
        )
      ),
  ]);

  const entryByMonth = new Map<number, typeof taxEntries.$inferSelect>();
  for (const row of entryRows) {
    entryByMonth.set(row.month, row);
  }

  const invoiceBuckets = aggregateInvoicedTaxByMonth(
    safeYear,
    projRows,
    poRows
  );

  const accruedByMonth = new Map<number, number>();
  const paidDebit2400ByMonth = new Map<number, number>();
  const journalIdsSet = new Set<string>();

  for (const j of journal2400Rows) {
    journalIdsSet.add(j.id);
    const m = Number.parseInt(String(j.date).slice(5, 7), 10);
    if (m < 1 || m > 12) continue;
    if (j.creditAccount === "2400") {
      accruedByMonth.set(
        m,
        roundPrecision((accruedByMonth.get(m) ?? 0) + Number(j.credit ?? 0))
      );
    }
    if (j.debitAccount === "2400") {
      paidDebit2400ByMonth.set(
        m,
        roundPrecision(
          (paidDebit2400ByMonth.get(m) ?? 0) + Number(j.debit ?? 0)
        )
      );
    }
  }

  const months: MonthlyTaxSummaryRow[] = [];

  for (let m = 1; m <= 12; m++) {
    const mm = String(m).padStart(2, "0");
    const monthName = INDONESIAN_MONTH_NAMES[m - 1] ?? `BULAN ${m}`;
    const existing = entryByMonth.get(m);
    const id = existing?.id ?? `TAX-${safeYear}-${mm}`;
    const invoiceBucket = invoiceBuckets.get(m);

    const accruedIn2400 = accruedByMonth.get(m) ?? 0;
    const paidToTaxJournal2400 = paidDebit2400ByMonth.get(m) ?? 0;

    const paymentJournalId = journalIdsSet.has(`TAX-PAY-${id}`)
      ? `TAX-PAY-${id}`
      : null;
    const adjustmentJournalId = journalIdsSet.has(`TAX-ADJ-${id}`)
      ? `TAX-ADJ-${id}`
      : null;

    const existingDto = existing ? mapTaxEntryRow(existing) : null;
    const isLunas = existingDto?.status === "LUNAS";
    const hasStoredHistoricalAmounts =
      isLunas &&
      existingDto !== null &&
      (existingDto.omset > 0 || existingDto.ppn > 0);

    if (hasStoredHistoricalAmounts && existingDto) {
      const pajakMasukan = existingDto.pajakMasukan;
      const ppnWajibBayar = existingDto.ppn;
      const ppnKeluaranTotal = roundPrecision(ppnWajibBayar + pajakMasukan);
      const ppnSudahCair =
        invoiceBucket && invoiceBucket.invoiceCount > 0
          ? invoiceBucket.ppnSudahCair
          : ppnKeluaranTotal;
      const ppnBelumCair =
        invoiceBucket && invoiceBucket.invoiceCount > 0
          ? invoiceBucket.ppnBelumCair
          : 0;

      months.push({
        id,
        year: safeYear,
        month: m,
        monthName,
        monthLabel: `${monthName} ${safeYear}`,
        invoiceCount: invoiceBucket?.invoiceCount ?? 0,
        omset: existingDto.omset,
        nilaiBarang:
          invoiceBucket && invoiceBucket.invoiceCount > 0
            ? invoiceBucket.nilaiBarang
            : Math.round(existingDto.omset * (12 / 11)),
        ppnKeluaranTotal,
        ppnSudahCair,
        ppnBelumCair,
        pajakMasukan,
        ppnWajibBayar,
        ppnNetSigned: roundPrecision(ppnKeluaranTotal - pajakMasukan),
        accruedIn2400,
        paidToTaxJournal2400,
        status: "LUNAS",
        ntpn: existingDto.ntpn,
        paidDate: existingDto.paidDate,
        isHistoricalLocked: true,
        paymentJournalId,
        adjustmentJournalId,
      });
      continue;
    }

    const pajakMasukan = existingDto?.pajakMasukan ?? 0;
    const hasInvoices = Boolean(invoiceBucket && invoiceBucket.invoiceCount > 0);
    const omset = hasInvoices
      ? invoiceBucket!.dpp
      : (existingDto?.omset ?? 0);
    const ppnKeluaranTotal = hasInvoices
      ? invoiceBucket!.ppnKeluaran
      : roundPrecision((existingDto?.ppn ?? 0) + pajakMasukan);
    const ppnNetSigned = roundPrecision(ppnKeluaranTotal - pajakMasukan);
    const ppnWajibBayar = Math.max(0, ppnNetSigned);

    months.push({
      id,
      year: safeYear,
      month: m,
      monthName,
      monthLabel: `${monthName} ${safeYear}`,
      invoiceCount: invoiceBucket?.invoiceCount ?? 0,
      omset,
      nilaiBarang: invoiceBucket?.nilaiBarang ?? 0,
      ppnKeluaranTotal,
      ppnSudahCair: invoiceBucket?.ppnSudahCair ?? 0,
      ppnBelumCair: invoiceBucket?.ppnBelumCair ?? 0,
      pajakMasukan,
      ppnWajibBayar,
      ppnNetSigned,
      accruedIn2400,
      paidToTaxJournal2400,
      status: isLunas ? "LUNAS" : "PENDING",
      ntpn: existingDto?.ntpn ?? null,
      paidDate: existingDto?.paidDate ?? null,
      isHistoricalLocked: false,
      paymentJournalId,
      adjustmentJournalId,
    });
  }

  const totals = months.reduce(
    (acc, row) => {
      acc.omset = roundPrecision(acc.omset + row.omset);
      acc.ppnKeluaranTotal = roundPrecision(
        acc.ppnKeluaranTotal + row.ppnKeluaranTotal
      );
      acc.ppnSudahCair = roundPrecision(acc.ppnSudahCair + row.ppnSudahCair);
      acc.ppnBelumCair = roundPrecision(acc.ppnBelumCair + row.ppnBelumCair);
      acc.pajakMasukan = roundPrecision(acc.pajakMasukan + row.pajakMasukan);
      acc.ppnWajibBayar = roundPrecision(
        acc.ppnWajibBayar + row.ppnWajibBayar
      );
      acc.accruedIn2400 = roundPrecision(
        acc.accruedIn2400 + row.accruedIn2400
      );
      if (row.status === "LUNAS") acc.paidCount += 1;
      else acc.pendingCount += 1;
      return acc;
    },
    {
      omset: 0,
      ppnKeluaranTotal: 0,
      ppnSudahCair: 0,
      ppnBelumCair: 0,
      pajakMasukan: 0,
      ppnWajibBayar: 0,
      accruedIn2400: 0,
      paidCount: 0,
      pendingCount: 0,
    }
  );

  return {
    year: safeYear,
    months,
    totals,
  };
}

/**
 * Updates a monthly PPN tax tracking entry (`pajakMasukan`, `status`, `ntpn`, `paidDate`)
 * and optionally posts deterministic payment (`TAX-PAY-<id>`: `Debit 2400 / Kredit <bank>`)
 * and input-tax adjustment (`TAX-ADJ-<id>`: `Debit 2400 / Kredit 5180`) journals without
 * ever double-debiting `5180`.
 */
export async function updateTaxEntry(
  id: string,
  input: UpdateTaxEntryInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<{
  entry: TaxEntryDTO;
  paymentJournal: JournalTransactionDTO | null;
  adjustmentJournal: JournalTransactionDTO | null;
}> {
  if (!hasPermission(actor, "tax.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'tax.update'."
    );
  }

  const cleanId = id.trim();
  if (!cleanId) {
    throw new ApiError(400, "INVALID_TAX_ID", "ID masa pajak wajib diisi.");
  }

  const parsedResult = updateTaxEntrySchema.safeParse(input);
  if (!parsedResult.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      parsedResult.error.issues[0]?.message || "Data pajak tidak valid.",
      parsedResult.error.issues
    );
  }
  const parsed = parsedResult.data;

  const validatedPaidDate =
    parsed.paidDate === undefined
      ? undefined
      : parsed.paidDate === null
        ? null
        : parseValidIsoDate(parsed.paidDate);

  const idMatch = cleanId.match(/^TAX-(\d{4})-(\d{2})$/);
  const idYear = idMatch ? Number.parseInt(idMatch[1], 10) : undefined;
  const idMonth = idMatch ? Number.parseInt(idMatch[2], 10) : undefined;

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(taxEntries)
      .where(eq(taxEntries.id, cleanId))
      .limit(1);

    const targetYear = existing?.year ?? parsed.year ?? idYear;
    const targetMonth = existing?.month ?? parsed.month ?? idMonth;

    if (!targetYear || !targetMonth || targetMonth < 1 || targetMonth > 12) {
      throw new ApiError(
        404,
        "TAX_ENTRY_NOT_FOUND",
        `Entri masa pajak ${cleanId} tidak ditemukan.`
      );
    }

    const mmStr = String(targetMonth).padStart(2, "0");
    const monthName =
      existing?.monthName ||
      INDONESIAN_MONTH_NAMES[targetMonth - 1] ||
      `BULAN ${targetMonth}`;

    const [projRows, poRows] = await Promise.all([
      tx.select().from(projects),
      tx.select().from(purchaseOrders),
    ]);
    const invoiceBuckets = aggregateInvoicedTaxByMonth(
      targetYear,
      projRows,
      poRows
    );
    const bucket = invoiceBuckets.get(targetMonth);

    const existingDto = existing ? mapTaxEntryRow(existing) : null;
    const isHistoricalLunas =
      existingDto?.status === "LUNAS" &&
      (existingDto.omset > 0 || existingDto.ppn > 0);

    const nextPajakMasukan = isHistoricalLunas
      ? existingDto!.pajakMasukan
      : parsed.pajakMasukan !== undefined
        ? parsed.pajakMasukan
        : (existingDto?.pajakMasukan ?? 0);

    const nextStatus: "PENDING" | "LUNAS" =
      parsed.status ??
      (parsed.recordPaymentJournal
        ? "LUNAS"
        : (existingDto?.status ?? "PENDING"));

    const nextNtpn =
      parsed.ntpn !== undefined ? parsed.ntpn : (existingDto?.ntpn ?? null);

    const nextPaidDate =
      validatedPaidDate !== undefined
        ? validatedPaidDate
        : (existingDto?.paidDate ?? null);

    // Compute omset & ppn without mutating historical LUNAS rows' stored amounts
    const basePpnKeluaran = isHistoricalLunas
      ? roundPrecision(existingDto!.ppn + existingDto!.pajakMasukan)
      : bucket && bucket.invoiceCount > 0
        ? bucket.ppnKeluaran
        : roundPrecision(
            (existingDto?.ppn ?? 0) + (existingDto?.pajakMasukan ?? 0)
          );

    const nextOmset = isHistoricalLunas
      ? existingDto!.omset
      : bucket && bucket.invoiceCount > 0
        ? bucket.dpp
        : (existingDto?.omset ?? 0);

    const nextPpnPayable = isHistoricalLunas
      ? existingDto!.ppn
      : Math.max(0, roundPrecision(basePpnKeluaran - nextPajakMasukan));

    let paymentJournal: JournalTransactionDTO | null = null;
    let adjustmentJournal: JournalTransactionDTO | null = null;

    if (parsed.recordPaymentJournal) {
      const txDate = nextPaidDate ?? new Date().toISOString().slice(0, 10);
      await assertDateNotInClosedPeriod(txDate, tx);

      const [bankAcc] = await tx
        .select()
        .from(accounts)
        .where(eq(accounts.code, parsed.bankAccountCode))
        .limit(1);

      if (
        !bankAcc ||
        bankAcc.isHeader ||
        bankAcc.code === "2400" ||
        bankAcc.code === "5180"
      ) {
        throw new ApiError(
          400,
          "INVALID_BANK_ACCOUNT",
          `Akun bank pembayar (${parsed.bankAccountCode}) tidak valid.`
        );
      }

      if (parsed.adjustPajakMasukanJournal && nextPajakMasukan > 0) {
        const adjAmount = Math.min(
          basePpnKeluaran > 0 ? basePpnKeluaran : nextPajakMasukan,
          nextPajakMasukan
        );
        if (adjAmount > 0) {
          adjustmentJournal = await upsertDeterministicJournal(
            `TAX-ADJ-${cleanId}`,
            {
              voucherNo: `VCH-PPN-${targetYear}-${mmStr}-ADJ`,
              date: txDate,
              description: `[Kredit Pajak Masukan] Pengurang PPN Masa ${monthName} ${targetYear}`,
              debitAccount: "2400",
              creditAccount: "5180",
              amount: adjAmount,
              projectCode: "PAJAK",
              status: "approved",
              notes: `Penyesuaian Pajak Masukan Masa ${monthName} ${targetYear}`,
            },
            actor,
            tx,
            ipAddress
          );
        }
      }

      if (nextPpnPayable > 0) {
        paymentJournal = await upsertDeterministicJournal(
          `TAX-PAY-${cleanId}`,
          {
            voucherNo: `VCH-PPN-${targetYear}-${mmStr}`,
            date: txDate,
            description: `Setoran PPN Masa ${monthName} ${targetYear} — Pelunasan Hutang PPN (NTPN: ${
              nextNtpn || "-"
            })`,
            debitAccount: "2400",
            creditAccount: bankAcc.code,
            amount: nextPpnPayable,
            projectCode: "PAJAK",
            status: "approved",
            notes: `Pelunasan Hutang Pajak PPN Bulanan NTPN: ${nextNtpn || "-"}`,
          },
          actor,
          tx,
          ipAddress
        );
      }
    }

    const [saved] = await tx
      .insert(taxEntries)
      .values({
        id: cleanId,
        year: targetYear,
        month: targetMonth,
        monthName,
        omset: roundPrecision(nextOmset).toFixed(8),
        pajakMasukan: roundPrecision(nextPajakMasukan).toFixed(8),
        ppn: roundPrecision(nextPpnPayable).toFixed(8),
        status: nextStatus,
        ntpn: nextNtpn,
        paidDate: nextPaidDate,
      })
      .onConflictDoUpdate({
        target: taxEntries.id,
        set: {
          omset: roundPrecision(nextOmset).toFixed(8),
          pajakMasukan: roundPrecision(nextPajakMasukan).toFixed(8),
          ppn: roundPrecision(nextPpnPayable).toFixed(8),
          status: nextStatus,
          ntpn: nextNtpn,
          paidDate: nextPaidDate,
        },
      })
      .returning();

    const dto = mapTaxEntryRow(saved);

    await recordAuditLog(tx, {
      action: "UPDATE_TAX_ENTRY",
      entityType: "TAX_ENTRY",
      entityId: dto.id,
      actor: actor.user,
      details: {
        before: existingDto,
        after: dto,
        paymentJournalId: paymentJournal?.id ?? null,
        adjustmentJournalId: adjustmentJournal?.id ?? null,
      },
      ipAddress,
    });

    return {
      entry: dto,
      paymentJournal,
      adjustmentJournal,
    };
  });
}

/**
 * Convenience helper to query existing journal IDs for tax entries by prefix.
 */
export async function findTaxPaymentJournals(
  ids: string[]
): Promise<Map<string, JournalTransactionDTO | null>> {
  const result = new Map<string, JournalTransactionDTO | null>();
  if (ids.length === 0) return result;
  const rows = await db
    .select({ id: journalTransactions.id })
    .from(journalTransactions)
    .where(inArray(journalTransactions.id, ids));
  for (const row of rows) {
    result.set(row.id, null);
  }
  return result;
}
