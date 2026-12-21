"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  addAccount,
  addCategory,
  addClient,
  approveFundRequest,
  clearDemoState,
  createInitialState,
  createInvoice,
  createProject,
  createVendorBill,
  disburseFundRequest,
  loadDemoState,
  markInvoicePaid,
  payVendorBill,
  recognizeRevenue,
  recordCashEntry,
  rejectFundRequest,
  saveDemoState,
  submitFundRequest,
  toggleAccountActive,
  toggleCategoryActive,
  toggleClientActive,
  transferCash,
  updateProjectStatus,
  type CashAccount,
  type CostCategory,
  type DemoState,
  type Invoice,
  type CashEntry,
  type InvoiceItem,
  type MutationResult,
  type ProjectStatus,
} from "./demo-store";
import type { OfficeRole } from "./rbac";

export const ACCENT_PRESETS = [
  { name: "Oranye Nini", value: "var(--nw-preset-orange)" },
  { name: "Biru Kantor", value: "var(--nw-preset-blue)" },
  { name: "Hijau Zamrud", value: "var(--nw-preset-emerald)" },
  { name: "Amber", value: "var(--nw-preset-indigo)" },
] as const;

interface ActionOutcome {
  ok: boolean;
  error?: string;
}

interface DemoContextValue {
  state: DemoState;
  hydrated: boolean;
  setRole: (role: OfficeRole) => void;
  setAccentColor: (hex: string) => void;
  resetDemo: () => void;
  submitFundRequest: (input: {
    projectId: string;
    categoryId: string;
    title: string;
    notes: string;
    amount: number;
  }) => ActionOutcome;
  approveFundRequest: (id: string) => ActionOutcome;
  rejectFundRequest: (id: string, reason: string) => ActionOutcome;
  disburseFundRequest: (id: string, accountId: string) => ActionOutcome;
  createInvoice: (input: {
    clientId: string;
    projectId: string;
    title: string;
    dueDate: string;
    items: InvoiceItem[];
    kind?: Invoice["kind"];
  }) => ActionOutcome;
  createVendorBill: (input: {
    vendorName: string;
    categoryId: string;
    projectId?: string;
    description: string;
    date: string;
    dueDate: string;
    amount: number;
  }) => ActionOutcome;
  payVendorBill: (id: string, accountId: string) => ActionOutcome;
  recognizeRevenue: (
    invoiceId: string,
    input: { date: string; amount: number },
  ) => ActionOutcome;
  markInvoicePaid: (id: string, accountId: string) => ActionOutcome;
  recordCashEntry: (input: {
    type: "masuk" | "keluar";
    accountId: string;
    categoryId?: string;
    projectId?: string;
    description: string;
    amount: number;
    incomeKind?: CashEntry["incomeKind"];
  }) => ActionOutcome;
  transferCash: (input: {
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    description: string;
  }) => ActionOutcome;
  createProject: (input: {
    name: string;
    clientId: string;
    contractValue: number;
    startDate: string;
    dueDate: string;
  }) => ActionOutcome;
  updateProjectStatus: (id: string, status: ProjectStatus) => ActionOutcome;
  addCategory: (input: {
    name: string;
    group: CostCategory["group"];
    section?: CostCategory["section"];
  }) => ActionOutcome;
  toggleCategoryActive: (id: string) => ActionOutcome;
  addAccount: (input: {
    name: string;
    type: CashAccount["type"];
    accountNumber: string;
    balance: number;
  }) => ActionOutcome;
  toggleAccountActive: (id: string) => ActionOutcome;
  addClient: (input: {
    name: string;
    sector: string;
    contactRole: string;
    phone: string;
    address: string;
  }) => ActionOutcome;
  toggleClientActive: (id: string) => ActionOutcome;
}

const DemoContext = createContext<DemoContextValue | null>(null);

export function DemoStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DemoState>(() => createInitialState());
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const loaded = loadDemoState();
    setState(loaded);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveDemoState(state);
  }, [state, hydrated]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.style.setProperty("--nw-accent", state.accentColor);
    document.documentElement.style.setProperty("--color-accent", state.accentColor);
  }, [state.accentColor]);

  const apply = useCallback(
    (fn: (s: DemoState) => MutationResult): ActionOutcome => {
      let outcome: ActionOutcome = { ok: true };
      setState((prev) => {
        const res = fn(prev);
        if (res.error) {
          outcome = { ok: false, error: res.error };
          return prev;
        }
        return res.state;
      });
      return outcome;
    },
    [],
  );

  const setRole = useCallback((role: OfficeRole) => {
    setState((prev) => ({ ...prev, role }));
  }, []);

  const setAccentColor = useCallback((accentColor: string) => {
    setState((prev) => ({ ...prev, accentColor }));
  }, []);

  const resetDemo = useCallback(() => {
    const fresh = clearDemoState();
    setState(fresh);
  }, []);

  const value = useMemo<DemoContextValue>(
    () => ({
      state,
      hydrated,
      setRole,
      setAccentColor,
      resetDemo,
      submitFundRequest: (input) => apply((s) => submitFundRequest(s, input)),
      approveFundRequest: (id) => apply((s) => approveFundRequest(s, id)),
      rejectFundRequest: (id, reason) =>
        apply((s) => rejectFundRequest(s, id, reason)),
      disburseFundRequest: (id, accountId) =>
        apply((s) => disburseFundRequest(s, id, accountId)),
      createInvoice: (input) => apply((s) => createInvoice(s, input)),
      createVendorBill: (input) => apply((s) => createVendorBill(s, input)),
      payVendorBill: (id, accountId) => apply((s) => payVendorBill(s, id, accountId)),
      recognizeRevenue: (invoiceId, input) =>
        apply((s) => recognizeRevenue(s, invoiceId, input)),
      markInvoicePaid: (id, accountId) =>
        apply((s) => markInvoicePaid(s, id, accountId)),
      recordCashEntry: (input) => apply((s) => recordCashEntry(s, input)),
      transferCash: (input) => apply((s) => transferCash(s, input)),
      createProject: (input) => apply((s) => createProject(s, input)),
      updateProjectStatus: (id, status) =>
        apply((s) => updateProjectStatus(s, id, status)),
      addCategory: (input) => apply((s) => addCategory(s, input)),
      toggleCategoryActive: (id) => apply((s) => toggleCategoryActive(s, id)),
      addAccount: (input) => apply((s) => addAccount(s, input)),
      toggleAccountActive: (id) => apply((s) => toggleAccountActive(s, id)),
      addClient: (input) => apply((s) => addClient(s, input)),
      toggleClientActive: (id) => apply((s) => toggleClientActive(s, id)),
    }),
    [state, hydrated, setRole, setAccentColor, resetDemo, apply],
  );

  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemoStore(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) {
    throw new Error("useDemoStore harus dipanggil di dalam DemoStoreProvider.");
  }
  return ctx;
}
