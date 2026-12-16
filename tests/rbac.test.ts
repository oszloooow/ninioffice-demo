import { describe, expect, it } from "vitest";
import { can, ROLE_OPTIONS, type OfficeRole } from "@/lib/rbac";

describe("RBAC engine (can)", () => {
  it("exposes all 4 role-only demo roles without personal names", () => {
    const roles = ROLE_OPTIONS.map((r) => r.value);
    expect(roles).toEqual([
      "owner",
      "admin_keuangan",
      "project_manager",
      "staf_operasional",
    ]);
    for (const r of ROLE_OPTIONS) {
      expect(r.label.toLowerCase()).not.toContain("dina");
    }
  });

  it("allows Owner and Admin Keuangan to approve, disburse, mark invoices paid, mutate cash, and manage master data", () => {
    for (const role of ["owner", "admin_keuangan"] as OfficeRole[]) {
      expect(can(role, "pengajuan:create")).toBe(true);
      expect(can(role, "pengajuan:approve")).toBe(true);
      expect(can(role, "pengajuan:reject")).toBe(true);
      expect(can(role, "pengajuan:disburse")).toBe(true);
      expect(can(role, "tagihan:create")).toBe(true);
      expect(can(role, "tagihan:mark_paid")).toBe(true);
      expect(can(role, "kas:mutate")).toBe(true);
      expect(can(role, "proyek:manage")).toBe(true);
      expect(can(role, "master:manage")).toBe(true);
      expect(can(role, "laporan:view")).toBe(true);
    }
  });

  it("allows Project Manager to approve/reject requests and manage projects, but NOT disburse or mutate cash", () => {
    expect(can("project_manager", "pengajuan:create")).toBe(true);
    expect(can("project_manager", "pengajuan:approve")).toBe(true);
    expect(can("project_manager", "pengajuan:reject")).toBe(true);
    expect(can("project_manager", "pengajuan:disburse")).toBe(false);
    expect(can("project_manager", "kas:mutate")).toBe(false);
    expect(can("project_manager", "tagihan:mark_paid")).toBe(false);
    expect(can("project_manager", "proyek:manage")).toBe(true);
    expect(can("project_manager", "master:manage")).toBe(false);
  });

  it("restricts Staf Operasional to creating fund requests and generating documents only", () => {
    expect(can("staf_operasional", "pengajuan:create")).toBe(true);
    expect(can("staf_operasional", "dokumen:generate")).toBe(true);
    expect(can("staf_operasional", "pengajuan:approve")).toBe(false);
    expect(can("staf_operasional", "pengajuan:reject")).toBe(false);
    expect(can("staf_operasional", "pengajuan:disburse")).toBe(false);
    expect(can("staf_operasional", "tagihan:create")).toBe(false);
    expect(can("staf_operasional", "tagihan:mark_paid")).toBe(false);
    expect(can("staf_operasional", "kas:mutate")).toBe(false);
    expect(can("staf_operasional", "proyek:manage")).toBe(false);
    expect(can("staf_operasional", "master:manage")).toBe(false);
  });

  it("membatasi laporan keuangan untuk Owner dan Admin Keuangan", () => {
    expect(can("owner", "keuangan:view")).toBe(true);
    expect(can("admin_keuangan", "keuangan:view")).toBe(true);
    expect(can("project_manager", "keuangan:view")).toBe(false);
    expect(can("staf_operasional", "keuangan:view")).toBe(false);
  });
});
