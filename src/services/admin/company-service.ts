import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { companyInfo } from "@/db/schema";
import { isSafeAssetUrl } from "@/lib/asset-url";
import { safeJsonbValue } from "@/lib/jsonb";
import { ApiError, hasPermission } from "@/lib/rbac";
import type { SessionContext } from "@/lib/session";
import { isValidHexColor, type ThemePaletteId } from "@/lib/theme-presets";
import { type DbExecutor, recordAuditLog } from "@/services/admin/audit-service";

export { isSafeAssetUrl };

export interface LegalDocumentDTO {
  id: string;
  docType: string;
  docNumber: string;
  issuedBy: string;
  issuedDate: string;
  expiryDate: string;
  fileUrl: string;
  fileName: string;
  notes: string;
  updatedAt?: string;
}

export interface CompanyFeatureFlags {
  enableBastSbiTemplate: boolean;
  enableGdriveBackup: boolean;
  enablePettyCash: boolean;
  [key: string]: boolean;
}

/**
 * Public-safe company profile and per-PT SaaS configuration DTO.
 * Never includes `defaultPassword` or raw `gdriveBackupConfig` secrets.
 */
export interface CompanyProfileDTO {
  id: string;
  name: string;
  subtitle: string | null;
  city: string | null;
  periodYear: number;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  directorName: string | null;
  directorTitle: string | null;
  nib: string | null;
  siup: string | null;
  sbu: string | null;
  iujk: string | null;
  npwp: string | null;
  pkp: string | null;
  kbli: string | null;
  legalDocuments: LegalDocumentDTO[];
  updatedAt: string | null;
  themePalette: ThemePaletteId;
  customPrimaryColor: string | null;
  customSidebarColor: string | null;
  vendorNumber: string | null;
  invoiceNumberFormat: string | null;
  letterheadHeaderUrl: string | null;
  letterheadFooterUrl: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
  stampUrl: string | null;
  directorSignatureUrl: string | null;
  sjSignatureUrl: string | null;
  sjSignerName: string | null;
  platformFeeEnabled: boolean;
  platformFeeLabel: string;
  platformFeeRate: number;
  clientLocationLabel: string;
  defaultClientCategory: string;
  legacyCutoffDate: string | null;
  featureFlags: CompanyFeatureFlags;
  gdriveConfigured: boolean;
}

const VALID_PALETTES = [
  "NAVY",
  "EMERALD",
  "INDIGO",
  "SLATE",
  "AMBER",
  "CUSTOM",
] as const;

const themePaletteSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim().toUpperCase() : v),
  z.enum(VALID_PALETTES, {
    errorMap: () => ({
      message: "Tema warna tidak valid. Pilih preset atau CUSTOM.",
    }),
  })
);

const hexColorOptionalSchema = z
  .string()
  .trim()
  .refine((val) => val === "" || isValidHexColor(val), {
    message: "Format warna hex tidak valid (gunakan #RGB atau #RRGGBB).",
  })
  .nullable()
  .optional();

const companyEmailSchema = z.preprocess(
  (v) => (typeof v === "string" ? v.trim() : v),
  z
    .union([
      z.literal(""),
      z.string().email("Format email perusahaan tidak valid."),
    ])
    .nullable()
    .optional()
);

const safeImageUrlOptionalSchema = z
  .string()
  .trim()
  .max(8_000_000)
  .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: false }), {
    message:
      "URL atau data URI gambar tidak valid. Hanya path relatif '/', http(s), atau data URI gambar (PNG/JPEG/WEBP/GIF) base64 yang diizinkan.",
  })
  .nullable()
  .optional();

export const legalDocumentInputSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  docType: z
    .string()
    .trim()
    .min(1, "Jenis dokumen legalitas wajib diisi.")
    .max(80),
  docNumber: z
    .string()
    .trim()
    .min(1, "Nomor dokumen legalitas wajib diisi.")
    .max(120),
  issuedBy: z.string().trim().max(160).optional().default(""),
  issuedDate: z.string().trim().max(40).optional().default(""),
  expiryDate: z.string().trim().max(80).optional().default(""),
  fileUrl: z
    .string()
    .trim()
    .max(8_000_000)
    .refine((val) => isSafeAssetUrl(val, { allowPdfDataUri: true }), {
      message:
        "URL atau data URI file dokumen tidak valid. Hanya path relatif '/', http(s), atau data URI gambar/PDF base64 yang diizinkan.",
    })
    .optional()
    .default(""),
  fileName: z.string().trim().max(255).optional().default(""),
  notes: z.string().trim().max(1000).optional().default(""),
});

