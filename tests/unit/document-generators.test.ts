import fs from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { count, eq, inArray, like, or } from "drizzle-orm";
import { NextRequest } from "next/server";
import type { Database } from "@/db";

function loadDotEnvLocalIfMissing(): void {
  if (process.env.DATABASE_URL) return;
  const envLocalPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envLocalPath)) return;

  const content = fs.readFileSync(envLocalPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function extractSessionCookies(res: Response): string {
  const getSetCookie = (
    res.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  const rawList =
    typeof getSetCookie === "function"
      ? getSetCookie.call(res.headers)
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie") as string]
        : [];
  return rawList.map((entry) => entry.split(";")[0]).join("; ");
}

async function blobStartsWithPdfHeader(blob: Blob): Promise<boolean> {
  const buf = Buffer.from(await blob.arrayBuffer());
  return buf.length > 200 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

const TEST_USER_IDS = [
  "TEST-GDOC-SUPER",
  "TEST-GDOC-FINANCE",
  "TEST-GDOC-NOACCESS",
];
const TEST_USERNAMES = [
  "test_gdoc_super",
  "test_gdoc_finance",
  "test_gdoc_noaccess",
];
const TEST_ROLE_NOACCESS_ID = "ROLE-TEST-GDOC-NOACCESS";

describe("Task 17: Document Generators, PDF/Excel Export & Generated Documents API", () => {
  let dbModule: typeof import("@/db");
  let schemaModule: typeof import("@/db/schema");
  let passwordModule: typeof import("@/lib/password");
  let authRouteModule: typeof import("@/app/api/auth/[...all]/route");
  let rateLimitModule: typeof import("@/lib/rate-limit");

  let numberToWords: typeof import("@/lib/number-to-words");
  let invoiceNumber: typeof import("@/lib/invoice-number");
  let fakturPdf: typeof import("@/lib/pdf/faktur-pdf");
  let quotationPdf: typeof import("@/lib/pdf/quotation-pdf");
  let bastSjPdf: typeof import("@/lib/pdf/bast-sj-pdf");
  let exportExcel: typeof import("@/lib/export-excel");
  let generatedDocService: typeof import("@/services/documents/generated-doc-service");
  let generatedDocsRoute: typeof import("@/app/api/generated-documents/route");
  let generatedDocByIdRoute: typeof import("@/app/api/generated-documents/[id]/route");

  let superHeaders: Headers;
  let financeHeaders: Headers;
  let noAccessHeaders: Headers;

  let baselineGenDocCount = 0;
  let baselineAuditCount = 0;
  const createdGenDocIds: string[] = [];

  async function signInAndGetHeaders(
    username: string,
    password: string
  ): Promise<Headers> {
    const req = new NextRequest(
      "http://localhost:3000/api/auth/sign-in/username",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username, password }),
      }
    );
    const res = await authRouteModule.POST(req);
    if (res.status !== 200) {
      const body = await res.text();
      throw new Error(`Sign-in failed for ${username}: ${res.status} ${body}`);
    }
    const cookie = extractSessionCookies(res);
    return new Headers({ cookie });
  }

  beforeAll(async () => {
    loadDotEnvLocalIfMissing();

    dbModule = await import("@/db");
    schemaModule = await import("@/db/schema");
    passwordModule = await import("@/lib/password");
    authRouteModule = await import("@/app/api/auth/[...all]/route");
    rateLimitModule = await import("@/lib/rate-limit");

    numberToWords = await import("@/lib/number-to-words");
    invoiceNumber = await import("@/lib/invoice-number");
    fakturPdf = await import("@/lib/pdf/faktur-pdf");
    quotationPdf = await import("@/lib/pdf/quotation-pdf");
    bastSjPdf = await import("@/lib/pdf/bast-sj-pdf");
    exportExcel = await import("@/lib/export-excel");
    generatedDocService = await import(
      "@/services/documents/generated-doc-service"
    );
    generatedDocsRoute = await import("@/app/api/generated-documents/route");
    generatedDocByIdRoute = await import(
      "@/app/api/generated-documents/[id]/route"
    );

    rateLimitModule.clearRateLimits();

    const db: Database = dbModule.db;

    const [genCountRow] = await db
      .select({ n: count() })
      .from(schemaModule.generatedDocuments);
    const [auditCountRow] = await db
      .select({ n: count() })
      .from(schemaModule.auditLogs);
    baselineGenDocCount = Number(genCountRow?.n ?? 0);
    baselineAuditCount = Number(auditCountRow?.n ?? 0);

    await db
      .delete(schemaModule.user)
      .where(
        or(
          inArray(schemaModule.user.id, TEST_USER_IDS),
          like(schemaModule.user.username, "test_gdoc_%")
        )
      );
    await db
      .delete(schemaModule.roles)
      .where(eq(schemaModule.roles.id, TEST_ROLE_NOACCESS_ID));

    await db.insert(schemaModule.roles).values({
      id: TEST_ROLE_NOACCESS_ID,
      code: "TEST_GDOC_NOACCESS",
      name: "Test GenDoc No Access",
      description: "Temporary test role without document_generator permissions",
      isSystem: false,
      badgeColor: "bg-slate-100 text-slate-700",
    });

    const [superRole] = await db
      .select({ id: schemaModule.roles.id })
      .from(schemaModule.roles)
      .where(eq(schemaModule.roles.code, "SUPERADMIN"))
      .limit(1);
    const [financeRole] = await db
      .select({ id: schemaModule.roles.id })
      .from(schemaModule.roles)
      .where(eq(schemaModule.roles.code, "FINANCE"))
      .limit(1);

    if (!superRole || !financeRole) {
      throw new Error("System roles SUPERADMIN / FINANCE must be seeded first");
    }

    const passwordHash = passwordModule.hashScryptPassword("TestGdoc123!");
    const now = new Date();

    const usersToCreate = [
      {
        id: "TEST-GDOC-SUPER",
        username: "test_gdoc_super",
        email: "test_gdoc_super@sgi.local",
        name: "Test GDoc Superadmin",
        roleId: superRole.id,
      },
      {
        id: "TEST-GDOC-FINANCE",
        username: "test_gdoc_finance",
        email: "test_gdoc_finance@sgi.local",
        name: "Test GDoc Finance",
        roleId: financeRole.id,
      },
      {
        id: "TEST-GDOC-NOACCESS",
        username: "test_gdoc_noaccess",
        email: "test_gdoc_noaccess@sgi.local",
        name: "Test GDoc NoAccess",
        roleId: TEST_ROLE_NOACCESS_ID,
      },
    ];

    for (const u of usersToCreate) {
      await db.insert(schemaModule.user).values({
        id: u.id,
        name: u.name,
        email: u.email,
        emailVerified: true,
        username: u.username,
        displayUsername: u.username,
        active: true,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(schemaModule.account).values({
        id: `ACC-${u.id}`,
        accountId: u.id,
        providerId: "credential",
        userId: u.id,
        password: passwordHash,
        createdAt: now,
        updatedAt: now,
      });
      await db.insert(schemaModule.userRoles).values({
        userId: u.id,
        roleId: u.roleId,
      });
    }

    superHeaders = await signInAndGetHeaders("test_gdoc_super", "TestGdoc123!");
    financeHeaders = await signInAndGetHeaders(
      "test_gdoc_finance",
      "TestGdoc123!"
    );
    noAccessHeaders = await signInAndGetHeaders(
      "test_gdoc_noaccess",
      "TestGdoc123!"
    );
  });

  afterEach(async () => {
    const db: Database = dbModule.db;
    if (createdGenDocIds.length > 0) {
      await db
        .delete(schemaModule.generatedDocuments)
        .where(inArray(schemaModule.generatedDocuments.id, createdGenDocIds));
      createdGenDocIds.length = 0;
    }
    await db
      .delete(schemaModule.auditLogs)
      .where(inArray(schemaModule.auditLogs.actorUsername, TEST_USERNAMES));
  });

  afterAll(async () => {
    const db: Database = dbModule.db;
    await db
      .delete(schemaModule.auditLogs)
      .where(inArray(schemaModule.auditLogs.actorUsername, TEST_USERNAMES));
    await db
      .delete(schemaModule.user)
      .where(inArray(schemaModule.user.id, TEST_USER_IDS));
    await db
      .delete(schemaModule.roles)
      .where(eq(schemaModule.roles.id, TEST_ROLE_NOACCESS_ID));

    const [genCountRow] = await db
      .select({ n: count() })
      .from(schemaModule.generatedDocuments);
    const [auditCountRow] = await db
      .select({ n: count() })
      .from(schemaModule.auditLogs);
    expect(Number(genCountRow?.n ?? 0)).toBe(baselineGenDocCount);
    expect(Number(auditCountRow?.n ?? 0)).toBe(baselineAuditCount);
  });

  describe("1. number-to-words (Indonesian terbilangRupiah)", () => {
    it("formats 0, thousands, millions, billions, and rounded cents accurately", () => {
      expect(numberToWords.terbilangRupiah(0)).toBe("Nol Rupiah");
      expect(numberToWords.terbilangRupiah(1000)).toBe("Seribu Rupiah");
      expect(numberToWords.terbilangRupiah(1359750)).toBe(
        "Satu Juta Tiga Ratus Lima Puluh Sembilan Ribu Tujuh Ratus Lima Puluh Rupiah"
      );
      expect(numberToWords.terbilangRupiah(2500000000)).toBe(
        "Dua Milyar Lima Ratus Juta Rupiah"
      );
      expect(numberToWords.terbilangRupiah(1500.6)).toBe(
        "Seribu Lima Ratus Satu Rupiah"
      );
    });
  });

  describe("2. invoice-number formatting & sequence generation", () => {
    it("formats invoice numbers with padded SEQ, PT, CLIENT, ROMAN_MONTH, MONTH, YEAR", () => {
      expect(invoiceNumber.toRomanMonth(1)).toBe("I");
      expect(invoiceNumber.toRomanMonth(11)).toBe("XI");
      expect(invoiceNumber.toRomanMonth(12)).toBe("XII");

      const formatted = invoiceNumber.formatInvoiceNumber(
        "{SEQ3}/{PT}/{CLIENT}/{ROMAN_MONTH}/{YEAR}",
        {
          seq: 7,
          ptCode: "demo",
          clientCode: "sbi",
          date: "2026-11-23",
        }
      );
      expect(formatted).toBe("007/DEMO/SBI/XI/2026");
    });

    it("computes next invoice sequence ignoring year tokens", () => {
      const next = invoiceNumber.getNextInvoiceSequence(
        [{ invoiceNumber: "042/DEMO/SBI/X/2026" }],
        [{ invoiceNumber: "109/DEMO/SBI/XI/2026" }]
      );
      expect(next).toBe(110);
    });
  });

  describe("3. PDF Generators (Faktur/Kwitansi, Quotation, BAST/SJ)", () => {
    it("generates valid Faktur & Kwitansi PDF with Coretax 2-stage PPN", async () => {
      const data = fakturPdf.prepareFakturKwitansiData({
        projects: [
          {
            name: "Bearing 6308 SKF",
            qty: 2,
            unit: "EA",
            poUnitPrice: 1000000,
            poTotalBeforeTax: 2000000,
            hasPpn: true,
            poNumber: "7230015999",
            clientName: "PT Solusi Bangun Indonesia Tbk",
          },
        ],
        companyInfo: {
          name: "PT DEMO NINIWORKS",
          city: "Cilacap",
          vendorNumber: "5110187",
          directorName: "Direktur Demo",
          bankName: "Bank Mandiri",
          bankAccountNumber: "139-00-1234567-8",
          bankAccountHolder: "PT DEMO NINIWORKS",
        },
        invoiceNumber: "110/DEMO/SBI/XI/2026",
        invoiceDate: "2026-11-23",
        showStampAndSignature: true,
      });

      // Coretax 2-stage: DPP = round(11/12 * 2_000_000) = 1_833_333; PPN = round(0.12 * 1_833_333) = 220_000
      expect(data.subtotal).toBe(2000000);
      expect(data.dpp).toBe(1833333);
      expect(data.ppn).toBe(220000);
      expect(data.total).toBe(2220000);

      const result = await fakturPdf.generateFakturKwitansiPdfBlob(data);
      expect(result.fileName).toBe("Faktur_Kwitansi_7230015999.pdf");
      expect(await blobStartsWithPdfHeader(result.blob)).toBe(true);
    });

    it("generates valid Quotation PDF with Coretax 2-stage PPN and stamp/signature config", async () => {
      const totals = quotationPdf.calculateQuotationTotals(10000000, "ADD_12");
      expect(totals.dpp).toBe(9166667);
      expect(totals.ppn).toBe(1100000);
      expect(totals.total).toBe(11100000);

      const qNum = quotationPdf.formatQuotationNumber({
        seq: 5,
        companyCode: "DEMO",
        date: "2026-11-23",
        yearFormat: "4DIGIT",
      });
      expect(qNum).toBe("005/DEMO/PEN/XI/2026");

      const blob = await quotationPdf.generateQuotationPdf({
        quotationNumber: qNum,
        dateFormatted: "Cilacap, 23 November 2026",
        clientName: "PT. ADHI KARYA",
        clientAddressCity: "Jakarta",
        openingGreeting: "Dengan Hormat,",
        openingText: "Berikut penawaran harga material:",
        items: [
          {
            no: 1,
            partName: "Angle Valve DN50",
            typeBrand: "Kitz / Cast Steel",
            qty: 4,
            unit: "EA",
            price: 2500000,
            total: 10000000,
            notes: "Ready stock",
          },
        ],
        subtotal: 10000000,
        ppnMode: "ADD_12",
        dpp: totals.dpp,
        ppn: totals.ppn,
        total: totals.total,
        closingText: "Demikian penawaran kami.",
        companyName: "PT DEMO NINIWORKS",
        directorName: "Direktur Demo",
        directorTitle: "Direktur",
        showStampAndSignature: true,
        stampUrl: "/templates/demo-stamp.svg",
        signatureUrl: "/templates/demo-ttd.svg",
      });

      expect(await blobStartsWithPdfHeader(blob)).toBe(true);
    });

    it("generates valid BAST, Surat Jalan, and Combined PDFs (SBI & generic mode)", async () => {
      const baseData = bastSjPdf.prepareBastSjDataFromPo({
        po: {
          poNumber: "7230015888",
          clientName: "PT Solusi Bangun Indonesia Tbk",
          poDate: "2026-11-10",
          dueDate: "2026-11-25",
          contractValue: 5550000,
        },
        projects: [
          {
            code: "PRJ-TEST-1",
            name: "Mechanical Seal Pump",
            mmNumber: "10045678",
            qty: 2,
            unit: "EA",
            poUnitPrice: 2500000,
            poTotalBeforeTax: 5000000,
            hasPpn: true,
            poNumber: "7230015888",
            clientName: "PT Solusi Bangun Indonesia Tbk",
          },
        ],
        companyInfo: {
          name: "PT DEMO NINIWORKS",
          city: "Cilacap",
          address: "Jl. Industri No. 1 Cilacap",
          vendorNumber: "5110187",
          directorName: "Direktur Demo",
          sjSignerName: "PENANDATANGAN",
          featureFlags: { enableBastSbiTemplate: true },
        },
        bastNumber: "111/DEMO/SBI/XI/2026",
        bastDate: "2026-11-23",
        sjNumber: "111/DEMO/SBI/XI/2026",
        showStampAndSignature: true,
      });

      expect(baseData.useSbiTemplate).toBe(true);
      expect(baseData.total).toBe(5000000);

      const combined = await bastSjPdf.generateCombinedBastSjPdfBlob(baseData);
      expect(await blobStartsWithPdfHeader(combined.blob)).toBe(true);

      const genericData = { ...baseData, useSbiTemplate: false };
      const bastOnly = await bastSjPdf.generateBastPdfBlob(genericData);
      expect(await blobStartsWithPdfHeader(bastOnly.blob)).toBe(true);

      const sjOnly = await bastSjPdf.generateSuratJalanPdfBlob(genericData);
      expect(await blobStartsWithPdfHeader(sjOnly.blob)).toBe(true);
    });
  });

  describe("4. export-excel (CWE-1236 sanitization, CSV & real XLSX workbook)", () => {
    it("neutralizes formula injection while preserving numeric values", () => {
      expect(exportExcel.sanitizeCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
      expect(exportExcel.sanitizeCell("+cmd|' /C calc'!A0")).toBe(
        "'+cmd|' /C calc'!A0"
      );
      expect(exportExcel.sanitizeCell("@SUM(1+1)")).toBe("'@SUM(1+1)");
      expect(exportExcel.sanitizeCell("-50000")).toBe("-50000");
      expect(exportExcel.sanitizeCell(125000)).toBe(125000);
    });

    it("builds UTF-8 BOM CSV and valid XLSX workbook buffer via exceljs", async () => {
      const csv = exportExcel.buildCsvContent(
        ["No", "Item", "Total"],
        [
          [1, "=HYPERLINK(\"http://evil\")", 1500000],
          [2, "Bearing SKF", 2500000],
        ],
        "Rekap Penawaran"
      );
      expect(csv.startsWith("\uFEFF")).toBe(true);
      expect(csv).toContain("'=HYPERLINK");

      const xlsxBuffer = await exportExcel.buildExcelWorkbookBuffer({
        sheetName: "Rekap",
        title: "Rekap Dokumen",
        headers: ["No", "Nomor", "Nominal"],
        rows: [
          [1, "001/DEMO/PEN/XI/2026", 1500000],
          [2, "=CMD", 2500000],
        ],
      });
      expect(xlsxBuffer.byteLength).toBeGreaterThan(1000);
      // XLSX is a ZIP archive starting with PK\x03\x04
      expect(xlsxBuffer[0]).toBe(0x50);
      expect(xlsxBuffer[1]).toBe(0x4b);
    });
  });

  describe("5. generated-doc-service & /api/generated-documents RBAC + CRUD", () => {
    it("blocks unauthenticated (401) and unauthorized (403) requests", async () => {
      const unauthRes = await generatedDocsRoute.GET(
        new NextRequest("http://localhost:3000/api/generated-documents")
      );
      expect(unauthRes.status).toBe(401);

      const noAccessRes = await generatedDocsRoute.GET(
        new NextRequest("http://localhost:3000/api/generated-documents", {
          headers: noAccessHeaders,
        })
      );
      expect(noAccessRes.status).toBe(403);
    });

    it("supports full CRUD round-trip with Coretax recalc, safeJsonbValue, isSafeAssetUrl & delete RBAC", async () => {
      // 1. Reject unsafe asset URL inside payload
      const unsafeRes = await generatedDocsRoute.POST(
        new NextRequest("http://localhost:3000/api/generated-documents", {
          method: "POST",
          headers: new Headers({
            cookie: financeHeaders.get("cookie") || "",
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            docType: "QUOTATION",
            docNumber: "999/DEMO/PEN/XI/2026",
            title: "Unsafe Asset Test",
            clientName: "PT Test",
            date: "2026-11-23",
            hasPpn: true,
            subtotal: 1000000,
            payload: {
              qStampUrl: "javascript:alert(1)",
            },
          }),
        })
      );
      expect(unsafeRes.status).toBe(400);

      // 2. Create via POST as FINANCE (has document_generator.create)
      const createRes = await generatedDocsRoute.POST(
        new NextRequest("http://localhost:3000/api/generated-documents", {
          method: "POST",
          headers: new Headers({
            cookie: financeHeaders.get("cookie") || "",
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            docType: "FAKTUR_KWITANSI",
            docNumber: "998/DEMO/SBI/XI/2026",
            title: "Test Faktur Coretax",
            clientName: "PT Solusi Bangun Indonesia Tbk",
            date: "2026-11-23",
            hasPpn: true,
            subtotal: 2000000,
            // Pass stringified JSON payload to verify safeJsonbValue handling
            payload: JSON.stringify({
              fNumber: "998/DEMO/SBI/XI/2026",
              fStampUrl: "/templates/demo-stamp.svg",
              fSignatureUrl: "/templates/demo-ttd.svg",
            }),
          }),
        })
      );
      expect(createRes.status).toBe(201);
      const createdJson = await createRes.json();
      expect(createdJson.ok).toBe(true);
      const docId = createdJson.document.id as string;
      createdGenDocIds.push(docId);

      // Server recalculated 2-stage Coretax PPN
      expect(createdJson.document.subtotal).toBe(2000000);
      expect(createdJson.document.dppAmount).toBe(1833333);
      expect(createdJson.document.ppnAmount).toBe(220000);
      expect(createdJson.document.totalAmount).toBe(2220000);
      expect(createdJson.document.payload).toMatchObject({
        fNumber: "998/DEMO/SBI/XI/2026",
      });

      // 3. List via GET with docType + search filters
      const listRes = await generatedDocsRoute.GET(
        new NextRequest(
          "http://localhost:3000/api/generated-documents?docType=FAKTUR_KWITANSI&search=998/DEMO",
          { headers: financeHeaders }
        )
      );
      expect(listRes.status).toBe(200);
      const listJson = await listRes.json();
      expect(listJson.ok).toBe(true);
      expect(listJson.documents.some((d: { id: string }) => d.id === docId)).toBe(
        true
      );

      // 4. Update via PATCH as FINANCE
      const patchRes = await generatedDocByIdRoute.PATCH(
        new NextRequest(
          `http://localhost:3000/api/generated-documents/${encodeURIComponent(docId)}`,
          {
            method: "PATCH",
            headers: new Headers({
              cookie: financeHeaders.get("cookie") || "",
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              docType: "FAKTUR_KWITANSI",
              docNumber: "998/DEMO/SBI/XI/2026",
              title: "Test Faktur Updated Non-PPN",
              clientName: "PT Solusi Bangun Indonesia Tbk",
              date: "2026-11-23",
              hasPpn: false,
              subtotal: 3000000,
              payload: { note: "updated" },
            }),
          }
        ),
        { params: Promise.resolve({ id: docId }) }
      );
      expect(patchRes.status).toBe(200);
      const patchJson = await patchRes.json();
      expect(patchJson.document.title).toBe("Test Faktur Updated Non-PPN");
      expect(patchJson.document.ppnAmount).toBe(0);
      expect(patchJson.document.totalAmount).toBe(3000000);

      // 5. Delete as FINANCE must return 403 (document_generator.delete is sensitive)
      const financeDelRes = await generatedDocByIdRoute.DELETE(
        new NextRequest(
          `http://localhost:3000/api/generated-documents/${encodeURIComponent(docId)}`,
          {
            method: "DELETE",
            headers: financeHeaders,
          }
        ),
        { params: Promise.resolve({ id: docId }) }
      );
      expect(financeDelRes.status).toBe(403);

      // 6. Delete as SUPERADMIN returns 200
      const superDelRes = await generatedDocByIdRoute.DELETE(
        new NextRequest(
          `http://localhost:3000/api/generated-documents/${encodeURIComponent(docId)}`,
          {
            method: "DELETE",
            headers: superHeaders,
          }
        ),
        { params: Promise.resolve({ id: docId }) }
      );
      expect(superDelRes.status).toBe(200);

      // Verify service list no longer includes deleted record
      const remaining = await generatedDocService.listGeneratedDocuments({
        search: "998/DEMO/SBI/XI/2026",
      });
      expect(remaining.some((d) => d.id === docId)).toBe(false);
    });
  });
});
