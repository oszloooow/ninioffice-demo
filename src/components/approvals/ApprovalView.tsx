"use client";

import { Input } from "@/ui/niniworks/form";
import { Button } from "@/ui/niniworks/button";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  FilePlus2,
  Loader2,
  Lock,
  Package,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import ShippingSelect from "@/components/master/ShippingSelect";
import SupplierSelect from "@/components/master/SupplierSelect";
import ProjectCombobox from "@/components/projects/ProjectCombobox";
import AttachmentDropzone from "@/components/ui/AttachmentDropzone";
import ConfirmModal from "@/components/ui/ConfirmModal";
import CurrencyInput from "@/components/ui/CurrencyInput";
import { InfoTip } from "@/components/ui/InfoTip";
import LockableCurrencyInput from "@/components/ui/LockableCurrencyInput";
import ModalShell from "@/components/ui/ModalShell";
import { formatIDR, roundPrecision } from "@/lib/accounting-math";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { exportTableToXlsx } from "@/lib/export-excel";
import {
  aggregateBreakdownTotals,
  type ApprovalItemBreakdown,
  distributeBreakdownAmountProportionally,
  generateMultiPoTitle,
  isPurchaseCategory,
  isShippingCategory,
  mergePoBreakdowns,
  removePoFromBreakdowns,
} from "@/lib/multi-po-approval";
import type { AccountDTO } from "@/services/accounting/coa-service";
import type { CompanyProfileDTO } from "@/services/admin/company-service";
import type {
  ApprovalDTO,
  EligiblePoGroupDTO,
  EligiblePoItemsResult,
} from "@/services/approvals/approval-service";
import type { DebtCodeDTO } from "@/services/master/debt-code-service";
import type { MasterDataDTO } from "@/services/master/master-service";
import type { ProjectItemDTO } from "@/services/projects/po-service";

export interface ApprovalViewProps {
  initialApprovals: ApprovalDTO[];
  initialEligiblePos: EligiblePoItemsResult;
  allProjects: ProjectItemDTO[];
  accounts: AccountDTO[];
  masterItems: MasterDataDTO[];
  debtCodes: DebtCodeDTO[];
  companyProfile: CompanyProfileDTO;
}

type ApprovalTab = "pending" | "approved" | "rejected" | "ALL";

interface CategoryConfig {
  label: string;
  defaultDebit: string;
  defaultCredit: string;
}

const CATEGORY_MAP: Record<string, CategoryConfig> = {
  PEMBELIAN_PO_PROJECT: {
    label: "Pembelian Barang / Material PO",
    defaultDebit: "1114",
    defaultCredit: "1112",
  },
  BIAYA_KIRIM_PROYEK: {
    label: "Biaya Kirim / Ekspedisi Project",
    defaultDebit: "5200",
    defaultCredit: "1112",
  },
  PEMBAYARAN_PAJAK: {
    label: "Pembayaran Pajak (PPN / PPh)",
    defaultDebit: "2400",
    defaultCredit: "1112",
  },
  BIAYA_OPERASIONAL: {
    label: "Biaya Operasional / Gaji / ATK",
    defaultDebit: "5130",
    defaultCredit: "1112",
  },
  PEMBAYARAN_HUTANG: {
    label: "Pembayaran Hutang / Cicilan",
    defaultDebit: "2100",
    defaultCredit: "1112",
  },
  KAS_KECIL: {
    label: "Kas Kecil / Operasional Kantor",
    defaultDebit: "5170",
    defaultCredit: "1112",
  },
  LAINNYA: {
    label: "Pengajuan Lain-lain",
    defaultDebit: "5170",
    defaultCredit: "1112",
  },
};

function getCategoryLabel(category: string): string {
  if (isPurchaseCategory(category)) {
    return CATEGORY_MAP.PEMBELIAN_PO_PROJECT.label;
  }
  if (isShippingCategory(category)) {
    return CATEGORY_MAP.BIAYA_KIRIM_PROYEK.label;
  }
  return CATEGORY_MAP[category]?.label || category;
}

