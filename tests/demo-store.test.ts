import { describe, expect, it } from "vitest";
import {
  addCategory,
  approveFundRequest,
  createInitialState,
  createInvoice,
  disburseFundRequest,
  getActiveCategories,
  getCashflowSummary,
  getProjectRealization,
  getTotalCash,
  getUnpaidInvoicesTotal,
  markInvoicePaid,
  recordCashEntry,
  rejectFundRequest,
  submitFundRequest,
  toggleCategoryActive,
  transferCash,
} from "@/lib/demo-store";

describe("NiniOffice demo store — connected flows & math", () => {
  it("computes total cash from all accounts and excludes inactive categories from active selectors", () => {
    const state = createInitialState();
    const expectedCash = state.accounts.reduce((sum, a) => sum + a.balance, 0);
    expect(getTotalCash(state)).toBe(expectedCash);
    expect(getTotalCash(state)).toBeGreaterThan(0);
    // Rekening yang dinonaktifkan uangnya tidak hilang (sama dengan Neraca).
    const off = { ...state, accounts: state.accounts.map((a) => ({ ...a, isActive: false })) };
    expect(getTotalCash(off)).toBe(expectedCash);

    const activeCats = getActiveCategories(state);
    expect(activeCats.every((c) => c.isActive)).toBe(true);
    expect(activeCats.length).toBeLessThan(state.categories.length);
  });

  it("flows FundRequest from Staf submission -> Owner approval -> Disbursement -> deducts account balance & records CashEntry", () => {
    let state = createInitialState();
    const targetAccount = state.accounts[0];
    const initialBalance = targetAccount.balance;
    const project = state.projects[0];
    const initialRealization = getProjectRealization(state, project.id);
    const category = getActiveCategories(state)[0];

    // Staf Operasional submits request
    state = { ...state, role: "staf_operasional" };
    const subRes = submitFundRequest(state, {
      projectId: project.id,
      categoryId: category.id,
      title: "Pembelian Kabel & Konektor Lapangan",
      notes: "Kebutuhan instalasi termin 2",
      amount: 4_500_000,
    });
    expect(subRes.error).toBeUndefined();
    state = subRes.state;
    const createdReq = state.requests[0];
    expect(createdReq.status).toBe("menunggu");

    // Staf Operasional CANNOT approve
    const deniedApprove = approveFundRequest(state, createdReq.id);
    expect(deniedApprove.error).toBeTruthy();

    // Owner approves
    state = { ...state, role: "owner" };
    const appRes = approveFundRequest(state, createdReq.id);
    expect(appRes.error).toBeUndefined();
    state = appRes.state;
    expect(state.requests.find((r) => r.id === createdReq.id)?.status).toBe(
      "disetujui",
    );

    // Project Manager CANNOT disburse
    state = { ...state, role: "project_manager" };
    const deniedDisburse = disburseFundRequest(
      state,
      createdReq.id,
      targetAccount.id,
    );
    expect(deniedDisburse.error).toBeTruthy();

    // Admin Keuangan disburses
    state = { ...state, role: "admin_keuangan" };
    const disbRes = disburseFundRequest(state, createdReq.id, targetAccount.id);
    expect(disbRes.error).toBeUndefined();
    state = disbRes.state;

    const updatedReq = state.requests.find((r) => r.id === createdReq.id);
    expect(updatedReq?.status).toBe("dicairkan");
    expect(updatedReq?.disbursedAccountId).toBe(targetAccount.id);

    const updatedAccount = state.accounts.find((a) => a.id === targetAccount.id);
    expect(updatedAccount?.balance).toBe(initialBalance - 4_500_000);
    expect(getProjectRealization(state, project.id)).toBe(
      initialRealization + 4_500_000,
    );
    expect(state.cashEntries[0].refType).toBe("pengajuan");
    expect(state.cashEntries[0].type).toBe("keluar");
    expect(state.cashEntries[0].amount).toBe(4_500_000);
  });

  it("blocks disbursement when account balance is insufficient", () => {
    let state = createInitialState();
    const pettyCash = state.accounts.find((a) => a.type === "kas_kecil")!;
    const subRes = submitFundRequest(state, {
      projectId: state.projects[0].id,
      categoryId: getActiveCategories(state)[0].id,
      title: "Pembelian Genset Besar",
      notes: "",
      amount: pettyCash.balance + 5_000_000,
    });
    state = approveFundRequest(subRes.state, subRes.state.requests[0].id).state;
    const disbRes = disburseFundRequest(
      state,
      state.requests[0].id,
      pettyCash.id,
    );
    expect(disbRes.error).toContain("Saldo");
  });

  it("rejects a fund request cleanly without mutating cash", () => {
    let state = createInitialState();
    const totalBefore = getTotalCash(state);
    const pending = state.requests.find((r) => r.status === "menunggu")!;
    const rejRes = rejectFundRequest(state, pending.id, "Lampiran belum lengkap");
    expect(rejRes.error).toBeUndefined();
    expect(
      rejRes.state.requests.find((r) => r.id === pending.id)?.status,
    ).toBe("ditolak");
    expect(getTotalCash(rejRes.state)).toBe(totalBefore);
  });

  it("marks Invoice as Lunas -> adds amount to target account, reduces unpaid total, and records CashEntry", () => {
    let state = createInitialState();
    const invRes = createInvoice(state, {
      clientId: state.clients[0].id,
      projectId: state.projects[0].id,
      title: "Termin 3 Pemeliharaan Sistem",
      dueDate: "2026-12-30",
      items: [
        { description: "Jasa Pemeliharaan", qty: 2, unitPrice: 7_500_000 },
        { description: "Lisensi Modul", qty: 1, unitPrice: 5_000_000 },
      ],
    });
    expect(invRes.error).toBeUndefined();
    state = invRes.state;
    const createdInv = state.invoices[0];
    expect(createdInv.amount).toBe(20_000_000);
    expect(createdInv.status).toBe("belum_lunas");

    const unpaidBefore = getUnpaidInvoicesTotal(state);
    const targetAccount = state.accounts[0];
    const balanceBefore = targetAccount.balance;

    const paidRes = markInvoicePaid(state, createdInv.id, targetAccount.id);
    expect(paidRes.error).toBeUndefined();
    state = paidRes.state;

    expect(state.invoices.find((i) => i.id === createdInv.id)?.status).toBe(
      "lunas",
    );
    expect(getUnpaidInvoicesTotal(state)).toBe(unpaidBefore - 20_000_000);
    expect(
      state.accounts.find((a) => a.id === targetAccount.id)?.balance,
    ).toBe(balanceBefore + 20_000_000);
    expect(state.cashEntries[0].type).toBe("masuk");
    expect(state.cashEntries[0].refType).toBe("tagihan");
  });

  it("transfers between accounts without changing total cash or inflating cashflow summary", () => {
    let state = createInitialState();
    const fromAcc = state.accounts[0];
    const toAcc = state.accounts[2];
    const totalBefore = getTotalCash(state);
    const flowBefore = getCashflowSummary(state);

    const res = transferCash(state, {
      fromAccountId: fromAcc.id,
      toAccountId: toAcc.id,
      amount: 3_000_000,
      description: "Isi ulang kas kecil minggu ini",
    });
    expect(res.error).toBeUndefined();
    state = res.state;

    expect(state.accounts.find((a) => a.id === fromAcc.id)?.balance).toBe(
      fromAcc.balance - 3_000_000,
    );
    expect(state.accounts.find((a) => a.id === toAcc.id)?.balance).toBe(
      toAcc.balance + 3_000_000,
    );
    expect(getTotalCash(state)).toBe(totalBefore);
    expect(getCashflowSummary(state)).toEqual(flowBefore);
  });

  it("supports quick-add and soft-deactivation (is_active) on Master Data categories", () => {
    let state = createInitialState();
    const addRes = addCategory(state, {
      name: "Perizinan & Legalitas",
      group: "umum",
    });
    expect(addRes.error).toBeUndefined();
    state = addRes.state;
    const added = state.categories.find((c) => c.name === "Perizinan & Legalitas")!;
    expect(added.isActive).toBe(true);
    expect(getActiveCategories(state).some((c) => c.id === added.id)).toBe(true);

    const toggleRes = toggleCategoryActive(state, added.id);
    expect(toggleRes.error).toBeUndefined();
    state = toggleRes.state;
    expect(getActiveCategories(state).some((c) => c.id === added.id)).toBe(false);
  });

  it("records manual cash entry and updates cashflow summary", () => {
    let state = createInitialState();
    const flowBefore = getCashflowSummary(state);
    const res = recordCashEntry(state, {
      type: "keluar",
      accountId: state.accounts[2].id,
      categoryId: getActiveCategories(state)[0].id,
      description: "Beli ATK & kertas A4",
      amount: 450_000,
    });
    expect(res.error).toBeUndefined();
    const flowAfter = getCashflowSummary(res.state);
    expect(flowAfter.totalOut).toBe(flowBefore.totalOut + 450_000);
    expect(flowAfter.netCashflow).toBe(flowBefore.netCashflow - 450_000);
  });
});
