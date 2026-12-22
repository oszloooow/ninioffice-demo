import { jsPDF } from "jspdf";
import { isSafeAssetUrl } from "@/lib/asset-url";

export interface LoadedPdfImage {
  dataUrl: string;
  format: "PNG" | "JPEG";
  width: number;
  height: number;
}

export function detectPdfImageFormat(dataUrl: string): "PNG" | "JPEG" {
  if (dataUrl.startsWith("data:image/png")) return "PNG";
  if (dataUrl.startsWith("data:image/webp")) return "PNG";
  return "JPEG";
}

export async function loadPdfImage(
  url?: string | null,
  options?: { stripWhiteBg?: boolean }
): Promise<LoadedPdfImage | null> {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || !isSafeAssetUrl(trimmed, { allowPdfDataUri: false })) {
    return null;
  }
  if (typeof window === "undefined") {
    return null;
  }

  let dataUrl = trimmed;
  if (!dataUrl.startsWith("data:image/")) {
    try {
      const res = await fetch(trimmed);
      if (!res.ok) return null;
      const blob = await res.blob();
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("FileReader error"));
        reader.readAsDataURL(blob);
      });
      if (!dataUrl) return null;
    } catch {
      return null;
    }
  }

  return new Promise<LoadedPdfImage>((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || 180;
      const h = img.naturalHeight || 120;

      if (typeof document === "undefined") {
        resolve({
          dataUrl,
          format: detectPdfImageFormat(dataUrl),
          width: w,
          height: h,
        });
        return;
      }

      if (!options?.stripWhiteBg) {
        if (
          dataUrl.startsWith("data:image/png") ||
          dataUrl.startsWith("data:image/jpeg") ||
          dataUrl.startsWith("data:image/jpg")
        ) {
          resolve({
            dataUrl,
            format: detectPdfImageFormat(dataUrl),
            width: w,
            height: h,
          });
          return;
        }
      }

      try {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({
            dataUrl,
            format: detectPdfImageFormat(dataUrl),
            width: w,
            height: h,
          });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);

        if (options?.stripWhiteBg) {
          const imgData = ctx.getImageData(0, 0, w, h);
          const pixels = imgData.data;
          let alreadyHasTransparency = false;
          for (let i = 3; i < pixels.length; i += 16) {
            if (pixels[i] < 245) {
              alreadyHasTransparency = true;
              break;
            }
          }
          if (!alreadyHasTransparency) {
            for (let i = 0; i < pixels.length; i += 4) {
              const r = pixels[i];
              const g = pixels[i + 1];
              const b = pixels[i + 2];
              const minCh = Math.min(r, g, b);
              if (r > 235 && g > 235 && b > 235) {
                pixels[i + 3] = 0;
              } else if (minCh > 100) {
                pixels[i + 3] = Math.min(
                  255,
                  Math.max(0, Math.round(((255 - minCh) * 255) / (255 - 100)))
                );
              }
            }
            ctx.putImageData(imgData, 0, 0);
          }
        }

        const outPng = canvas.toDataURL("image/png");
        resolve({ dataUrl: outPng, format: "PNG", width: w, height: h });
      } catch {
        resolve({
          dataUrl,
          format: detectPdfImageFormat(dataUrl),
          width: w,
          height: h,
        });
      }
    };
    img.onerror = () => {
      resolve({
        dataUrl,
        format: detectPdfImageFormat(dataUrl),
        width: 180,
        height: 120,
      });
    };
    img.src = dataUrl;
  });
}

function fitContained(
  img: LoadedPdfImage,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  const ratio =
    img.width > 0 && img.height > 0 ? img.width / img.height : maxW / maxH;
  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }
  return { w, h };
}

/**
 * Draws Company Stamp (left) + Signature (overlapping right side of Stamp) consistently in PDFs.
 */
export function drawPdfStampAndSignature(
  pdf: jsPDF,
  params: {
    centerX: number;
    topY: number;
    stampImg?: LoadedPdfImage | null;
    sigImg?: LoadedPdfImage | null;
    stampSizeMm?: number;
    sigMaxWMm?: number;
    sigMaxHMm?: number;
  }
): void {
  const {
    centerX,
    topY,
    stampImg,
    sigImg,
    stampSizeMm = 19.5,
    sigMaxWMm = 27,
    sigMaxHMm = 20,
  } = params;

  if (stampImg) {
    const fittedStamp = fitContained(stampImg, stampSizeMm, stampSizeMm);
    const stampX = centerX - stampSizeMm - 1.0;
    const stampY = topY;
    pdf.addImage(
      stampImg.dataUrl,
      stampImg.format,
      stampX,
      stampY,
      fittedStamp.w,
      fittedStamp.h
    );
  }

  if (sigImg) {
    const fittedSig = fitContained(sigImg, sigMaxWMm, sigMaxHMm);
    const sigX = stampImg
      ? centerX - fittedSig.w * 0.42
      : centerX - fittedSig.w / 2;
    const sigY = topY + Math.max(0, (stampSizeMm - fittedSig.h) / 2);
    pdf.addImage(
      sigImg.dataUrl,
      sigImg.format,
      sigX,
      sigY,
      fittedSig.w,
      fittedSig.h
    );
  }
}