export type LegalDocumentInput = z.input<typeof legalDocumentInputSchema>;

export const updateCompanySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Nama resmi perusahaan wajib diisi.")
      .max(200)
      .optional(),
    subtitle: z.string().trim().max(240).nullable().optional(),
    city: z.string().trim().max(120).nullable().optional(),
    periodYear: z
      .number()
      .int("Tahun buku harus berupa bilangan bulat.")
      .min(2000, "Tahun buku minimal 2000.")
      .max(2100, "Tahun buku maksimal 2100.")
      .optional(),
    logoUrl: safeImageUrlOptionalSchema,
    address: z.string().trim().max(500).nullable().optional(),
    phone: z.string().trim().max(60).nullable().optional(),
    email: companyEmailSchema,
    directorName: z.string().trim().max(160).nullable().optional(),
    directorTitle: z.string().trim().max(120).nullable().optional(),
    nib: z.string().trim().max(100).nullable().optional(),
    siup: z.string().trim().max(100).nullable().optional(),
    sbu: z.string().trim().max(100).nullable().optional(),
    iujk: z.string().trim().max(100).nullable().optional(),
    npwp: z.string().trim().max(100).nullable().optional(),
    pkp: z.string().trim().max(100).nullable().optional(),
    kbli: z.string().trim().max(200).nullable().optional(),
    legalDocuments: z.array(legalDocumentInputSchema).optional(),
    themePalette: themePaletteSchema.optional(),
    customPrimaryColor: hexColorOptionalSchema,
    customSidebarColor: hexColorOptionalSchema,
    vendorNumber: z.string().trim().max(80).nullable().optional(),
    invoiceNumberFormat: z.string().trim().max(120).nullable().optional(),
    letterheadHeaderUrl: safeImageUrlOptionalSchema,
    letterheadFooterUrl: safeImageUrlOptionalSchema,
    bankName: z.string().trim().max(120).nullable().optional(),
    bankAccountNumber: z.string().trim().max(80).nullable().optional(),
    bankAccountHolder: z.string().trim().max(160).nullable().optional(),
    stampUrl: safeImageUrlOptionalSchema,
    directorSignatureUrl: safeImageUrlOptionalSchema,
    sjSignatureUrl: safeImageUrlOptionalSchema,
    sjSignerName: z.string().trim().max(120).nullable().optional(),
    platformFeeEnabled: z.boolean().optional(),
    platformFeeLabel: z
      .string()
      .trim()
      .min(1, "Label platform fee wajib diisi.")
      .max(80)
      .optional(),
    platformFeeRate: z
      .number({ invalid_type_error: "Tarif platform fee harus berupa angka." })
      .finite("Tarif platform fee tidak valid.")
      .min(0, "Tarif platform fee minimal 0 (0%).")
      .max(1, "Tarif platform fee maksimal 1 (100%).")
      .optional(),
    clientLocationLabel: z
      .string()
      .trim()
      .min(1, "Label lokasi klien wajib diisi.")
      .max(80)
      .optional(),
    defaultClientCategory: z
      .string()
      .trim()
      .min(1, "Kategori klien default wajib diisi.")
      .max(40)
      .optional(),
    featureFlags: z
      .record(z.string().trim().min(1).max(80), z.boolean())
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.themePalette === "CUSTOM") {
      if (
        data.customPrimaryColor !== undefined &&
        (!data.customPrimaryColor || !isValidHexColor(data.customPrimaryColor))
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customPrimaryColor"],
          message: "Warna primer kustom wajib berupa kode hex yang valid.",
        });
      }
      if (
        data.customSidebarColor !== undefined &&
        (!data.customSidebarColor || !isValidHexColor(data.customSidebarColor))
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customSidebarColor"],
          message: "Warna sidebar kustom wajib berupa kode hex yang valid.",
        });
      }
    }
  });

export type UpdateCompanyInput = z.input<typeof updateCompanySchema>;

function assertCompanyUpdatePermission(actor: SessionContext): void {
  if (!hasPermission(actor, "company.update")) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Akses ditolak: Anda tidak memiliki izin 'company.update'."
    );
  }
}

