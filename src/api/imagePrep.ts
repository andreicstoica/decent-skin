export interface PreparedPhoto {
  base64: string;
  previewUrl: string;
  bytes: number;
  width: number;
  height: number;
}

const DEFAULT_MAX_BYTES = 340_000;
const ATTEMPTS: readonly { maxEdge: number; quality: number }[] = [
  { maxEdge: 1600, quality: 0.82 },
  { maxEdge: 1600, quality: 0.72 },
  { maxEdge: 1600, quality: 0.62 },
  { maxEdge: 1600, quality: 0.5 },
  { maxEdge: 1200, quality: 0.62 },
  { maxEdge: 1200, quality: 0.48 },
];

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that photo. Try a JPEG or PNG image."));
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Could not encode photo as JPEG."));
      },
      "image/jpeg",
      quality,
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Could not read encoded photo."));
    };
    reader.onerror = () => reject(new Error("Could not read encoded photo."));
    reader.readAsDataURL(blob);
  });
}

function drawScaled(img: HTMLImageElement, maxEdge: number): { canvas: HTMLCanvasElement; width: number; height: number } {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) {
    throw new Error("Photo has empty dimensions.");
  }
  const scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable.");
  ctx.drawImage(img, 0, 0, width, height);
  return { canvas, width, height };
}

function makeThumbnailDataUrl(source: HTMLCanvasElement): string {
  const { width: srcW, height: srcH } = source;
  const scale = Math.min(1, 200 / Math.max(srcW, srcH));
  const thumb = document.createElement("canvas");
  thumb.width = Math.max(1, Math.round(srcW * scale));
  thumb.height = Math.max(1, Math.round(srcH * scale));
  const ctx = thumb.getContext("2d");
  if (!ctx) {
    thumb.width = 0;
    thumb.height = 0;
    return "";
  }
  ctx.drawImage(source, 0, 0, thumb.width, thumb.height);
  const url = thumb.toDataURL("image/jpeg", 0.7);
  thumb.width = 0;
  thumb.height = 0;
  return url;
}

/**
 * Re-encodes a camera or library photo on a canvas as an EXIF-stripped JPEG
 * sized to fit Decaid's 1 MiB plugin payload budget (two photos <= 340 KB each).
 */
export async function prepareBagPhoto(
  file: Blob,
  maxBytes = DEFAULT_MAX_BYTES,
): Promise<PreparedPhoto> {
  const objectUrl = URL.createObjectURL(file);
  let cachedCanvas: HTMLCanvasElement | null = null;
  try {
    const img = await loadImage(objectUrl);
    let lastWidth = 0;
    let lastHeight = 0;
    let cachedEdge = 0;

    for (const step of ATTEMPTS) {
      if (!cachedCanvas || cachedEdge !== step.maxEdge) {
        if (cachedCanvas) {
          cachedCanvas.width = 0;
          cachedCanvas.height = 0;
        }
        const scaled = drawScaled(img, step.maxEdge);
        cachedCanvas = scaled.canvas;
        lastWidth = scaled.width;
        lastHeight = scaled.height;
        cachedEdge = step.maxEdge;
      }
      const blob = await canvasToBlob(cachedCanvas, step.quality);
      if (blob.size <= maxBytes) {
        const dataUrl = await blobToDataUrl(blob);
        const comma = dataUrl.indexOf(",");
        const base64 = comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
        const previewUrl = makeThumbnailDataUrl(cachedCanvas) || dataUrl;
        return {
          base64,
          previewUrl,
          bytes: blob.size,
          width: lastWidth,
          height: lastHeight,
        };
      }
    }

    throw new Error("Photo is too large even after resizing. Try taking a closer shot of the label.");
  } finally {
    if (cachedCanvas) {
      cachedCanvas.width = 0;
      cachedCanvas.height = 0;
    }
    URL.revokeObjectURL(objectUrl);
  }
}
