/**
 * Pure clipboard paste utilities for `<AttachmentDropzone />`.
 * Prevents hijacking Ctrl+V / Cmd+V when the user is typing inside standard text controls.
 */

const TEXT_INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export function shouldHandleWindowPaste(
  activeTagName: string | null | undefined,
  isContentEditable: boolean
): boolean {
  if (isContentEditable) return false;
  if (!activeTagName) return true;
  return !TEXT_INPUT_TAGS.has(activeTagName.toUpperCase());
}

export function buildPastedScreenshotFilename(
  mimeType: string,
  now: Date = new Date()
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "_",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");

  const lower = (mimeType || "").toLowerCase();
  let ext = "png";
  if (lower.includes("jpeg") || lower.includes("jpg")) ext = "jpg";
  else if (lower.includes("webp")) ext = "webp";
  else if (lower.includes("gif")) ext = "gif";
  else if (lower.includes("pdf")) ext = "pdf";

  return `screenshot_${stamp}.${ext}`;
}

export function extractFileFromClipboard(
  clipboardData: DataTransfer | null | undefined,
  now: Date = new Date()
): File | null {
  if (!clipboardData) return null;

  if (clipboardData.files && clipboardData.files.length > 0) {
    const file = clipboardData.files[0];
    if (file && file.size > 0) {
      if (!file.name || file.name === "image.png") {
        return new File(
          [file],
          buildPastedScreenshotFilename(file.type || "image/png", now),
          { type: file.type || "image/png" }
        );
      }
      return file;
    }
  }

  if (clipboardData.items) {
    for (let i = 0; i < clipboardData.items.length; i++) {
      const item = clipboardData.items[i];
      if (item && item.kind === "file") {
        const blob = item.getAsFile();
        if (blob && blob.size > 0) {
          return new File(
            [blob],
            buildPastedScreenshotFilename(blob.type || item.type || "image/png", now),
            { type: blob.type || item.type || "image/png" }
          );
        }
      }
    }
  }

  return null;
}