function hasConfiguredGdriveBackup(raw: unknown): boolean {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return false;
  }
  const record = raw as Record<string, unknown>;
  const secretOrConnectionKeys = [
    "refreshToken",
    "encryptedRefreshToken",
    "accessToken",
    "encryptedAccessToken",
    "tokens",
    "folderId",
    "connectedEmail",
  ];
  for (const key of secretOrConnectionKeys) {
    const val = record[key];
    if (typeof val === "string" && val.trim().length > 0) {
      return true;
    }
    if (val && typeof val === "object" && Object.keys(val).length > 0) {
      return true;
    }
  }
  return record.connected === true;
}

function normalizeThemePalette(raw: string | null | undefined): ThemePaletteId {
  const upper = (raw ?? "NAVY").trim().toUpperCase();
  if ((VALID_PALETTES as readonly string[]).includes(upper)) {
    return upper as ThemePaletteId;
  }
  return "NAVY";
}

function normalizeLegalDocuments(raw: unknown): LegalDocumentDTO[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const docs: LegalDocumentDTO[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const r = item as Record<string, unknown>;
    const docType = typeof r.docType === "string" ? r.docType.trim() : "";
    const docNumber = typeof r.docNumber === "string" ? r.docNumber.trim() : "";
    if (!docType && !docNumber) continue;
    docs.push({
      id:
        typeof r.id === "string" && r.id.trim()
          ? r.id.trim()
          : `DOC-${randomUUID().slice(0, 8).toUpperCase()}`,
      docType: docType || "Lainnya",
      docNumber,
      issuedBy: typeof r.issuedBy === "string" ? r.issuedBy : "",
      issuedDate: typeof r.issuedDate === "string" ? r.issuedDate : "",
      expiryDate: typeof r.expiryDate === "string" ? r.expiryDate : "",
      fileUrl: typeof r.fileUrl === "string" ? r.fileUrl : "",
      fileName: typeof r.fileName === "string" ? r.fileName : "",
      notes: typeof r.notes === "string" ? r.notes : "",
      ...(typeof r.updatedAt === "string" ? { updatedAt: r.updatedAt } : {}),
    });
  }
  return docs;
}

function normalizeFeatureFlags(raw: unknown): CompanyFeatureFlags {
  const source =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const extraFlags: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(source)) {
    if (typeof v === "boolean") {
      extraFlags[k] = v;
    }
  }

  return {
    ...extraFlags,
    enableBastSbiTemplate:
      typeof source.enableBastSbiTemplate === "boolean"
        ? source.enableBastSbiTemplate
        : true,
    enableGdriveBackup:
      typeof source.enableGdriveBackup === "boolean"
        ? source.enableGdriveBackup
        : true,
    enablePettyCash:
      typeof source.enablePettyCash === "boolean"
        ? source.enablePettyCash
        : true,
  };
}

type SafeCompanySelectRow = {
  id: string;
  name: string;
  subtitle: string | null;
  city: string | null;
  periodYear: number | null;
  logoUrl: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  directorName: string | null;
  directorTitle: string | null;
  nib: string | null;
  siup: string | null;
  sbu: string | null;
  iujk: string | null;
  npwp: string | null;
  pkp: string | null;
  kbli: string | null;
  legalDocuments: Record<string, unknown>[] | null;
  updatedAt: Date | null;
  themePalette: string | null;
  customPrimaryColor: string | null;
  customSidebarColor: string | null;
  vendorNumber: string | null;
  invoiceNumberFormat: string | null;
  letterheadHeaderUrl: string | null;
  letterheadFooterUrl: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankAccountHolder: string | null;
  stampUrl: string | null;
  directorSignatureUrl: string | null;
  sjSignatureUrl: string | null;
  sjSignerName: string | null;
  platformFeeEnabled: boolean | null;
  platformFeeLabel: string | null;
  platformFeeRate: string | null;
  clientLocationLabel: string | null;
  defaultClientCategory: string | null;
  legacyCutoffDate: string | null;
  featureFlags: Record<string, boolean> | null;
  gdriveBackupConfig: Record<string, unknown> | null;
};

