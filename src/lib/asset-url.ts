const IMAGE_DATA_URI_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/i;
const PDF_DATA_URI_REGEX =
  /^data:application\/pdf;base64,[A-Za-z0-9+/]+={0,2}$/i;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;

export interface SafeAssetUrlOptions {
  allowPdfDataUri?: boolean;
}

/**
 * Validates that an uploaded asset or document URL uses only safe schemes:
 * empty string, single-slash relative path (`/`), `http://`, `https://`,
 * base64 raster image data URI, or (when enabled) base64 PDF data URI.
 */
export function isSafeAssetUrl(
  raw: string | null | undefined,
  options?: SafeAssetUrlOptions
): boolean {
  if (raw === null || raw === undefined) {
    return true;
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return true;
  }
  if (CONTROL_CHAR_REGEX.test(trimmed)) {
    return false;
  }

  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.startsWith("/\\");
  }

  if (IMAGE_DATA_URI_REGEX.test(trimmed)) {
    return true;
  }

  if (options?.allowPdfDataUri && PDF_DATA_URI_REGEX.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}