function triggerSafeDownload(url: string, name: string): void {
  if (!isSafeAssetUrl(url, { allowPdfDataUri: true })) return;
  const link = document.createElement("a");
  link.href = url;
  link.download = name || "dokumen";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

/**
 * Fund Requisition & Approval Workbench preserving multi-PO breakdown selection,
 * locked sibling rows, DP balance settlement indicators, company bank prefill,
 * deterministic `APR-*` journal posting, and safe attachment previews.
 */
export default function ApprovalView({
  initialApprovals,
  initialEligiblePos,
  allProjects,
  accounts,
  masterItems: initialMasterItems,
  debtCodes,
  companyProfile,
}: ApprovalViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, hasPermission, isSuperOrDev, refreshNavBadges } = useUser();
  const consumedQueryRef = useRef<string>("");

  const canCreate = hasPermission("approvals.create");
  const canDecide = hasPermission("approvals.decide");
  const canDelete = hasPermission("approvals.delete");

  const [approvalsList, setApprovalsList] =
    useState<ApprovalDTO[]>(initialApprovals);
  const [eligiblePos, setEligiblePos] =
    useState<EligiblePoItemsResult>(initialEligiblePos);
  const [masterItems, setMasterItems] =
    useState<MasterDataDTO[]>(initialMasterItems);

  const [activeTab, setActiveTab] = useState<ApprovalTab>("pending");
  const [searchQuery, setSearchQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Master-backed dropdown lists
  const bankMasterList = useMemo(
    () =>
      masterItems
        .filter((m) => m.kind === "BANK" && m.active)
        .sort((a, b) => a.name.localeCompare(b.name, "id")),
    [masterItems]
  );

  const supplierList = useMemo(
    () => masterItems.filter((m) => m.kind === "SUPPLIER" && m.active),
    [masterItems]
  );

  const shippingMasterList = useMemo(
    () => masterItems.filter((m) => m.kind === "SHIPPING" && m.active),
    [masterItems]
  );

  const postableAccounts = useMemo(
    () => accounts.filter((a) => !a.isHeader),
    [accounts]
  );

  const cashBankAccounts = useMemo(
    () =>
      postableAccounts.filter(
        (a) =>
          a.code === "1111" ||
          a.code === "1112" ||
          a.code === "1113" ||
          (a.code.startsWith("111") &&
            a.code !== "1114" &&
            a.code !== "1115" &&
            a.code !== "1116")
      ),
    [postableAccounts]
  );
  const [showAdvancedCoa, setShowAdvancedCoa] = useState(false);

  const defaultCompanyBankName = useMemo(() => {
    if (companyProfile.bankName?.trim()) return companyProfile.bankName.trim();
    return bankMasterList[0]?.name || "";
  }, [companyProfile.bankName, bankMasterList]);

  const defaultCompanyAccountNumber = useMemo(() => {
    if (companyProfile.bankAccountNumber?.trim()) {
      return companyProfile.bankAccountNumber.trim();
    }
    return bankMasterList[0]?.accountNumber || "";
  }, [companyProfile.bankAccountNumber, bankMasterList]);

  const defaultCompanyAccountHolder = useMemo(() => {
    if (companyProfile.bankAccountHolder?.trim()) {
      return companyProfile.bankAccountHolder.trim();
    }
    return companyProfile.name || user.name || "";
  }, [companyProfile.bankAccountHolder, companyProfile.name, user.name]);

  // Projects presented in ProjectCombobox: keep eligible PO items (including locked siblings)
  // for PEMBELIAN_PO_PROJECT, and allProjects for other categories.
  const eligibleProjectCodesSet = useMemo(() => {
    const s = new Set<string>();
    for (const group of eligiblePos.groups) {
      for (const it of group.items) {
        s.add(it.projectCode);
      }
    }
    return s;
  }, [eligiblePos.groups]);

  const comboboxProjects = useMemo(() => {
    const eligibleItems = allProjects.filter((p) =>
      eligibleProjectCodesSet.has(p.code)
    );
    return eligibleItems.length > 0 ? eligibleItems : allProjects;
  }, [allProjects, eligibleProjectCodesSet]);

  // New Request Form State
  const [showNewForm, setShowNewForm] = useState(false);
  const [formDate, setFormDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [category, setCategory] = useState<string>("PEMBELIAN_PO_PROJECT");
  const [isDp, setIsDp] = useState(false);
  const [projectCode, setProjectCode] = useState("");
  const [customProjectCode, setCustomProjectCode] = useState("");
  const [selectedPoKeys, setSelectedPoKeys] = useState<string[]>([]);
  const [itemBreakdowns, setItemBreakdowns] = useState<ApprovalItemBreakdown[]>(
    []
  );
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [isAmountLocked, setIsAmountLocked] = useState(true);
  const [vendorName, setVendorName] = useState("");
  const [taxPaymentType, setTaxPaymentType] = useState<
    "PPN_MASA_2400" | "PAJAK_LAIN_5180"
  >("PPN_MASA_2400");
  const [selectedDebtAccount, setSelectedDebtAccount] = useState("2100");

  // Shipping form fields
  const [shippingStage, setShippingStage] = useState<
    "INBOUND_KANTOR" | "OUTBOUND_PLANT"
  >("OUTBOUND_PLANT");
  const [shippingType, setShippingType] = useState<"LOKAL" | "IMPOR">("LOKAL");
  const [shippingCourier, setShippingCourier] = useState("");
  const [shippingTrackingNum, setShippingTrackingNum] = useState("");
  const [shippingMarkingCode, setShippingMarkingCode] = useState("");
  const [shippingOriginTracking, setShippingOriginTracking] = useState("");
  const [sjNumber, setSjNumber] = useState("");
  const [shippingSelectedProjects, setShippingSelectedProjects] = useState<
    string[]
  >([]);
  const [shippingItemSearch, setShippingItemSearch] = useState("");
  const [customShippingAllocations, setCustomShippingAllocations] = useState<
    Record<string, number>
  >({});

  // Bank prefill state (dynamic from companyProfile + master_data)
  const [targetBankName, setTargetBankName] = useState(defaultCompanyBankName);
  const [targetAccountNumber, setTargetAccountNumber] = useState(
    defaultCompanyAccountNumber
  );
  const [targetAccountHolder, setTargetAccountHolder] = useState(
    defaultCompanyAccountHolder
  );
  const [requestAttachmentUrl, setRequestAttachmentUrl] = useState("");
  const [requestAttachmentName, setRequestAttachmentName] = useState("");

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Detail & Decision Modal State
  const [selectedDetailItem, setSelectedDetailItem] =
    useState<ApprovalDTO | null>(null);
  const [revDebit, setRevDebit] = useState("1114");
  const [revCredit, setRevCredit] = useState("1112");
  const [revNotes, setRevNotes] = useState("");
  const [transferProofUrl, setTransferProofUrl] = useState("");
  const [transferProofName, setTransferProofName] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [decisionAction, setDecisionAction] = useState<
    "approved" | "rejected" | null
  >(null);

  // Preview & Delete Confirm Modals
  const [activePreviewDoc, setActivePreviewDoc] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApprovalDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const refreshData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [appRes, eligRes] = await Promise.all([
        fetch("/api/approvals", { cache: "no-store" }),
        fetch("/api/approvals?mode=eligible-pos", { cache: "no-store" }),
      ]);
      if (appRes.ok) {
        const appJson = (await appRes.json()) as {
          ok?: boolean;
          approvals?: ApprovalDTO[];
        };
        if (appJson.ok && Array.isArray(appJson.approvals)) {
          setApprovalsList(appJson.approvals);
        }
      }
      if (eligRes.ok) {
        const eligJson = (await eligRes.json()) as {
          ok?: boolean;
          groups?: EligiblePoGroupDTO[];
          items?: EligiblePoItemsResult["items"];
        };
        if (eligJson.ok && Array.isArray(eligJson.groups)) {
          setEligiblePos({
            groups: eligJson.groups,
            items: eligJson.items ?? [],
          });
        }
      }
      void refreshNavBadges();
    } catch {
      setGlobalError("Gagal memuat ulang data pengajuan dana.");
    } finally {
      setRefreshing(false);
    }
  }, [refreshNavBadges]);

  async function quickAddMasterItem(
    kind: "SUPPLIER" | "SHIPPING",
    name: string
  ): Promise<MasterDataDTO | void> {
    const res = await fetch("/api/master", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, name }),
    });
    const json = (await res.json()) as {
      ok?: boolean;
      item?: MasterDataDTO;
      error?: string;
    };
    if (!res.ok || !json.ok || !json.item) {
      throw new Error(json.error || `Gagal menambah ${kind.toLowerCase()}.`);
    }
    setMasterItems((prev) => [...prev, json.item!]);
    return json.item;
  }

  function buildBreakdownsForPoKeyOrCode(
    keyOrCode: string
  ): ApprovalItemBreakdown[] {
    const clean = keyOrCode.trim();
    const matchedGroup = eligiblePos.groups.find(
      (g) =>
        g.poKey === clean ||
        g.poNumber === clean ||
        g.items.some((i) => i.projectCode === clean)
    );

    if (matchedGroup) {
      return matchedGroup.items.map((item) => {
        const isLocked = Boolean(item.isLocked);
        return {
          projectCode: item.projectCode,
          itemName: item.itemName,
          qty: item.qty,
          unit: item.unit || "EA",
          poUnitPrice: item.poUnitPrice,
          poTotal: item.poTotal,
          buyUnitPrice: isLocked ? item.buyUnitPrice : 0,
          buyTotal: isLocked ? item.buyTotal : 0,
          selected: !isLocked,
          isLocked,
          lockReason: item.lockReason,
          canSettleDpBalance: item.canSettleDpBalance,
          remainingDpInfo: item.remainingDpInfo,
          vendorName: item.supplierName || "",
          targetBankName,
          targetAccountNumber,
          targetAccountHolder,
          poNumber: item.poNumber || matchedGroup.poNumber,
          plant: item.plant || matchedGroup.plant,
        };
      });
    }

    // Fallback to allProjects if PO group wasn't in eligible list
    const targetProj = allProjects.find((p) => p.code === clean);
    if (!targetProj) return [];
    const samePo = targetProj.poNumber
      ? allProjects.filter(
          (p) => (p.poNumber || "").trim() === targetProj.poNumber?.trim()
        )
      : [targetProj];

    return samePo.map((p) => ({
      projectCode: p.code,
      itemName: p.name,
      qty: p.qty,
      unit: p.unit || "EA",
      poUnitPrice: p.poUnitPrice,
      poTotal: p.poTotalBeforeTax,
      buyUnitPrice: 0,
      buyTotal: 0,
      selected: p.operationalStatus !== "DIBATALKAN",
      isLocked:
        p.operationalStatus === "DIBATALKAN" ||
        p.operationalStatus === "SELESAI",
      lockReason:
        p.operationalStatus === "DIBATALKAN"
          ? "Dibatalkan"
          : p.operationalStatus === "SELESAI"
            ? "Sudah Cair"
            : null,
      poNumber: p.poNumber || "",
      plant: p.plant || "",
    }));
  }

  function syncTitleAndAmount(
    bList: ApprovalItemBreakdown[],
    code: string,
    poKeys: string[]
  ) {
    const totals = aggregateBreakdownTotals(bList);
    const activeItems = bList.filter((x) => !x.isLocked && x.selected !== false);
    const poList = Array.from(
      new Set(
        activeItems
          .map((x) => x.poNumber)
          .filter((v): v is string => Boolean(v))
          .concat(
            poKeys.map((k) => {
              const g = eligiblePos.groups.find((grp) => grp.poKey === k);
              return g?.poNumber || k;
            })
          )
      )
    );

    if (poList.length > 1) {
      setTitle(generateMultiPoTitle(poList, activeItems.length));
    } else if (activeItems.length > 1) {
      setTitle(
        `Pembelian PO ${poList[0] || code} (${activeItems.length} Item: ${activeItems
          .map((x) => x.projectCode)
          .join(", ")})`
      );
    } else if (activeItems.length === 1) {
      const only = activeItems[0]!;
      setTitle(
        `Material [${only.projectCode}] PO ${only.poNumber || only.projectCode} ${only.itemName}`
      );
    }

    setAmount(totals.totalBuyAmount > 0 ? String(totals.totalBuyAmount) : "");
  }

  useEffect(() => {
    const sig = searchParams.toString();
    if (!sig || consumedQueryRef.current === sig) return;

    const poIdParam = searchParams.get("poId");
    const newShippingParam = searchParams.get("newShipping");
    const codesParam = searchParams.get("codes");
    const approvalIdParam = searchParams.get("approvalId");

    if (approvalIdParam) {
      const target = approvalsList.find(
        (a) => a.id.toLowerCase() === approvalIdParam.trim().toLowerCase()
      );
      if (target) {
        consumedQueryRef.current = sig;
        setActiveTab("ALL");
        openDetailModal(target);
        router.replace("/approvals", { scroll: false });
      }
      return;
    }

    if (newShippingParam && codesParam && canCreate) {
      const shipType: "LOKAL" | "IMPOR" =
        newShippingParam.toUpperCase() === "IMPOR" ? "IMPOR" : "LOKAL";
      const parsedCodes = codesParam
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      if (parsedCodes.length > 0) {
        consumedQueryRef.current = sig;
        setShowNewForm(true);
        setCategory("BIAYA_KIRIM_PROYEK");
        setShippingStage(
          shipType === "IMPOR" ? "INBOUND_KANTOR" : "OUTBOUND_PLANT"
        );
        setShippingType(shipType);
        setShippingSelectedProjects(parsedCodes);
        const matched = allProjects.filter((p) => parsedCodes.includes(p.code));
        const poList = Array.from(
          new Set(matched.map((p) => p.poNumber).filter(Boolean))
        );
        const poText = poList.length > 0 ? ` (${poList.join(", ")})` : "";
        setTitle(
          `Biaya Kirim ${shipType === "IMPOR" ? "Impor" : "Lokal"} Lumpsum - ${parsedCodes.length} Item${poText}`
        );
        router.replace("/approvals", { scroll: false });
      }
      return;
    }

    if (poIdParam && canCreate) {
      const needle = poIdParam.trim().toLowerCase();
      const group = eligiblePos.groups.find(
        (g) =>
          g.poKey.toLowerCase() === needle ||
          (g.poNumber || "").toLowerCase() === needle ||
          g.items.some(
            (it) => (it.internalPoCode || "").toLowerCase() === needle
          )
      );
      if (group) {
        consumedQueryRef.current = sig;
        setShowNewForm(true);
        setCategory("PEMBELIAN_PO_PROJECT");
        setSelectedPoKeys([group.poKey]);
        const bList: ApprovalItemBreakdown[] = group.items.map((it) => ({
          projectCode: it.projectCode,
          poNumber: it.poNumber || group.poNumber || undefined,
          itemName: it.itemName,
          qty: it.qty || 1,
          unit: it.unit || "EA",
          poUnitPrice: it.poUnitPrice || 0,
          poTotal: it.poTotal || 0,
          buyUnitPrice: it.buyUnitPrice || 0,
          buyTotal: it.buyTotal || 0,
          selected: !it.isLocked,
          isLocked: it.isLocked,
          lockReason: it.lockReason || undefined,
          plant: it.plant || "",
        }));
        setItemBreakdowns(bList);
        const firstUnlocked =
          group.items.find((it) => !it.isLocked) ?? group.items[0];
        if (firstUnlocked) setProjectCode(firstUnlocked.projectCode);
        syncTitleAndAmount(bList, firstUnlocked?.projectCode || "", [
          group.poKey,
        ]);
        router.replace("/approvals", { scroll: false });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, approvalsList, eligiblePos.groups, allProjects, canCreate]);

  function handleTogglePoKey(poKey: string, primaryCode: string) {
    setIsAmountLocked(true);
    const cleanKey = poKey.trim();
    if (!cleanKey) return;

    const exists = selectedPoKeys.includes(cleanKey);
    if (exists) {
      const nextKeys = selectedPoKeys.filter((k) => k !== cleanKey);
      const nextBreakdowns = removePoFromBreakdowns(
        itemBreakdowns,
        cleanKey,
        allProjects
      );
      setSelectedPoKeys(nextKeys);
      setItemBreakdowns(nextBreakdowns);
      if (nextKeys.length === 0) {
        setProjectCode("");
        setTitle("");
        setAmount("");
      } else {
        const nextPrimary =
          nextBreakdowns.find((b) => !b.isLocked)?.projectCode ||
          nextBreakdowns[0]?.projectCode ||
          "";
        setProjectCode(nextPrimary);
        syncTitleAndAmount(nextBreakdowns, nextPrimary, nextKeys);
      }
    } else {
      const nextKeys = [...selectedPoKeys, cleanKey];
      const newRows = buildBreakdownsForPoKeyOrCode(primaryCode || cleanKey);
      const nextBreakdowns = mergePoBreakdowns(itemBreakdowns, newRows);
      setSelectedPoKeys(nextKeys);
      setItemBreakdowns(nextBreakdowns);
      setProjectCode(primaryCode || newRows[0]?.projectCode || "");
      syncTitleAndAmount(
        nextBreakdowns,
        primaryCode || newRows[0]?.projectCode || "",
        nextKeys
      );
    }
  }

  function handleSelectProject(code: string) {
    setProjectCode(code);
    setIsAmountLocked(true);

    if (category === "PEMBAYARAN_HUTANG") {
      const debt = debtCodes.find((d) => d.code === code);
      if (debt?.accountCode) {
        setSelectedDebtAccount(debt.accountCode);
      }
      return;
    }

    if (category === "PEMBELIAN_PO_PROJECT" && code) {
      const proj = allProjects.find((p) => p.code === code);
      const poKey =
        proj?.internalPoCode ||
        (proj?.poNumber || "").trim() ||
        proj?.code ||
        code;
      const nextKeys = [poKey];
      const bList = buildBreakdownsForPoKeyOrCode(code);
      setSelectedPoKeys(nextKeys);
      setItemBreakdowns(bList);
      syncTitleAndAmount(bList, code, nextKeys);
      if (proj?.supplierName && !vendorName) {
        setVendorName(proj.supplierName);
      }
    } else {
      setSelectedPoKeys([]);
      setItemBreakdowns([]);
    }
  }

  function toggleBreakdownSelection(idx: number, checked: boolean) {
    setItemBreakdowns((prev) => {
      const next = prev.map((row, i) => {
        if (row.isLocked) return { ...row, selected: false };
        if (i === idx) {
          return checked
            ? { ...row, selected: true }
            : { ...row, selected: false, buyUnitPrice: 0, buyTotal: 0 };
        }
        return row;
      });
      syncTitleAndAmount(next, projectCode, selectedPoKeys);
      return next;
    });
  }

  function updateBreakdownItem(
    idx: number,
    field: "buyUnitPrice" | "buyTotal",
    val: number
  ) {
    setItemBreakdowns((prev) => {
      const next = prev.map((row, i) => {
        if (i !== idx || row.isLocked) return row;
        const qty = row.qty > 0 ? row.qty : 1;
        if (field === "buyUnitPrice") {
          const buyTotal = roundPrecision(qty * val);
          return { ...row, buyUnitPrice: val, buyTotal };
        }
        const buyUnitPrice = roundPrecision(val / qty);
        return { ...row, buyTotal: val, buyUnitPrice };
      });
      syncTitleAndAmount(next, projectCode, selectedPoKeys);
      return next;
    });
  }

  function handleBankSelectChange(bankName: string) {
    setTargetBankName(bankName);
    const matched = bankMasterList.find(
      (b) => b.name.trim().toLowerCase() === bankName.trim().toLowerCase()
    );
    if (matched?.accountNumber && !targetAccountNumber) {
      setTargetAccountNumber(matched.accountNumber);
    }
  }

  const shippingCandidateProjects = useMemo(
    () =>
      allProjects.filter(
        (p) =>
          (p.name || p.poNumber) && p.operationalStatus !== "DIBATALKAN"
      ),
    [allProjects]
  );

  const filteredShippingCandidates = useMemo(() => {
    const q = shippingItemSearch.trim().toLowerCase();
    if (!q) return shippingCandidateProjects;
    return shippingCandidateProjects.filter((p) =>
      `${p.code} ${p.name} ${p.poNumber || ""} ${p.plant || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [shippingCandidateProjects, shippingItemSearch]);

  function handleToggleShippingProject(code: string) {
    setShippingSelectedProjects((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsedAmount = Number(amount || 0);
    if (!title.trim()) {
      setFormError("Judul / keterangan pengajuan wajib diisi.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError("Nominal pengajuan harus lebih besar dari Rp 0.");
      return;
    }
    if (
      requestAttachmentUrl &&
      !isSafeAssetUrl(requestAttachmentUrl, { allowPdfDataUri: true })
    ) {
      setFormError(
        "URL lampiran nota tidak aman. Gunakan path '/', http(s), atau unggah file gambar/PDF."
      );
      return;
    }

    const catConfig = CATEGORY_MAP[category] ?? CATEGORY_MAP.LAINNYA;
    const resolvedProjectCode =
      projectCode === "__CUSTOM__"
        ? customProjectCode.trim().toUpperCase()
        : projectCode;

    let resolvedDebit = catConfig.defaultDebit;
    if (category === "PEMBAYARAN_PAJAK") {
      resolvedDebit = taxPaymentType === "PPN_MASA_2400" ? "2400" : "5180";
    } else if (category === "PEMBAYARAN_HUTANG" && selectedDebtAccount) {
      resolvedDebit = selectedDebtAccount;
    }

    let payload: Record<string, unknown>;
    if (category === "BIAYA_KIRIM_PROYEK") {
      const shippingBreakdowns =
        shippingSelectedProjects.length > 0
          ? shippingSelectedProjects.map((pCode) => {
              const targetP = allProjects.find((p) => p.code === pCode);
              const customVal = customShippingAllocations[pCode];
              const costPerItem =
                customVal && customVal > 0
                  ? customVal
                  : roundPrecision(
                      parsedAmount / shippingSelectedProjects.length
                    );
              return {
                projectCode: pCode,
                itemName: targetP?.name || pCode,
                qty: targetP?.qty || 1,
                unit: targetP?.unit || "EA",
                poUnitPrice: targetP?.poUnitPrice || 0,
                poTotal: targetP?.poTotalBeforeTax || 0,
                buyUnitPrice: 0,
                buyTotal: 0,
                allocatedShippingCost: costPerItem,
                selected: true,
                shippingStage,
                sjNumber: sjNumber || undefined,
              };
            })
          : undefined;

      payload = {
        date: formDate,
        title: title.trim(),
        description: description.trim() || null,
        category,
        amount: parsedAmount,
        projectCode:
          shippingSelectedProjects.length === 1
            ? shippingSelectedProjects[0]
            : resolvedProjectCode || null,
        vendorName: vendorName || null,
        shippingStage,
        shippingType:
          shippingStage === "INBOUND_KANTOR" ? shippingType : "LOKAL",
        shippingCourier: shippingCourier || null,
        trackingNumber: shippingTrackingNum || null,
        sjNumber: shippingStage === "OUTBOUND_PLANT" ? sjNumber || null : null,
        markingCode:
          shippingStage === "INBOUND_KANTOR" && shippingType === "IMPOR"
            ? shippingMarkingCode || null
            : null,
        originTrackingCode:
          shippingStage === "INBOUND_KANTOR" && shippingType === "IMPOR"
            ? shippingOriginTracking || null
            : null,
        itemBreakdowns: shippingBreakdowns,
        targetBankName: targetBankName || null,
        targetAccountNumber: targetAccountNumber || null,
        targetAccountHolder: targetAccountHolder || null,
        requestAttachmentUrl: requestAttachmentUrl || null,
        requestAttachmentName: requestAttachmentName || null,
        debitAccount: resolvedDebit,
        creditAccount: catConfig.defaultCredit,
        autoPostToHpp: false,
      };
    } else {
      const selectedBreakdowns = itemBreakdowns.filter(
        (b) => !b.isLocked && b.selected !== false
      );
      if (
        category === "PEMBELIAN_PO_PROJECT" &&
        selectedBreakdowns.length === 0 &&
        !resolvedProjectCode
      ) {
        setFormError("Pilih minimal 1 PO / item proyek yang masih terbuka.");
        return;
      }

      const finalTitle =
        isDp && !title.trim().startsWith("[DP]")
          ? `[DP] ${title.trim()}`
          : title.trim();

      const allPos = Array.from(
        new Set(
          selectedBreakdowns
            .map((b) => b.poNumber)
            .filter((v): v is string => Boolean(v))
        )
      );

      payload = {
        date: formDate,
        title: finalTitle,
        description: description.trim() || null,
        category,
        isDp: category === "PEMBELIAN_PO_PROJECT" ? isDp : false,
        amount: parsedAmount,
        projectCode:
          selectedBreakdowns.length === 1
            ? selectedBreakdowns[0]!.projectCode
            : resolvedProjectCode || null,
        poNumber: allPos.join(", ") || null,
        vendorName: vendorName || null,
        itemBreakdowns:
          category === "PEMBELIAN_PO_PROJECT" && selectedBreakdowns.length > 0
            ? selectedBreakdowns
            : undefined,
        targetBankName: targetBankName || null,
        targetAccountNumber: targetAccountNumber || null,
        targetAccountHolder: targetAccountHolder || null,
        requestAttachmentUrl: requestAttachmentUrl || null,
        requestAttachmentName: requestAttachmentName || null,
        debitAccount: resolvedDebit,
        creditAccount: catConfig.defaultCredit,
        autoPostToHpp: false,
      };
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        approval?: ApprovalDTO;
      };
      if (!res.ok || !json.ok) {
        setFormError(json.error || "Gagal mengirim pengajuan dana.");
        return;
      }

      setTitle("");
      setDescription("");
      setAmount("");
      setIsDp(false);
      setProjectCode("");
      setSelectedPoKeys([]);
      setItemBreakdowns([]);
      setShippingSelectedProjects([]);
      setShippingCourier("");
      setShippingTrackingNum("");
      setShippingMarkingCode("");
      setShippingOriginTracking("");
      setSjNumber("");
      setRequestAttachmentUrl("");
      setRequestAttachmentName("");
      setShowNewForm(false);

      await refreshData();
    } catch {
      setFormError("Terjadi kesalahan jaringan saat mengirim pengajuan.");
    } finally {
      setSubmitting(false);
    }
  }

  function openDetailModal(item: ApprovalDTO) {
    setSelectedDetailItem(item);
    setModalError(null);
    setShowAdvancedCoa(false);
    setRevDebit(
      isPurchaseCategory(item.category)
        ? "1114"
        : isShippingCategory(item.category)
          ? item.debitAccount && item.debitAccount !== "1114"
            ? item.debitAccount
            : "5200"
          : item.debitAccount || "5170"
    );
    const preferredCredit =
      item.creditAccount ||
      (companyProfile.bankName?.toLowerCase().includes("mandiri")
        ? "1112"
        : "1112");
    setRevCredit(preferredCredit);
    setRevNotes(item.reviewNotes || "Disetujui & telah ditransfer.");
    setTransferProofUrl(item.transferProofUrl || "");
    setTransferProofName(item.transferProofName || "");
  }

  async function submitDecision(decision: "approved" | "rejected") {
    if (!selectedDetailItem || submitting) return;
    setModalError(null);

    if (
      transferProofUrl &&
      !isSafeAssetUrl(transferProofUrl, { allowPdfDataUri: true })
    ) {
      setModalError(
        "URL bukti transfer tidak aman. Gunakan unggahan file gambar/PDF yang valid."
      );
      return;
    }

    setSubmitting(true);
    setDecisionAction(decision);
    try {
      const res = await fetch(
        `/api/approvals/${encodeURIComponent(selectedDetailItem.id)}/decide`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            decision,
            debitAccount: revDebit,
            creditAccount: revCredit,
            reviewNotes: revNotes,
            transferProofUrl: transferProofUrl || null,
            transferProofName: transferProofName || null,
            autoPostToHpp: false,
          }),
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setModalError(json.error || "Gagal memproses keputusan approval.");
        return;
      }

      setSelectedDetailItem(null);
      await refreshData();
    } catch {
      setModalError("Terjadi kesalahan jaringan saat memproses approval.");
    } finally {
      setSubmitting(false);
      setDecisionAction(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setGlobalError(null);
    try {
      const res = await fetch(
        `/api/approvals/${encodeURIComponent(deleteTarget.id)}`,
        {
          method: "DELETE",
        }
      );
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setGlobalError(json.error || "Gagal menghapus pengajuan dana.");
        setDeleteTarget(null);
        return;
      }
      setDeleteTarget(null);
      await refreshData();
    } catch {
      setGlobalError("Terjadi kesalahan jaringan saat menghapus pengajuan.");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let pendingAmount = 0;
    for (const a of approvalsList) {
      if (a.status === "pending") {
        pending += 1;
        pendingAmount = roundPrecision(pendingAmount + a.amount);
      } else if (a.status === "approved") {
        approved += 1;
      } else {
        rejected += 1;
      }
    }
    return {
      pending,
      approved,
      rejected,
      all: approvalsList.length,
      pendingAmount,
    };
  }, [approvalsList]);

  const filteredApprovals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return approvalsList.filter((a) => {
      if (activeTab !== "ALL" && a.status !== activeTab) return false;
      if (!q) return true;
      const hay = [
        a.id,
        a.title,
        a.projectCode ?? "",
        a.poNumber ?? "",
        a.vendorName ?? "",
        a.requestedByName ?? "",
        a.targetBankName ?? "",
        ...a.itemBreakdowns.map((b) => `${b.projectCode} ${b.itemName}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [approvalsList, activeTab, searchQuery]);

  function handleExportCsv() {
    const headers = [
      "ID Pengajuan",
      "Tanggal",
      "Judul Pengajuan",
      "Kategori",
      "DP",
      "Kode Proyek",
      "No PO",
      "Nominal Pengajuan",
      "Bank Penerima",
      "Nomor Rekening",
      "Atas Nama",
      "Status",
      "Diajukan Oleh",
      "Direviu Oleh",
      "Tanggal Review",
      "No Jurnal",
    ];
    const rows = filteredApprovals.map((a) => [
      a.id,
      a.date,
      a.title,
      getCategoryLabel(a.category),
      a.isDp ? "YA" : "TIDAK",
      a.projectCode || "-",
      a.poNumber || "-",
      a.amount,
      a.targetBankName || "-",
      a.targetAccountNumber || "-",
      a.targetAccountHolder || "-",
      a.status.toUpperCase(),
      a.requestedByName || a.requestedBy,
      a.reviewedByName || a.reviewedBy || "-",
      a.reviewedAt || "-",
      a.journalTxId || "-",
    ]);
    void exportTableToXlsx(
      `Pengajuan_Dana_${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  }

  const breakdownTotals = useMemo(
    () => aggregateBreakdownTotals(itemBreakdowns),
    [itemBreakdowns]
  );

  const isSelfReviewBlocked = Boolean(
    selectedDetailItem &&
      !isSuperOrDev &&
      selectedDetailItem.requestedBy.trim().toLowerCase() ===
        user.username.trim().toLowerCase()
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <h1 className="text-xl font-bold text-ink">
            Pengajuan Dana &amp; Approval
          </h1>
          <InfoTip text="Ajukan pembelian barang PO (termasuk DP & pelunasan), biaya kirim, pajak, atau operasional. Persetujuan pembelian otomatis memposting jurnal Debit 1114 / Kredit Bank (tanpa HPP 5100)." />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="unstyled"
            type="button"
            onClick={() => void refreshData()}
            disabled={refreshing}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-canvas text-slate-700 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </Button>

          <Button variant="unstyled"
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition"
          >
            <Download className="w-4 h-4" />
            <span>Export Excel</span>
          </Button>

          {canCreate && (
            <Button variant="unstyled"
              type="button"
              onClick={() => {
                setFormError(null);
                setShowNewForm((v) => !v);
              }}
              className="px-4 py-2 rounded-xl bg-accent-strong hover:bg-accent-strong-hover text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <FilePlus2 className="w-4 h-4" />
              <span>{showNewForm ? "Tutup Form" : "+ Buat Pengajuan"}</span>
            </Button>
          )}
        </div>
      </div>

      {globalError && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{globalError}</span>
          </div>
          <Button variant="unstyled"
            type="button"
            onClick={() => setGlobalError(null)}
            className="p-1 rounded hover:bg-rose-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-line rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-ink-subtle uppercase">
              Menunggu
            </div>
            <div className="text-lg font-extrabold text-amber-600">
              {counts.pending}
            </div>
          </div>
          <Clock className="w-6 h-6 text-amber-500/70" />
        </div>
        <div className="bg-white border border-line rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-ink-subtle uppercase">
              Nominal Pending
            </div>
            <div className="text-base font-extrabold text-ink font-mono">
              {formatIDR(counts.pendingAmount)}
            </div>
          </div>
          <CreditCard className="w-6 h-6 text-blue-500/70" />
        </div>
        <div className="bg-white border border-line rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-ink-subtle uppercase">
              Disetujui
            </div>
            <div className="text-lg font-extrabold text-emerald-600">
              {counts.approved}
            </div>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-500/70" />
        </div>
        <div className="bg-white border border-line rounded-xl p-3 flex items-center justify-between">
          <div>
            <div className="text-[10px] font-bold text-ink-subtle uppercase">
              Ditolak
            </div>
            <div className="text-lg font-extrabold text-rose-600">
              {counts.rejected}
            </div>
          </div>
          <XCircle className="w-6 h-6 text-rose-500/70" />
        </div>
      </div>

      {/* Create Fund Request Form */}
      {showNewForm && canCreate && (
        <div className="bg-white border-2 border-accent/30 rounded-2xl p-4 sm:p-5 shadow-md space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-bold text-ink">
              Form Pengajuan Dana &amp; Rekening Transfer
            </h2>
            <Button variant="unstyled"
              type="button"
              onClick={() => setShowNewForm(false)}
              className="text-ink-subtle hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleSubmitRequest} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex flex-col justify-end">
                <label className="text-[11px] font-bold text-ink-muted mb-1">
                  Keperluan Pengajuan
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setCategory(nextCat);
                    setProjectCode("");
                    setSelectedPoKeys([]);
                    setItemBreakdowns([]);
                    setFormError(null);
                  }}
                  className="w-full h-10 px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-bold"
                >
                  {Object.entries(CATEGORY_MAP).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-end">
                {category === "PEMBAYARAN_PAJAK" ? (
                  <>
                    <label className="text-[11px] font-bold text-ink-muted mb-1">
                      Jenis Setoran Pajak
                    </label>
                    <select
                      value={taxPaymentType}
                      onChange={(e) =>
                        setTaxPaymentType(
                          e.target.value as "PPN_MASA_2400" | "PAJAK_LAIN_5180"
                        )
                      }
                      className="w-full h-10 px-3 py-2 text-xs border border-blue-400 rounded-lg bg-accent-soft/50 font-bold text-blue-900"
                    >
                      <option value="PPN_MASA_2400">
                        Pelunasan PPN Masa (Akun 2400)
                      </option>
                      <option value="PAJAK_LAIN_5180">
                        Beban Pajak Lainnya / PPh (Akun 5180)
                      </option>
                    </select>
                  </>
                ) : category === "BIAYA_KIRIM_PROYEK" ? (
                  <>
                    <label className="text-[11px] font-bold text-ink-muted mb-1">
                      Pengiriman Proyek
                    </label>
                    <div className="w-full h-10 px-3 py-2 text-xs border border-blue-300 rounded-lg bg-accent-soft/60 font-semibold text-blue-900 flex items-center justify-between">
                      <span>Pilih barang di daftar bawah</span>
                      <Truck className="w-4 h-4 text-accent-strong shrink-0" />
                    </div>
                  </>
                ) : (
                  <>
                    <label className="flex items-center justify-between text-[11px] font-bold text-ink-muted mb-1">
                      <span>
                        {category === "PEMBELIAN_PO_PROJECT"
                          ? "Pilih PO (Bisa Multi-PO)"
                          : category === "PEMBAYARAN_HUTANG"
                            ? "Kode Hutang / Piutang"
                            : "Kode Project / Hutang"}
                      </span>
                    </label>
                    <ProjectCombobox
                      value={projectCode}
                      onChange={handleSelectProject}
                      projects={comboboxProjects}
                      category={category}
                      debtCodes={debtCodes}
                      customCode={customProjectCode}
                      onCustomCodeChange={setCustomProjectCode}
                      multiPo={category === "PEMBELIAN_PO_PROJECT"}
                      selectedPoKeys={selectedPoKeys}
                      onTogglePoKey={handleTogglePoKey}
                      onRemovePoKey={(k) => handleTogglePoKey(k, "")}
                      isDebtOnly={category === "PEMBAYARAN_HUTANG"}
                    />
                  </>
                )}
              </div>

              <div className="flex flex-col justify-end">
                <label className="text-[11px] font-bold text-ink-muted mb-1">
                  Tanggal Pengajuan
                </label>
                <Input unstyled
                  type="date"
                  required
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full h-10 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 flex flex-col justify-end">
                <label className="text-[11px] font-bold text-ink-muted mb-1">
                  Judul / Keterangan Transaksi
                </label>
                <Input unstyled
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Contoh: Pembelian Material PO / Ongkos Kirim / Bayar Pajak"
                  className="w-full h-10 px-3 py-2 text-xs border border-slate-300 rounded-lg font-semibold"
                />
              </div>

              <div className="flex flex-col justify-end">
                <label className="flex items-center justify-between text-[11px] font-bold text-blue-900 mb-1">
                  <span>Total Pengajuan (Rp)</span>
                  {category === "PEMBELIAN_PO_PROJECT" &&
                    itemBreakdowns.length > 0 && (
                      <span className="text-[10px] text-accent-strong font-normal">
                        {isAmountLocked ? "Auto-Sum Item" : "Override Manual"}
                      </span>
                    )}
                </label>
                {category === "PEMBELIAN_PO_PROJECT" &&
                itemBreakdowns.length > 0 ? (
                  <LockableCurrencyInput
                    value={amount}
                    onChange={(val) => {
                      const num = val > 0 ? val : 0;
                      setAmount(num > 0 ? String(num) : "");
                      setItemBreakdowns((prev) =>
                        distributeBreakdownAmountProportionally(num, prev)
                      );
                    }}
                    isLocked={isAmountLocked}
                    onToggleLock={setIsAmountLocked}
                    onResetToAuto={() =>
                      syncTitleAndAmount(
                        itemBreakdowns,
                        projectCode,
                        selectedPoKeys
                      )
                    }
                    placeholder="0"
                    badgeLabel="Proporsional"
                    inputClassName="h-9 font-extrabold text-blue-950"
                  />
                ) : (
                  <CurrencyInput
                    required
                    value={amount}
                    onChange={(val) => setAmount(val > 0 ? String(val) : "")}
                    placeholder="0"
                    className="w-full h-10 px-3 py-2 text-xs border border-blue-400 rounded-lg bg-accent-soft/50 font-extrabold text-blue-950"
                  />
                )}
              </div>
            </div>

            {category === "PEMBELIAN_PO_PROJECT" && (
              <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-bold text-amber-900">
                  <input
                    type="checkbox"
                    checked={isDp}
                    onChange={(e) => setIsDp(e.target.checked)}
                    className="w-4 h-4 text-amber-600 rounded border-amber-300 cursor-pointer"
                  />
                  <span>Tandai sebagai Uang Muka / DP Supplier</span>
                </label>
                <span className="text-[11px] text-amber-700">
                  {isDp
                    ? "Jurnal mencatat DP (Debit 1114) dan item tetap terbuka untuk 1x pengajuan pelunasan sisa."
                    : "Centang hanya jika pembayaran ini masih tahap uang muka / DP."}
                </span>
              </div>
            )}

            {/* Multi-Item PO Breakdown Table with Locked Sibling Reference Rows */}
            {category === "PEMBELIAN_PO_PROJECT" &&
              itemBreakdowns.length > 0 && (
                <div className="p-4 rounded-xl bg-accent-soft/50 border border-accent/30 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-extrabold uppercase text-indigo-900">
                        Rincian Item PO ({itemBreakdowns.length} Barang)
                      </div>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        Item yang sudah diproses atau terkunci tetap ditampilkan
                        sebagai referensi dan tidak dapat dipilih ulang.
                      </p>
                    </div>
                    <div className="bg-white border border-accent/30 px-3 py-1.5 rounded-xl text-right">
                      <span className="text-[10px] text-ink-muted block uppercase font-bold">
                        Item Terpilih
                      </span>
                      <span className="text-xs font-mono font-extrabold text-indigo-900">
                        {breakdownTotals.selectedCount} dari{" "}
                        {breakdownTotals.totalCount} item
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto bg-white rounded-xl border border-accent/30">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="bg-indigo-100/70 text-indigo-950 border-b border-accent/30">
                          <th className="py-2 px-2 text-center font-bold">
                            Pilih
                          </th>
                          <th className="py-2 px-2.5 text-left font-bold">
                            Kode
                          </th>
                          <th className="py-2 px-2.5 text-left font-bold">
                            Nama Barang / Item PO
                          </th>
                          <th className="py-2 px-2 text-center font-bold">
                            Qty
                          </th>
                          <th className="py-2 px-2.5 text-right font-bold">
                            Kontrak PO
                          </th>
                          <th className="py-2 px-2.5 text-right font-bold bg-amber-50 text-amber-900">
                            Harga Beli Satuan
                          </th>
                          <th className="py-2 px-2.5 text-right font-bold bg-amber-100/60 text-amber-950">
                            Harga Beli Total
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {itemBreakdowns.map((b, idx) => {
                          const locked = Boolean(b.isLocked);
                          const checked = !locked && b.selected !== false;
                          return (
                            <tr
                              key={b.projectCode}
                              className={
                                locked
                                  ? "bg-slate-100/80 text-ink-muted border-l-4 border-l-amber-500"
                                  : checked
                                    ? "hover:bg-canvas"
                                    : "opacity-50 bg-canvas"
                              }
                            >
                              <td className="py-2 px-2 text-center">
                                {locked ? (
                                  <span
                                    title={b.lockReason || "Item terkunci"}
                                    className="inline-flex items-center justify-center cursor-not-allowed"
                                  >
                                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                                  </span>
                                ) : (
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) =>
                                      toggleBreakdownSelection(
                                        idx,
                                        e.target.checked
                                      )
                                    }
                                    className="cursor-pointer"
                                  />
                                )}
                              </td>
                              <td className="py-2 px-2.5 font-mono font-extrabold text-accent-strong">
                                {b.projectCode}
                              </td>
                              <td className="py-2 px-2.5">
                                <div className="font-semibold text-ink">
                                  {b.itemName}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  {b.poNumber && (
                                    <span className="px-1.5 py-0.5 rounded bg-accent-soft text-blue-800 text-[10px] font-mono font-bold border border-accent/30">
                                      PO {b.poNumber}
                                    </span>
                                  )}
                                  {locked && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-900 bg-amber-100 border border-amber-300 px-2 py-0.5 rounded-md">
                                      <Lock className="w-2.5 h-2.5 text-amber-700" />
                                      Terkunci ({b.lockReason || "Diproses"})
                                    </span>
                                  )}
                                  {!locked && b.canSettleDpBalance && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-indigo-900 bg-indigo-100 border border-indigo-300 px-2 py-0.5 rounded-md">
                                      Pelunasan DP (Terbayar{" "}
                                      {formatIDR(
                                        b.remainingDpInfo?.dpPaidAmount ?? 0
                                      )}
                                      )
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-center font-mono text-ink-muted">
                                {b.qty} {b.unit}
                              </td>
                              <td className="py-2 px-2.5 text-right font-mono font-bold text-ink">
                                {formatIDR(b.poTotal)}
                              </td>
                              <td className="py-1.5 px-2 bg-amber-50/40 text-right">
                                {locked ? (
                                  <div className="px-2 py-1 text-right font-mono text-xs text-ink-subtle bg-slate-200/50 rounded border border-line select-none">
                                    {b.buyUnitPrice
                                      ? formatIDR(b.buyUnitPrice)
                                      : "-"}
                                  </div>
                                ) : (
                                  <CurrencyInput
                                    disabled={!checked}
                                    value={b.buyUnitPrice || ""}
                                    onChange={(val) =>
                                      updateBreakdownItem(
                                        idx,
                                        "buyUnitPrice",
                                        val
                                      )
                                    }
                                    placeholder="0"
                                    className="w-28 px-2 py-1 text-right font-mono font-extrabold text-amber-950 border border-amber-400 rounded bg-white"
                                  />
                                )}
                              </td>
                              <td className="py-1.5 px-2 bg-amber-100/40 text-right">
                                {locked ? (
                                  <div className="px-2 py-1 text-right font-mono text-xs font-bold text-ink-subtle bg-slate-200/50 rounded border border-line select-none">
                                    {b.buyTotal ? formatIDR(b.buyTotal) : "-"}
                                  </div>
                                ) : (
                                  <CurrencyInput
                                    disabled={!checked}
                                    value={b.buyTotal || ""}
                                    onChange={(val) =>
                                      updateBreakdownItem(idx, "buyTotal", val)
                                    }
                                    placeholder="0"
                                    className="w-32 px-2 py-1 text-right font-mono font-extrabold text-rose-700 border border-amber-400 rounded bg-white"
                                  />
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 font-extrabold text-ink border-t border-slate-300">
                          <td colSpan={4} className="py-2 px-2.5 text-right">
                            TOTAL ITEM TERPILIH ({breakdownTotals.selectedCount}{" "}
                            Aktif, {breakdownTotals.lockedCount} Terkunci):
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-ink">
                            {formatIDR(breakdownTotals.totalPoAmount)}
                          </td>
                          <td className="py-2 px-2.5 text-right text-[10px] text-amber-900">
                            Total Modal Beli:
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono text-amber-950 bg-amber-100">
                            {formatIDR(breakdownTotals.totalBuyAmount)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              )}

            {/* Shipping Configuration */}
            {category === "BIAYA_KIRIM_PROYEK" && (
              <div className="p-4 rounded-xl bg-accent-soft/70 border border-accent/30 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-accent/30">
                  <span className="text-xs font-extrabold uppercase text-blue-950 flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-accent-strong" />
                    Pengaturan Pengiriman &amp; Ekspedisi Proyek
                  </span>
                  <div className="inline-flex rounded-xl bg-blue-100 p-1 gap-1">
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setShippingStage("OUTBOUND_PLANT")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 ${
                        shippingStage === "OUTBOUND_PLANT"
                          ? "bg-blue-700 text-white"
                          : "text-blue-900"
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Kirim ke Plant (Outbound)</span>
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setShippingStage("INBOUND_KANTOR")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center gap-1 ${
                        shippingStage === "INBOUND_KANTOR"
                          ? "bg-blue-700 text-white"
                          : "text-blue-900"
                      }`}
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>Masuk Kantor (Inbound)</span>
                    </Button>
                  </div>
                </div>

                {shippingStage === "INBOUND_KANTOR" && (
                  <div className="flex items-center gap-2">
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setShippingType("LOKAL")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        shippingType === "LOKAL"
                          ? "bg-amber-700 text-white"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      Lokal
                    </Button>
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setShippingType("IMPOR")}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                        shippingType === "IMPOR"
                          ? "bg-amber-700 text-white"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      Kargo Impor
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 mb-1 block">
                      Kurir / Ekspedisi
                    </label>
                    <ShippingSelect
                      value={shippingCourier}
                      onChange={(name) => setShippingCourier(name)}
                      shippingItems={shippingMasterList}
                      onQuickAdd={(name) =>
                        quickAddMasterItem("SHIPPING", name)
                      }
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-slate-700 mb-1 block">
                      Nomor Resi / AWB
                    </label>
                    <Input unstyled
                      type="text"
                      value={shippingTrackingNum}
                      onChange={(e) => setShippingTrackingNum(e.target.value)}
                      placeholder="Cth: JNE-TRK-102938"
                      className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white font-mono"
                    />
                  </div>
                  {shippingStage === "OUTBOUND_PLANT" ? (
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 mb-1 block">
                        Nomor Surat Jalan (SJ)
                      </label>
                      <Input unstyled
                        type="text"
                        value={sjNumber}
                        onChange={(e) => setSjNumber(e.target.value)}
                        placeholder="Cth: SJ-DEMO-2026-001"
                        className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white font-mono"
                      />
                    </div>
                  ) : shippingType === "IMPOR" ? (
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 mb-1 block">
                        Marking Code / Tracking Asal
                      </label>
                      <Input unstyled
                        type="text"
                        value={shippingMarkingCode}
                        onChange={(e) => setShippingMarkingCode(e.target.value)}
                        placeholder="Cth: IMP-01"
                        className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white font-mono"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-ink">
                      Item Proyek Dikirim ({shippingSelectedProjects.length}{" "}
                      Terpilih)
                    </span>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-2.5 top-2" />
                      <Input unstyled
                        type="text"
                        value={shippingItemSearch}
                        onChange={(e) => setShippingItemSearch(e.target.value)}
                        placeholder="Cari kode / PO / nama..."
                        className="h-8 pl-8 pr-2.5 text-[11px] border border-slate-300 rounded-lg bg-white w-52"
                      />
                    </div>
                  </div>
                  <div className="max-h-52 overflow-y-auto bg-white rounded-xl border border-line divide-y divide-slate-100">
                    {filteredShippingCandidates.map((p) => {
                      const checked = shippingSelectedProjects.includes(p.code);
                      return (
                        <label
                          key={p.code}
                          className={`flex items-center justify-between p-2.5 hover:bg-canvas cursor-pointer ${
                            checked ? "bg-accent-soft/60" : ""
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                handleToggleShippingProject(p.code)
                              }
                              className="cursor-pointer"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono font-bold text-blue-800">
                                  {p.code}
                                </span>
                                {p.poNumber && (
                                  <span className="text-[10px] bg-slate-100 px-1.5 py-0.5 rounded font-mono">
                                    PO {p.poNumber}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-700 truncate">
                                {p.name}
                              </div>
                            </div>
                          </div>
                          {checked && (
                            <div onClick={(e) => e.stopPropagation()}>
                              <CurrencyInput
                                value={customShippingAllocations[p.code] || ""}
                                placeholder="Auto"
                                onChange={(val) =>
                                  setCustomShippingAllocations((prev) => ({
                                    ...prev,
                                    [p.code]: val,
                                  }))
                                }
                                className="w-24 px-2 py-1 text-right font-mono text-xs border border-blue-300 rounded bg-white"
                              />
                            </div>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Target Bank & Attachment Section */}
            <div className="p-3.5 rounded-xl bg-canvas border border-line space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase text-ink-muted">
                Supplier, Rekening Pencairan &amp; Lampiran Nota
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Nama Supplier / Toko Penerima
                </label>
                <SupplierSelect
                  value={vendorName}
                  onChange={setVendorName}
                  suppliers={supplierList}
                  onQuickAdd={(name) => quickAddMasterItem("SUPPLIER", name)}
                  placeholder="Pilih atau cari supplier..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-ink-muted mb-1 block">
                    Nama Bank (Prefill Perusahaan)
                  </label>
                  <select
                    value={targetBankName}
                    onChange={(e) => handleBankSelectChange(e.target.value)}
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white font-semibold"
                  >
                    <option value="">-- Pilih Bank --</option>
                    {companyProfile.bankName &&
                      !bankMasterList.some(
                        (b) =>
                          b.name.toLowerCase() ===
                          companyProfile.bankName?.toLowerCase()
                      ) && (
                        <option value={companyProfile.bankName}>
                          {companyProfile.bankName}
                        </option>
                      )}
                    {bankMasterList.map((b) => (
                      <option key={b.id} value={b.name}>
                        {b.name} {b.code ? `(${b.code})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-ink-muted mb-1 block">
                    Nomor Rekening
                  </label>
                  <Input unstyled
                    type="text"
                    value={targetAccountNumber}
                    onChange={(e) => setTargetAccountNumber(e.target.value)}
                    placeholder="Nomor rekening..."
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-ink-muted mb-1 block">
                    Atas Nama Rekening
                  </label>
                  <Input unstyled
                    type="text"
                    value={targetAccountHolder}
                    onChange={(e) => setTargetAccountHolder(e.target.value)}
                    placeholder="Pemilik rekening..."
                    className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white font-semibold"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-line">
                <Input unstyled
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Catatan tambahan (opsional)..."
                  className="flex-1 h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white"
                />
                <div className="w-full sm:w-80 shrink-0">
                  <AttachmentDropzone
                    category="APPROVAL_REQUEST"
                    valueUrl={requestAttachmentUrl}
                    valueName={requestAttachmentName}
                    onChange={(url, name) => {
                      setRequestAttachmentUrl(url);
                      setRequestAttachmentName(name);
                    }}
                    onError={setFormError}
                    compact
                    listenWindowPaste={showNewForm && !selectedDetailItem}
                    placeholder="Upload Nota / Bukti (atau Ctrl+V)"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button variant="unstyled"
                type="button"
                onClick={() => setShowNewForm(false)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-ink-muted font-semibold cursor-pointer"
              >
                Batal
              </Button>
              <Button variant="unstyled"
                type="submit"
                disabled={submitting}
                className="px-5 py-2 bg-accent-strong hover:bg-accent-strong-hover text-white font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Kirim Pengajuan</span>
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* Tabs & Search */}
      <div className="bg-white border border-line rounded-2xl p-4 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="inline-flex flex-wrap gap-1.5 bg-slate-100 p-1 rounded-xl">
            {(
              [
                { key: "pending", label: `Menunggu (${counts.pending})` },
                { key: "approved", label: `Disetujui (${counts.approved})` },
                { key: "rejected", label: `Ditolak (${counts.rejected})` },
                { key: "ALL", label: `Semua (${counts.all})` },
              ] as const
            ).map((t) => (
              <Button variant="unstyled"
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  activeTab === t.key
                    ? "bg-white text-ink shadow-xs"
                    : "text-ink-muted hover:text-ink"
                }`}
              >
                {t.label}
              </Button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-subtle absolute left-3 top-2.5" />
            <Input unstyled
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ID, judul, PO, kode proyek..."
              className="h-9 pl-8 pr-3 text-xs border border-slate-300 rounded-xl bg-white w-full sm:w-64"
            />
          </div>
        </div>

        {filteredApprovals.length === 0 ? (
          <div className="text-center py-8 text-xs text-ink-subtle">
            Tidak ada pengajuan dana pada tab ini.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredApprovals.map((req) => (
              <div
                key={req.id}
                className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  req.status === "pending"
                    ? "border-amber-200 bg-amber-50/30"
                    : "border-line bg-white"
                }`}
              >
                <div className="space-y-1 text-xs min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        req.status === "approved"
                          ? "bg-emerald-100 text-emerald-800"
                          : req.status === "rejected"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {req.status === "approved"
                        ? "DISETUJUI"
                        : req.status === "rejected"
                          ? "DITOLAK"
                          : "MENUNGGU"}
                    </span>
                    {req.isDp && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 font-mono font-bold text-[10px]">
                        DP
                      </span>
                    )}
                    {req.projectCode && (
                      <span className="px-2 py-0.5 rounded bg-accent-strong text-white font-mono font-bold text-[10px]">
                        {req.projectCode}
                      </span>
                    )}
                    <span className="font-bold text-ink truncate">
                      {req.title}
                    </span>
                    <span className="text-[11px] text-ink-subtle">
                      oleh {req.requestedByName || req.requestedBy} ({req.date})
                    </span>
                  </div>

                  <div className="text-[11px] text-ink-muted flex flex-wrap items-center gap-2">
                    <span>{getCategoryLabel(req.category)}</span>
                    <span>|</span>
                    <span className="font-mono">
                      Jurnal: D {req.debitAccount} / K {req.creditAccount}
                    </span>
                    {req.journalTxId && (
                      <span className="font-mono font-bold text-emerald-700">
                        ({req.journalTxId})
                      </span>
                    )}
                  </div>

                  {(req.targetBankName || req.targetAccountNumber) && (
                    <div className="text-[11px] text-slate-700 font-mono bg-white px-2 py-0.5 rounded border border-line inline-block">
                      Transfer: <b>{req.targetBankName}</b>{" "}
                      {req.targetAccountNumber}{" "}
                      {req.targetAccountHolder
                        ? `a/n ${req.targetAccountHolder}`
                        : ""}
                    </div>
                  )}

                  {req.itemBreakdowns.length > 0 && (
                    <div className="pt-1 flex flex-wrap gap-1.5">
                      {req.itemBreakdowns.map((b, idx) => (
                        <span
                          key={`${b.projectCode}-${idx}`}
                          className="px-2 py-0.5 rounded bg-canvas border border-line text-[10px] font-mono text-slate-700"
                        >
                          <b>{b.projectCode || "-"}</b>:{" "}
                          {b.buyTotal > 0
                            ? formatIDR(b.buyTotal)
                            : b.allocatedShippingCost
                              ? formatIDR(b.allocatedShippingCost)
                              : b.itemName}
                        </span>
                      ))}
                    </div>
                  )}

                  {(req.requestAttachmentUrl || req.transferProofUrl) && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      {req.requestAttachmentUrl &&
                        isSafeAssetUrl(req.requestAttachmentUrl, {
                          allowPdfDataUri: true,
                        }) && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() =>
                              setActivePreviewDoc({
                                url: req.requestAttachmentUrl!,
                                name: req.requestAttachmentName || "Bukti-Nota",
                              })
                            }
                            className="px-2 py-0.5 rounded bg-accent-soft border border-accent/30 text-accent-strong text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-blue-100"
                          >
                            <Paperclip className="w-3 h-3" />
                            <span>
                              Nota: {req.requestAttachmentName || "Lihat"}
                            </span>
                          </Button>
                        )}
                      {req.transferProofUrl &&
                        isSafeAssetUrl(req.transferProofUrl, {
                          allowPdfDataUri: true,
                        }) && (
                          <Button variant="unstyled"
                            type="button"
                            onClick={() =>
                              setActivePreviewDoc({
                                url: req.transferProofUrl!,
                                name:
                                  req.transferProofName || "Bukti-Transfer",
                              })
                            }
                            className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-100"
                          >
                            <Eye className="w-3 h-3" />
                            <span>
                              Bukti TF: {req.transferProofName || "Lihat"}
                            </span>
                          </Button>
                        )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                  <div className="text-base font-extrabold text-ink font-mono">
                    {formatIDR(req.amount)}
                  </div>
                  <Button variant="unstyled"
                    type="button"
                    onClick={() => openDetailModal(req)}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>
                      {req.status === "pending" && canDecide
                        ? "Review"
                        : "Detail"}
                    </span>
                  </Button>
                  {canDelete && (
                    <Button variant="unstyled"
                      type="button"
                      onClick={() => setDeleteTarget(req)}
                      className="p-1.5 rounded-lg text-ink-subtle hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Hapus Pengajuan"
                      aria-label="Hapus Pengajuan"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Unified Detail & Review Modal */}
      {selectedDetailItem && (
        <ModalShell
          title={`Detail Pengajuan: ${selectedDetailItem.title}`}
          subtitle={`${selectedDetailItem.id} · ${getCategoryLabel(selectedDetailItem.category)}`}
          size="lg"
          onClose={() => {
            setModalError(null);
            setSelectedDetailItem(null);
          }}
          footer={
            <div className="flex flex-wrap items-center justify-between w-full gap-2">
              <Button variant="unstyled"
                type="button"
                onClick={() => {
                  setModalError(null);
                  setSelectedDetailItem(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-bold text-xs hover:bg-canvas cursor-pointer"
              >
                Tutup
              </Button>
              {selectedDetailItem.status === "pending" && canDecide && (
                <div className="flex items-center gap-2">
                  <Button variant="unstyled"
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitDecision("rejected")}
                    className="px-4 py-2 rounded-xl border border-rose-300 text-rose-700 font-bold text-xs cursor-pointer hover:bg-rose-50 disabled:opacity-50 inline-flex items-center gap-1.5"
                  >
                    {decisionAction === "rejected" && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    <span>Tolak Pengajuan</span>
                  </Button>
                  <Button variant="unstyled"
                    type="button"
                    disabled={submitting || isSelfReviewBlocked}
                    onClick={() => void submitDecision("approved")}
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer shadow-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {decisionAction === "approved" ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Approve &amp; Posting Jurnal</span>
                  </Button>
                </div>
              )}
            </div>
          }
        >
          <div className="space-y-4 text-xs">
            {modalError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="p-4 rounded-xl bg-canvas border border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2.5 py-1 rounded-full text-[11px] font-extrabold ${
                      selectedDetailItem.status === "approved"
                        ? "bg-emerald-100 text-emerald-800"
                        : selectedDetailItem.status === "rejected"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {selectedDetailItem.status === "approved"
                      ? "DISETUJUI"
                      : selectedDetailItem.status === "rejected"
                        ? "DITOLAK"
                        : "MENUNGGU PERSETUJUAN"}
                  </span>
                  <span className="font-mono text-ink-muted font-bold">
                    {selectedDetailItem.id}
                  </span>
                  {selectedDetailItem.isDp && (
                    <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 font-bold text-[10px]">
                      DP / UANG MUKA
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-ink-muted mt-1">
                  Diajukan pada <b>{selectedDetailItem.date}</b> oleh{" "}
                  <b>
                    {selectedDetailItem.requestedByName ||
                      selectedDetailItem.requestedBy}
                  </b>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase font-bold text-ink-subtle">
                  Total Nominal Pengajuan
                </div>
                <div className="text-xl font-extrabold text-ink font-mono">
                  {formatIDR(selectedDetailItem.amount)}
                </div>
              </div>
            </div>

            {selectedDetailItem.projectCode && (
              <div className="p-3 rounded-xl bg-accent-soft/70 border border-accent/30 flex items-center justify-between">
                <span className="text-[11px] font-bold text-blue-900 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-accent-strong" />
                  Proyek Terkait: [{selectedDetailItem.projectCode}]
                </span>
                {selectedDetailItem.poNumber && (
                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-900 font-mono font-bold text-[10px]">
                    PO {selectedDetailItem.poNumber}
                  </span>
                )}
              </div>
            )}

            {selectedDetailItem.itemBreakdowns.length > 0 && (
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-100 border-b border-line text-ink-muted font-bold">
                    <tr>
                      <th className="py-2 px-3">Kode / Item</th>
                      <th className="py-2 px-2 text-center">Qty</th>
                      <th className="py-2 px-3 text-right">Harga Satuan</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {selectedDetailItem.itemBreakdowns.map((b, idx) => (
                      <tr key={`${b.projectCode}-${idx}`}>
                        <td className="py-2 px-3">
                          <span className="font-mono font-bold text-blue-900 mr-1.5">
                            [{b.projectCode || "-"}]
                          </span>
                          <span>{b.itemName}</span>
                        </td>
                        <td className="py-2 px-2 text-center font-mono">
                          {b.qty} {b.unit}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {formatIDR(b.buyUnitPrice)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold">
                          {formatIDR(
                            b.buyTotal > 0
                              ? b.buyTotal
                              : b.allocatedShippingCost || 0
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="p-3.5 rounded-xl border border-line bg-white space-y-2">
              <div className="text-[11px] font-extrabold uppercase text-ink-muted flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                <span>Tujuan Pembayaran &amp; Lampiran</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-ink-subtle block text-[10px]">
                    Bank Tujuan
                  </span>
                  <span className="font-bold text-ink">
                    {selectedDetailItem.targetBankName || "-"}
                  </span>
                </div>
                <div>
                  <span className="text-ink-subtle block text-[10px]">
                    Nomor Rekening
                  </span>
                  <span className="font-mono font-bold text-ink">
                    {selectedDetailItem.targetAccountNumber || "-"}
                  </span>
                </div>
                <div>
                  <span className="text-ink-subtle block text-[10px]">
                    Atas Nama
                  </span>
                  <span className="font-semibold text-ink">
                    {selectedDetailItem.targetAccountHolder || "-"}
                  </span>
                </div>
                <div>
                  <span className="text-ink-subtle block text-[10px]">
                    Vendor / Supplier
                  </span>
                  <span className="font-semibold text-ink">
                    {selectedDetailItem.vendorName || "-"}
                  </span>
                </div>
              </div>

              {selectedDetailItem.requestAttachmentUrl &&
                isSafeAssetUrl(selectedDetailItem.requestAttachmentUrl, {
                  allowPdfDataUri: true,
                }) && (
                  <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] text-ink-muted font-medium">
                      Lampiran Nota Pengajuan:
                    </span>
                    <div className="flex items-center gap-2">
                      <Button variant="unstyled"
                        type="button"
                        onClick={() =>
                          setActivePreviewDoc({
                            url: selectedDetailItem.requestAttachmentUrl!,
                            name:
                              selectedDetailItem.requestAttachmentName ||
                              "Nota-Pengajuan",
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-accent-soft border border-accent/30 text-accent-strong text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Lihat Nota</span>
                      </Button>
                      <Button variant="unstyled"
                        type="button"
                        onClick={() =>
                          triggerSafeDownload(
                            selectedDetailItem.requestAttachmentUrl!,
                            selectedDetailItem.requestAttachmentName ||
                              "Nota-Pengajuan"
                          )
                        }
                        className="p-1 rounded-lg hover:bg-slate-100 text-ink-muted cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
            </div>

            {selectedDetailItem.status === "pending" && canDecide && (
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-300 space-y-3">
                <div className="font-extrabold text-xs text-emerald-950 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Review &amp; Posting Jurnal (APR-{selectedDetailItem.id})</span>
                </div>

                {isSelfReviewBlocked && (
                  <div className="p-2.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-[11px]">
                    Pemisahan tugas (Segregation of Duties): Pengaju tidak dapat
                    menyetujui pengajuannya sendiri kecuali Superadmin.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Rekening Bank Sumber Pembayaran
                    </label>
                    <select
                      value={revCredit}
                      onChange={(e) => setRevCredit(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
                    >
                      {(cashBankAccounts.length > 0
                        ? cashBankAccounts
                        : postableAccounts
                      ).map((a) => (
                        <option key={a.code} value={a.code}>
                          {a.code} — {a.name}
                        </option>
                      ))}
                    </select>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-ink-muted">
                        Pos Jurnal Otomatis:{" "}
                        <strong className="font-mono text-ink">
                          Debit{" "}
                          {isPurchaseCategory(selectedDetailItem.category)
                            ? "1114 (Piutang dalam Barang)"
                            : `${revDebit} (${postableAccounts.find((a) => a.code === revDebit)?.name || "Akun Target"})`}
                        </strong>
                      </span>
                      {(isSuperOrDev || hasPermission("journal.create")) && (
                        <Button variant="unstyled"
                          type="button"
                          onClick={() => setShowAdvancedCoa((prev) => !prev)}
                          className="text-[11px] font-bold text-accent-strong hover:underline cursor-pointer"
                        >
                          {showAdvancedCoa
                            ? "Sembunyikan Override COA"
                            : "Pengaturan Akun Jurnal Lanjutan (Override COA)"}
                        </Button>
                      )}
                    </div>
                  </div>

                  {showAdvancedCoa && (
                    <>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Akun Debit (Aset / Beban)
                        </label>
                        {isPurchaseCategory(selectedDetailItem.category) ? (
                          <div className="h-9 px-3 flex items-center rounded-xl border border-slate-300 bg-slate-100 text-slate-700 font-mono font-bold">
                            1114 — Piutang dalam Barang (Terkunci, Non-HPP)
                          </div>
                        ) : (
                          <select
                            value={revDebit}
                            onChange={(e) => setRevDebit(e.target.value)}
                            className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-xl bg-white"
                          >
                            {postableAccounts.map((a) => (
                              <option key={a.code} value={a.code}>
                                {a.code} — {a.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Override Akun Kredit (Semua COA)
                        </label>
                        <select
                          value={revCredit}
                          onChange={(e) => setRevCredit(e.target.value)}
                          className="w-full h-9 px-2.5 text-xs border border-slate-300 rounded-xl bg-white"
                        >
                          {postableAccounts.map((a) => (
                            <option key={a.code} value={a.code}>
                              {a.code} — {a.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Catatan Persetujuan / Penolakan
                    </label>
                    <Input unstyled
                      type="text"
                      value={revNotes}
                      onChange={(e) => setRevNotes(e.target.value)}
                      placeholder="Catatan review..."
                      className="w-full h-9 px-3 text-xs border border-slate-300 rounded-xl bg-white"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-emerald-200/80">
                  <AttachmentDropzone
                    label="Lampiran Bukti Transfer Bank (Opsional, Bisa Ctrl+V)"
                    category="APPROVAL_PROOF"
                    valueUrl={transferProofUrl}
                    valueName={transferProofName}
                    onChange={(url, name) => {
                      setTransferProofUrl(url);
                      setTransferProofName(name);
                    }}
                    onError={setModalError}
                    compact
                    listenWindowPaste={Boolean(selectedDetailItem)}
                  />
                </div>
              </div>
            )}

            {selectedDetailItem.status !== "pending" && (
              <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
                <div className="text-[11px] font-extrabold uppercase text-emerald-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Informasi Review &amp; Jurnal</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div>
                    <span className="text-ink-subtle block text-[10px]">
                      Direviu Oleh
                    </span>
                    <span className="font-bold text-ink">
                      {selectedDetailItem.reviewedByName ||
                        selectedDetailItem.reviewedBy ||
                        "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-subtle block text-[10px]">
                      Tanggal Review
                    </span>
                    <span className="font-mono text-ink">
                      {selectedDetailItem.reviewedAt || "-"}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-subtle block text-[10px]">
                      Jurnal D / K
                    </span>
                    <span className="font-mono font-bold text-ink">
                      D {selectedDetailItem.debitAccount} / K{" "}
                      {selectedDetailItem.creditAccount}
                    </span>
                  </div>
                  <div>
                    <span className="text-ink-subtle block text-[10px]">
                      No Jurnal
                    </span>
                    <span className="font-mono font-bold text-emerald-800">
                      {selectedDetailItem.journalTxId || "-"}
                    </span>
                  </div>
                </div>
                {selectedDetailItem.reviewNotes && (
                  <p className="text-slate-700 italic pt-1 border-t border-emerald-200/60">
                    {selectedDetailItem.reviewNotes}
                  </p>
                )}
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {/* Safe Asset Preview Modal */}
      {activePreviewDoc &&
        isSafeAssetUrl(activePreviewDoc.url, { allowPdfDataUri: true }) && (
          <ModalShell
            title={`Pratinjau Dokumen: ${activePreviewDoc.name}`}
            size="lg"
            onClose={() => setActivePreviewDoc(null)}
          >
            <div className="flex flex-col items-center justify-center min-h-[300px]">
              {activePreviewDoc.url.startsWith("data:application/pdf") ||
              activePreviewDoc.url.toLowerCase().endsWith(".pdf") ? (
                <iframe
                  src={activePreviewDoc.url}
                  title={activePreviewDoc.name}
                  className="w-full h-[65vh] rounded-xl border border-line"
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activePreviewDoc.url}
                  alt={activePreviewDoc.name}
                  className="max-h-[65vh] w-auto rounded-xl border border-line object-contain"
                />
              )}
            </div>
          </ModalShell>
        )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <ConfirmModal
          isOpen={true}
          title="Hapus Pengajuan Dana"
          message={`Hapus pengajuan "${deleteTarget.title}" (${formatIDR(deleteTarget.amount)})? Jurnal terkait (${deleteTarget.journalTxId || `APR-${deleteTarget.id}`}) juga akan dihapus permanen.`}
          variant="danger"
          confirmLabel="Hapus"
          cancelLabel="Batal"
          loading={deleting}
          onConfirm={() => void handleConfirmDelete()}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