const SAFE_COMPANY_COLUMNS = {
  id: companyInfo.id,
  name: companyInfo.name,
  subtitle: companyInfo.subtitle,
  city: companyInfo.city,
  periodYear: companyInfo.periodYear,
  logoUrl: companyInfo.logoUrl,
  address: companyInfo.address,
  phone: companyInfo.phone,
  email: companyInfo.email,
  directorName: companyInfo.directorName,
  directorTitle: companyInfo.directorTitle,
  nib: companyInfo.nib,
  siup: companyInfo.siup,
  sbu: companyInfo.sbu,
  iujk: companyInfo.iujk,
  npwp: companyInfo.npwp,
  pkp: companyInfo.pkp,
  kbli: companyInfo.kbli,
  legalDocuments: companyInfo.legalDocuments,
  updatedAt: companyInfo.updatedAt,
  themePalette: companyInfo.themePalette,
  customPrimaryColor: companyInfo.customPrimaryColor,
  customSidebarColor: companyInfo.customSidebarColor,
  vendorNumber: companyInfo.vendorNumber,
  invoiceNumberFormat: companyInfo.invoiceNumberFormat,
  letterheadHeaderUrl: companyInfo.letterheadHeaderUrl,
  letterheadFooterUrl: companyInfo.letterheadFooterUrl,
  bankName: companyInfo.bankName,
  bankAccountNumber: companyInfo.bankAccountNumber,
  bankAccountHolder: companyInfo.bankAccountHolder,
  stampUrl: companyInfo.stampUrl,
  directorSignatureUrl: companyInfo.directorSignatureUrl,
  sjSignatureUrl: companyInfo.sjSignatureUrl,
  sjSignerName: companyInfo.sjSignerName,
  platformFeeEnabled: companyInfo.platformFeeEnabled,
  platformFeeLabel: companyInfo.platformFeeLabel,
  platformFeeRate: companyInfo.platformFeeRate,
  clientLocationLabel: companyInfo.clientLocationLabel,
  defaultClientCategory: companyInfo.defaultClientCategory,
  legacyCutoffDate: companyInfo.legacyCutoffDate,
  featureFlags: companyInfo.featureFlags,
  gdriveBackupConfig: companyInfo.gdriveBackupConfig,
};

function toCompanyProfileDTO(row: SafeCompanySelectRow): CompanyProfileDTO {
  const parsedRate = Number(row.platformFeeRate ?? "0.015");
  return {
    id: row.id,
    name: row.name,
    subtitle: row.subtitle ?? null,
    city: row.city ?? null,
    periodYear: row.periodYear ?? 2026,
    logoUrl: row.logoUrl ?? null,
    address: row.address ?? null,
    phone: row.phone ?? null,
    email: row.email ?? null,
    directorName: row.directorName ?? null,
    directorTitle: row.directorTitle ?? null,
    nib: row.nib ?? null,
    siup: row.siup ?? null,
    sbu: row.sbu ?? null,
    iujk: row.iujk ?? null,
    npwp: row.npwp ?? null,
    pkp: row.pkp ?? null,
    kbli: row.kbli ?? null,
    legalDocuments: normalizeLegalDocuments(row.legalDocuments),
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    themePalette: normalizeThemePalette(row.themePalette),
    customPrimaryColor: row.customPrimaryColor ?? null,
    customSidebarColor: row.customSidebarColor ?? null,
    vendorNumber: row.vendorNumber ?? null,
    invoiceNumberFormat: row.invoiceNumberFormat ?? null,
    letterheadHeaderUrl: row.letterheadHeaderUrl ?? null,
    letterheadFooterUrl: row.letterheadFooterUrl ?? null,
    bankName: row.bankName ?? null,
    bankAccountNumber: row.bankAccountNumber ?? null,
    bankAccountHolder: row.bankAccountHolder ?? null,
    stampUrl: row.stampUrl ?? null,
    directorSignatureUrl: row.directorSignatureUrl ?? null,
    sjSignatureUrl: row.sjSignatureUrl ?? null,
    sjSignerName: row.sjSignerName ?? null,
    platformFeeEnabled: Boolean(row.platformFeeEnabled ?? true),
    platformFeeLabel: row.platformFeeLabel || "PaDi UMKM",
    platformFeeRate: Number.isFinite(parsedRate) ? parsedRate : 0.015,
    clientLocationLabel: row.clientLocationLabel || "Plant",
    defaultClientCategory: row.defaultClientCategory || "SBI",
    legacyCutoffDate: row.legacyCutoffDate ?? null,
    featureFlags: normalizeFeatureFlags(row.featureFlags),
    gdriveConfigured: hasConfiguredGdriveBackup(row.gdriveBackupConfig),
  };
}

