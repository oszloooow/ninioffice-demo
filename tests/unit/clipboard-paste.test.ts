import { describe, expect, it } from "vitest";
import {
  buildPastedScreenshotFilename,
  shouldHandleWindowPaste,
} from "@/lib/clipboard-paste";

describe("Task 5: Clipboard Paste Helpers for AttachmentDropzone", () => {
  it("never hijacks Ctrl+V when cursor is focused in INPUT, TEXTAREA, SELECT, or contentEditable", () => {
    expect(shouldHandleWindowPaste("INPUT", false)).toBe(false);
    expect(shouldHandleWindowPaste("input", false)).toBe(false);
    expect(shouldHandleWindowPaste("TEXTAREA", false)).toBe(false);
    expect(shouldHandleWindowPaste("SELECT", false)).toBe(false);
    expect(shouldHandleWindowPaste("DIV", true)).toBe(false);
    expect(shouldHandleWindowPaste("BODY", false)).toBe(true);
    expect(shouldHandleWindowPaste("DIV", false)).toBe(true);
    expect(shouldHandleWindowPaste(null, false)).toBe(true);
  });

  it("generates deterministic screenshot filenames with extension derived from MIME", () => {
    const fixed = new Date("2026-11-25T06:05:09.000Z"); // 13:05:09 WIB
    const pngName = buildPastedScreenshotFilename("image/png", fixed);
    expect(pngName).toMatch(/^screenshot_\d{8}_\d{6}\.png$/);

    const jpgName = buildPastedScreenshotFilename("image/jpeg", fixed);
    expect(jpgName).toMatch(/^screenshot_\d{8}_\d{6}\.jpg$/);

    const webpName = buildPastedScreenshotFilename("image/webp", fixed);
    expect(webpName).toMatch(/^screenshot_\d{8}_\d{6}\.webp$/);
  });
});
