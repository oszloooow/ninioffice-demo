import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIME_BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv; charset=utf-8",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const INLINE_EXTS = new Set(["pdf", "png", "jpg", "jpeg", "webp", "gif"]);

function isSafeSegment(segment: string): boolean {
  if (!segment || segment === "." || segment === "..") return false;
  if (segment.startsWith(".")) return false;
  if (segment.includes("/") || segment.includes("\\") || segment.includes("\0")) {
    return false;
  }
  return true;
}

/**
 * Serves runtime-uploaded files stored under `public/uploads/` so newly uploaded
 * or symlinked files remain accessible in Next.js standalone / `next start` mode.
 */
export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path: rawSegments } = await context.params;
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    return NextResponse.json({ error: "File tidak ditemukan." }, { status: 404 });
  }

  for (const seg of rawSegments) {
    if (!isSafeSegment(seg)) {
      return NextResponse.json({ error: "Path file tidak valid." }, { status: 400 });
    }
  }

  const fileName = rawSegments[rawSegments.length - 1];
  const ext = path.extname(fileName).replace(/^\./, "").toLowerCase();
  const contentType = MIME_BY_EXT[ext];
  if (!contentType) {
    return NextResponse.json(
      { error: "Tipe file tidak diizinkan." },
      { status: 403 }
    );
  }

  const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
  const candidatePath = path.resolve(uploadsRoot, ...rawSegments);
  if (!candidatePath.startsWith(`${uploadsRoot}${path.sep}`)) {
    return NextResponse.json({ error: "Path file tidak valid." }, { status: 400 });
  }

  try {
    const [realRoot, realTarget] = await Promise.all([
      fs.realpath(uploadsRoot),
      fs.realpath(candidatePath),
    ]);
    if (!realTarget.startsWith(`${realRoot}${path.sep}`)) {
      return NextResponse.json({ error: "Path file tidak valid." }, { status: 400 });
    }

    const stat = await fs.stat(realTarget);
    if (!stat.isFile()) {
      return NextResponse.json({ error: "File tidak ditemukan." }, { status: 404 });
    }

    const buffer = await fs.readFile(realTarget);
    const disposition = INLINE_EXTS.has(ext) ? "inline" : "attachment";
    const safeDispositionName = fileName.replace(/["\\\r\n]/g, "_");

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(buffer.byteLength),
        "Content-Disposition": `${disposition}; filename="${safeDispositionName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code?: unknown }).code)
        : "";
    if (code === "ENOENT" || code === "ENOTDIR") {
      return NextResponse.json(
        { error: "File tidak ditemukan." },
        { status: 404 }
      );
    }
    return NextResponse.json(
      { error: "Gagal membaca file." },
      { status: 500 }
    );
  }
}