async function loadCompanyRowOrThrow(
  txOrDb: DbExecutor
): Promise<SafeCompanySelectRow> {
  const [row] = await txOrDb
    .select(SAFE_COMPANY_COLUMNS)
    .from(companyInfo)
    .where(eq(companyInfo.id, "main"))
    .limit(1);

  if (!row) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "Profil perusahaan ('main') belum tersedia di database."
    );
  }

  return row;
}

/**
 * Loads the single-tenant company profile & SaaS configuration (`company_info` row `'main'`),
 * stripping `defaultPassword` and raw `gdriveBackupConfig` secrets.
 */
export async function getCompanyProfile(): Promise<CompanyProfileDTO> {
  const row = await loadCompanyRowOrThrow(db);
  return toCompanyProfileDTO(row);
}

/**
 * Updates `company_info` row `'main'` atomically inside a PostgreSQL transaction
 * with Zod validation, safe JSONB sanitization, and structured audit logging.
 */
export async function updateCompanyProfile(
  input: UpdateCompanyInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<CompanyProfileDTO> {
  assertCompanyUpdatePermission(actor);
  const parsed = updateCompanySchema.parse(input);

  const updatedRow = await db.transaction(async (tx) => {
    const existing = await loadCompanyRowOrThrow(tx);

    const nextThemePalette =
      parsed.themePalette ?? normalizeThemePalette(existing.themePalette);

    const nextCustomPrimaryColor =
      parsed.customPrimaryColor !== undefined
        ? parsed.customPrimaryColor || null
        : existing.customPrimaryColor;

    const nextCustomSidebarColor =
      parsed.customSidebarColor !== undefined
        ? parsed.customSidebarColor || null
        : existing.customSidebarColor;

    if (nextThemePalette === "CUSTOM") {
      if (
        !isValidHexColor(nextCustomPrimaryColor) ||
        !isValidHexColor(nextCustomSidebarColor)
      ) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Tema CUSTOM memerlukan warna primer dan warna sidebar hex yang valid."
        );
      }
    }

    const nextLegalDocuments =
      parsed.legalDocuments !== undefined
        ? safeJsonbValue<Record<string, unknown>[]>(
            parsed.legalDocuments.map((doc) => ({
              id: doc.id || `DOC-${randomUUID().slice(0, 8).toUpperCase()}`,
              docType: doc.docType,
              docNumber: doc.docNumber,
              issuedBy: doc.issuedBy ?? "",
              issuedDate: doc.issuedDate ?? "",
              expiryDate: doc.expiryDate ?? "",
              fileUrl: doc.fileUrl ?? "",
              fileName: doc.fileName ?? "",
              notes: doc.notes ?? "",
              updatedAt: new Date().toISOString(),
            })),
            []
          )
        : safeJsonbValue<Record<string, unknown>[]>(
            existing.legalDocuments ?? [],
            []
          );

    const existingFlags = normalizeFeatureFlags(existing.featureFlags);
    const mergedFlags =
      parsed.featureFlags !== undefined
        ? safeJsonbValue<Record<string, boolean>>(
            {
              ...existingFlags,
              ...parsed.featureFlags,
            },
            {}
          )
        : safeJsonbValue<Record<string, boolean>>(
            existing.featureFlags ?? {},
            {}
          );

    const nextPlatformFeeEnabled =
      parsed.platformFeeEnabled ?? Boolean(existing.platformFeeEnabled ?? true);
    const nextPlatformFeeLabel =
      parsed.platformFeeLabel ?? existing.platformFeeLabel ?? "PaDi UMKM";
    const nextPlatformFeeRate =
      parsed.platformFeeRate !== undefined
        ? parsed.platformFeeRate.toFixed(6)
        : existing.platformFeeRate ?? "0.015000";
    const nextClientLocationLabel =
      parsed.clientLocationLabel ?? existing.clientLocationLabel ?? "Plant";
    const nextDefaultClientCategory =
      parsed.defaultClientCategory ?? existing.defaultClientCategory ?? "SBI";

    const [saved] = await tx
      .update(companyInfo)
      .set({
        name: parsed.name ?? existing.name,
        subtitle:
          parsed.subtitle !== undefined ? parsed.subtitle : existing.subtitle,
        city: parsed.city !== undefined ? parsed.city : existing.city,
        periodYear: parsed.periodYear ?? existing.periodYear ?? 2026,
        logoUrl:
          parsed.logoUrl !== undefined ? parsed.logoUrl : existing.logoUrl,
        address:
          parsed.address !== undefined ? parsed.address : existing.address,
        phone: parsed.phone !== undefined ? parsed.phone : existing.phone,
        email: parsed.email !== undefined ? parsed.email : existing.email,
        directorName:
          parsed.directorName !== undefined
            ? parsed.directorName
            : existing.directorName,
        directorTitle:
          parsed.directorTitle !== undefined
            ? parsed.directorTitle
            : existing.directorTitle,
        nib: parsed.nib !== undefined ? parsed.nib : existing.nib,
        siup: parsed.siup !== undefined ? parsed.siup : existing.siup,
        sbu: parsed.sbu !== undefined ? parsed.sbu : existing.sbu,
        iujk: parsed.iujk !== undefined ? parsed.iujk : existing.iujk,
        npwp: parsed.npwp !== undefined ? parsed.npwp : existing.npwp,
        pkp: parsed.pkp !== undefined ? parsed.pkp : existing.pkp,
        kbli: parsed.kbli !== undefined ? parsed.kbli : existing.kbli,
        legalDocuments: nextLegalDocuments,
        themePalette: nextThemePalette,
        customPrimaryColor: nextCustomPrimaryColor,
        customSidebarColor: nextCustomSidebarColor,
        vendorNumber:
          parsed.vendorNumber !== undefined
            ? parsed.vendorNumber
            : existing.vendorNumber,
        invoiceNumberFormat:
          parsed.invoiceNumberFormat !== undefined
            ? parsed.invoiceNumberFormat
            : existing.invoiceNumberFormat,
        letterheadHeaderUrl:
          parsed.letterheadHeaderUrl !== undefined
            ? parsed.letterheadHeaderUrl
            : existing.letterheadHeaderUrl,
        letterheadFooterUrl:
          parsed.letterheadFooterUrl !== undefined
            ? parsed.letterheadFooterUrl
            : existing.letterheadFooterUrl,
        bankName:
          parsed.bankName !== undefined ? parsed.bankName : existing.bankName,
        bankAccountNumber:
          parsed.bankAccountNumber !== undefined
            ? parsed.bankAccountNumber
            : existing.bankAccountNumber,
        bankAccountHolder:
          parsed.bankAccountHolder !== undefined
            ? parsed.bankAccountHolder
            : existing.bankAccountHolder,
        stampUrl:
          parsed.stampUrl !== undefined ? parsed.stampUrl : existing.stampUrl,
        directorSignatureUrl:
          parsed.directorSignatureUrl !== undefined
            ? parsed.directorSignatureUrl
            : existing.directorSignatureUrl,
        sjSignatureUrl:
          parsed.sjSignatureUrl !== undefined
            ? parsed.sjSignatureUrl
            : existing.sjSignatureUrl,
        sjSignerName:
          parsed.sjSignerName !== undefined
            ? parsed.sjSignerName
            : existing.sjSignerName,
        platformFeeEnabled: nextPlatformFeeEnabled,
        platformFeeLabel: nextPlatformFeeLabel,
        platformFeeRate: nextPlatformFeeRate,
        clientLocationLabel: nextClientLocationLabel,
        defaultClientCategory: nextDefaultClientCategory,
        featureFlags: mergedFlags,
        updatedAt: new Date(),
      })
      .where(eq(companyInfo.id, existing.id))
      .returning(SAFE_COMPANY_COLUMNS);

    const changedKeys = Object.keys(parsed).filter(
      (key) => (parsed as Record<string, unknown>)[key] !== undefined
    );

    await recordAuditLog(tx, {
      action: "UPDATE_COMPANY_PROFILE",
      entityType: "COMPANY",
      entityId: existing.id,
      actor: actor.user,
      details: {
        message: `Memperbarui profil & konfigurasi PT (${saved.name}).`,
        changedFields: changedKeys,
        themePalette: nextThemePalette,
        platformFeeEnabled: nextPlatformFeeEnabled,
        platformFeeLabel: nextPlatformFeeLabel,
        platformFeeRate: Number(nextPlatformFeeRate),
        clientLocationLabel: nextClientLocationLabel,
        defaultClientCategory: nextDefaultClientCategory,
        featureFlags: mergedFlags,
      },
      ipAddress,
    });

    return saved;
  });

  return toCompanyProfileDTO(updatedRow);
}

