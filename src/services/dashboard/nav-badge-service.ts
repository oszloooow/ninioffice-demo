import { and, desc, eq, ilike, isNotNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { approvals, projects, purchaseOrders } from "@/db/schema";
import { hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { listInvoicingQueue } from "@/services/invoicing/invoicing-service";

export interface NavQueueCounts {
  pendingApprovals: number;
  readyToInvoice: number;
  undisbursedInvoiced: number;
}

export interface GlobalSearchPoHit {
  id: string;
  poNumber: string;
  clientName: string;
  plant: string;
  disbursementStatus: string;
  href: string;
}

export interface GlobalSearchProjectHit {
  code: string;
  name: string;
  poNumber: string | null;
  internalPoCode: string | null;
  trackingNumber: string | null;
  workStatus: string;
  href: string;
}

export interface GlobalSearchInvoiceHit {
  poId: string;
  poNumber: string;
  invoiceNumber: string;
  clientName: string;
  disbursementStatus: string;
  href: string;
}

export interface GlobalSearchApprovalHit {
  id: string;
  title: string;
  category: string;
  status: string;
  amount: number;
  poNumber: string | null;
  href: string;
}

export interface GlobalSearchResultsDTO {
  purchaseOrders: GlobalSearchPoHit[];
  projects: GlobalSearchProjectHit[];
  invoices: GlobalSearchInvoiceHit[];
  approvals: GlobalSearchApprovalHit[];
}

export const EMPTY_NAV_QUEUE_COUNTS: NavQueueCounts = {
  pendingApprovals: 0,
  readyToInvoice: 0,
  undisbursedInvoiced: 0,
};

/**
 * Computes lightweight sidebar/mobile queue counts gated by the user's RBAC permissions.
 */
export async function getNavQueueCounts(
  session: SessionContext
): Promise<NavQueueCounts> {
  const canApprovals = hasPermission(session, "approvals.read");
  const canInvoicing = hasPermission(session, "invoicing.read");
  const canDisbursements = hasPermission(session, "disbursements.read");

  let pendingApprovals = 0;
  let readyToInvoice = 0;
  let undisbursedInvoiced = 0;

  const tasks: Promise<void>[] = [];

  if (canApprovals) {
    tasks.push(
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(approvals)
        .where(eq(approvals.status, "pending"))
        .then(([row]) => {
          pendingApprovals = Number(row?.count ?? 0);
        })
    );
  }

  if (canInvoicing || canDisbursements) {
    tasks.push(
      listInvoicingQueue().then((queue) => {
        if (canInvoicing) {
          readyToInvoice = queue.totals.readyCount;
        }
        if (canDisbursements) {
          undisbursedInvoiced = queue.alreadyInvoiced.filter(
            (g) => !g.aggregate.isCair && g.aggregate.status !== "DIBATALKAN"
          ).length;
        }
      })
    );
  }

  await Promise.all(tasks);

  return {
    pendingApprovals,
    readyToInvoice,
    undisbursedInvoiced,
  };
}

/**
 * Searches POs, project items, invoices, and approvals filtered strictly by user RBAC permissions.
 * Returns empty arrays when query length is fewer than 2 characters.
 */
export async function searchGlobalEntities(
  rawQuery: string,
  session: SessionContext
): Promise<GlobalSearchResultsDTO> {
  const q = rawQuery.trim();
  if (q.length < 2) {
    return {
      purchaseOrders: [],
      projects: [],
      invoices: [],
      approvals: [],
    };
  }

  const pattern = `%${q}%`;
  const canProjects = hasPermission(session, "projects.read");
  const canInvoicing = hasPermission(session, "invoicing.read");
  const canApprovals = hasPermission(session, "approvals.read");

  const [poHits, projHits, invHits, aprHits] = await Promise.all([
    canProjects
      ? db
          .select({
            id: purchaseOrders.id,
            poNumber: purchaseOrders.poNumber,
            clientName: purchaseOrders.clientName,
            plant: purchaseOrders.plant,
            disbursementStatus: purchaseOrders.disbursementStatus,
          })
          .from(purchaseOrders)
          .where(
            or(
              ilike(purchaseOrders.id, pattern),
              ilike(purchaseOrders.poNumber, pattern),
              ilike(purchaseOrders.clientName, pattern),
              ilike(purchaseOrders.plant, pattern),
              ilike(purchaseOrders.vsoNumber, pattern)
            )
          )
          .orderBy(desc(purchaseOrders.updatedAt))
          .limit(5)
      : Promise.resolve([]),

    canProjects
      ? db
          .select({
            code: projects.code,
            name: projects.name,
            poNumber: projects.poNumber,
            internalPoCode: projects.internalPoCode,
            trackingNumber: projects.trackingNumber,
            workStatus: projects.workStatus,
          })
          .from(projects)
          .where(
            or(
              ilike(projects.code, pattern),
              ilike(projects.name, pattern),
              ilike(projects.mmNumber, pattern),
              ilike(projects.trackingNumber, pattern),
              ilike(projects.supplierName, pattern),
              ilike(projects.markingCode, pattern)
            )
          )
          .orderBy(desc(projects.updatedAt))
          .limit(5)
      : Promise.resolve([]),

    canInvoicing
      ? db
          .select({
            id: purchaseOrders.id,
            poNumber: purchaseOrders.poNumber,
            invoiceNumber: purchaseOrders.invoiceNumber,
            clientName: purchaseOrders.clientName,
            disbursementStatus: purchaseOrders.disbursementStatus,
          })
          .from(purchaseOrders)
          .where(
            and(
              isNotNull(purchaseOrders.invoiceNumber),
              ne(purchaseOrders.invoiceNumber, ""),
              or(
                ilike(purchaseOrders.invoiceNumber, pattern),
                ilike(purchaseOrders.taxInvoiceNumber, pattern),
                ilike(purchaseOrders.poNumber, pattern),
                ilike(purchaseOrders.clientName, pattern)
              )
            )
          )
          .orderBy(desc(purchaseOrders.updatedAt))
          .limit(5)
      : Promise.resolve([]),

    canApprovals
      ? db
          .select({
            id: approvals.id,
            title: approvals.title,
            category: approvals.category,
            status: approvals.status,
            amount: approvals.amount,
            poNumber: approvals.poNumber,
          })
          .from(approvals)
          .where(
            or(
              ilike(approvals.id, pattern),
              ilike(approvals.title, pattern),
              ilike(approvals.poNumber, pattern),
              ilike(approvals.vendorName, pattern)
            )
          )
          .orderBy(desc(approvals.createdAt))
          .limit(5)
      : Promise.resolve([]),
  ]);

  return {
    purchaseOrders: poHits.map((po) => ({
      id: po.id,
      poNumber: po.poNumber,
      clientName: po.clientName,
      plant: po.plant ?? "",
      disbursementStatus: po.disbursementStatus ?? "BELUM CAIR",
      href: `/projects?poId=${encodeURIComponent(po.id)}`,
    })),
    projects: projHits.map((p) => ({
      code: p.code,
      name: p.name,
      poNumber: p.poNumber ?? null,
      internalPoCode: p.internalPoCode ?? null,
      trackingNumber: p.trackingNumber ?? null,
      workStatus: p.workStatus,
      href: `/projects?item=${encodeURIComponent(p.code)}`,
    })),
    invoices: invHits.map((inv) => {
      const status = inv.disbursementStatus ?? "BELUM CAIR";
      const isCair = status.toUpperCase() === "CAIR";
      return {
        poId: inv.id,
        poNumber: inv.poNumber,
        invoiceNumber: inv.invoiceNumber ?? "",
        clientName: inv.clientName,
        disbursementStatus: status,
        href: isCair
          ? `/projects?poId=${encodeURIComponent(inv.id)}`
          : `/invoicing?tab=INVOICED&poId=${encodeURIComponent(inv.id)}`,
      };
    }),
    approvals: aprHits.map((a) => ({
      id: a.id,
      title: a.title,
      category: a.category,
      status: a.status,
      amount: Number(a.amount ?? 0),
      poNumber: a.poNumber ?? null,
      href: `/approvals?approvalId=${encodeURIComponent(a.id)}`,
    })),
  };
}