/**
 * Adds or updates a single legal document inside `company_info.legal_documents`
 * atomically with safe JSONB sanitization and audit logging.
 */
export async function upsertLegalDocument(
  docInput: LegalDocumentInput,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<CompanyProfileDTO> {
  assertCompanyUpdatePermission(actor);
  const parsedDoc = legalDocumentInputSchema.parse(docInput);

  const savedRow = await db.transaction(async (tx) => {
    const existing = await loadCompanyRowOrThrow(tx);

    const currentDocs = normalizeLegalDocuments(existing.legalDocuments);
    const targetId =
      parsedDoc.id || `DOC-${Date.now()}-${randomUUID().slice(0, 6).toUpperCase()}`;
    const nextEntry: LegalDocumentDTO = {
      id: targetId,
      docType: parsedDoc.docType,
      docNumber: parsedDoc.docNumber,
      issuedBy: parsedDoc.issuedBy,
      issuedDate: parsedDoc.issuedDate,
      expiryDate: parsedDoc.expiryDate,
      fileUrl: parsedDoc.fileUrl,
      fileName: parsedDoc.fileName,
      notes: parsedDoc.notes,
      updatedAt: new Date().toISOString(),
    };

    const existingIndex = currentDocs.findIndex((d) => d.id === targetId);
    const nextDocs =
      existingIndex >= 0
        ? currentDocs.map((d, idx) => (idx === existingIndex ? nextEntry : d))
        : [...currentDocs, nextEntry];

    const sanitizedDocs = safeJsonbValue<Record<string, unknown>[]>(
      nextDocs.map((d) => ({ ...d })),
      []
    );

    const [saved] = await tx
      .update(companyInfo)
      .set({
        legalDocuments: sanitizedDocs,
        updatedAt: new Date(),
      })
      .where(eq(companyInfo.id, existing.id))
      .returning(SAFE_COMPANY_COLUMNS);

    await recordAuditLog(tx, {
      action: "UPSERT_LEGAL_DOC",
      entityType: "COMPANY",
      entityId: existing.id,
      actor: actor.user,
      details: {
        message: `${existingIndex >= 0 ? "Memperbarui" : "Menambahkan"} dokumen legalitas ${nextEntry.docType} (${nextEntry.docNumber}).`,
        docId: nextEntry.id,
        docType: nextEntry.docType,
        docNumber: nextEntry.docNumber,
      },
      ipAddress,
    });

    return saved;
  });

  return toCompanyProfileDTO(savedRow);
}

/**
 * Deletes a legal document by ID from `company_info.legal_documents`
 * atomically with safe JSONB sanitization and audit logging.
 */
export async function deleteLegalDocument(
  docId: string,
  actor: SessionContext,
  ipAddress?: string | null
): Promise<CompanyProfileDTO> {
  assertCompanyUpdatePermission(actor);
  const cleanId = docId.trim();
  if (!cleanId) {
    throw new ApiError(400, "VALIDATION_ERROR", "ID dokumen wajib diisi.");
  }

  const savedRow = await db.transaction(async (tx) => {
    const existing = await loadCompanyRowOrThrow(tx);

    const currentDocs = normalizeLegalDocuments(existing.legalDocuments);
    const targetDoc = currentDocs.find((d) => d.id === cleanId);
    if (!targetDoc) {
      throw new ApiError(
        404,
        "NOT_FOUND",
        "Dokumen legalitas tidak ditemukan."
      );
    }

    const nextDocs = currentDocs.filter((d) => d.id !== cleanId);
    const sanitizedDocs = safeJsonbValue<Record<string, unknown>[]>(
      nextDocs.map((d) => ({ ...d })),
      []
    );

    const [saved] = await tx
      .update(companyInfo)
      .set({
        legalDocuments: sanitizedDocs,
        updatedAt: new Date(),
      })
      .where(eq(companyInfo.id, existing.id))
      .returning(SAFE_COMPANY_COLUMNS);

    await recordAuditLog(tx, {
      action: "DELETE_LEGAL_DOC",
      entityType: "COMPANY",
      entityId: existing.id,
      actor: actor.user,
      details: {
        message: `Menghapus dokumen legalitas ${targetDoc.docType} (${targetDoc.docNumber}).`,
        docId: targetDoc.id,
        docType: targetDoc.docType,
        docNumber: targetDoc.docNumber,
      },
      ipAddress,
    });

    return saved;
  });

  return toCompanyProfileDTO(savedRow);
}
