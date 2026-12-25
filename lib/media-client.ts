export interface ProcessedImage {
  full: Blob;
  thumb: Blob;
  format: "webp" | "gif";
  width: number;
  height: number;
  dominantColor: string;
  hasAlpha: boolean;
  previewHash: string;
}

const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_FULL_GIF_BYTES = 1_600_000;
const MAX_FULL_WEBP_BYTES = 1_000_000;
const MAX_THUMB_BYTES = 250_000;
const FULL_MAX_DIM = 1200;
const THUMB_MAX_DIM = 360;
const STATS_MAX_DIM = 64;

const FULL_QUALITIES = [0.82, 0.72, 0.62] as const;
const THUMB_QUALITIES = [0.78, 0.68, 0.58] as const;

const ACCEPTED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
]);
const ACCEPTED_EXT_RE = /\.(png|jpe?g|webp|gif)$/i;

function isGifHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 6 &&
    bytes[0] === 0x47 && // G
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x38 && // 8
    (bytes[4] === 0x37 || bytes[4] === 0x39) && // 7 or 9
    bytes[5] === 0x61 // a
  );
}

function fitDimensions(
  srcW: number,
  srcH: number,
  maxDim: number
): { width: number; height: number } {
  const longest = Math.max(srcW, srcH);
  if (longest <= maxDim) {
    return { width: Math.max(1, Math.round(srcW)), height: Math.max(1, Math.round(srcH)) };
  }
  const scale = maxDim / longest;
  return {
    width: Math.max(1, Math.round(srcW * scale)),
    height: Math.max(1, Math.round(srcH * scale)),
  };
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function computePreviewHash(blob: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  const hashBytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 8; i++) {
    hex += hashBytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error(`Failed to encode image as ${mimeType}`));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

async function encodeWebPWithFallback(
  canvas: HTMLCanvasElement,
  qualities: readonly number[],
  maxBytes: number,
  label: string
): Promise<Blob> {
  let lastBlob: Blob | null = null;
  for (const q of qualities) {
    const blob = await canvasToBlob(canvas, "image/webp", q);
    if (blob.type !== "image/webp") {
      throw new Error(
        "Your browser does not support WebP canvas encoding. Please use a modern Chromium, Firefox, or Safari browser."
      );
    }
    lastBlob = blob;
    if (blob.size <= maxBytes) {
      return blob;
    }
  }
  if (lastBlob) {
    throw new Error(
      `${label} WebP image is ${(lastBlob.size / 1024).toFixed(0)} KB even at lowest quality, exceeding the ${Math.round(maxBytes / 1000)} KB limit. Try cropping or using a simpler image.`
    );
  }
  throw new Error(`Failed to encode ${label} WebP image.`);
}

type DecodedSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function decodeImageSource(blob: Blob): Promise<DecodedSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement for browsers with partial ImageBitmap support
    }
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file. It may be corrupted or unsupported."));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function drawToCanvas(
  source: CanvasImageSource,
  width: number,
  height: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to acquire 2D canvas context for image processing.");
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

function sampleCanvasStats(
  source: CanvasImageSource,
  srcW: number,
  srcH: number
): { dominantColor: string; hasAlpha: boolean } {
  const { width, height } = fitDimensions(srcW, srcH, STATS_MAX_DIM);
  const canvas = drawToCanvas(source, width, height);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return { dominantColor: "#3f3f46", hasAlpha: false };
  }

  const { data } = ctx.getImageData(0, 0, width, height);
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let weightSum = 0;
  let hasAlpha = false;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 255) {
      hasAlpha = true;
    }
    if (a > 0) {
      const w = a / 255;
      rSum += data[i] * w;
      gSum += data[i + 1] * w;
      bSum += data[i + 2] * w;
      weightSum += w;
    }
  }

  if (weightSum === 0) {
    return { dominantColor: "#3f3f46", hasAlpha };
  }

  const toHex = (val: number) =>
    Math.min(255, Math.max(0, Math.round(val))).toString(16).padStart(2, "0");

  return {
    dominantColor: `#${toHex(rSum / weightSum)}${toHex(gSum / weightSum)}${toHex(bSum / weightSum)}`,
    hasAlpha,
  };
}

/**
 * Validates and processes a user-selected image entirely in the browser:
 * - Accepts PNG, JPEG, WebP, or GIF up to 15 MB.
 * - Preserves original animated GIF bytes (<= 1,600,000 bytes) with a static WebP thumbnail.
 * - Resizes static images to WebP (<= 1200px full, <= 360px thumb).
 */
export async function processImageFile(file: File): Promise<ProcessedImage> {
  if (typeof document === "undefined") {
    throw new Error("processImageFile can only be run in the browser.");
  }

  if (!file || file.size === 0) {
    throw new Error("Selected file is empty.");
  }

  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(
      `File is ${(file.size / (1024 * 1024)).toFixed(1)} MB; maximum input size is 15 MB.`
    );
  }

  const mimeOk = file.type ? ACCEPTED_MIME_TYPES.has(file.type.toLowerCase()) : false;
  const extOk = ACCEPTED_EXT_RE.test(file.name);
  if (!mimeOk && !extOk) {
    throw new Error("Unsupported file type. Please choose a PNG, JPEG, WebP, or GIF image.");
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const isGif = isGifHeader(rawBytes);

  if (isGif && rawBytes.length > MAX_FULL_GIF_BYTES) {
    throw new Error(
      `GIF is ${(rawBytes.length / 1000).toFixed(0)} KB; animated GIFs must be at most 1,600 KB (1.6 MB).`
    );
  }

  const decodeBlob = isGif
    ? new Blob([toArrayBuffer(rawBytes)], { type: "image/gif" })
    : new Blob([toArrayBuffer(rawBytes)], { type: file.type || "image/png" });

  const decoded = await decodeImageSource(decodeBlob);
  try {
    if (decoded.width <= 0 || decoded.height <= 0) {
      throw new Error("Image has invalid dimensions.");
    }

    const { dominantColor, hasAlpha } = sampleCanvasStats(
      decoded.source,
      decoded.width,
      decoded.height
    );

    const thumbDims = fitDimensions(decoded.width, decoded.height, THUMB_MAX_DIM);
    const thumbCanvas = drawToCanvas(decoded.source, thumbDims.width, thumbDims.height);
    const thumb = await encodeWebPWithFallback(
      thumbCanvas,
      THUMB_QUALITIES,
      MAX_THUMB_BYTES,
      "Thumbnail"
    );

    if (isGif) {
      const full = new Blob([toArrayBuffer(rawBytes)], { type: "image/gif" });
      const previewHash = await computePreviewHash(full);
      return {
        full,
        thumb,
        format: "gif",
        width: decoded.width,
        height: decoded.height,
        dominantColor,
        hasAlpha,
        previewHash,
      };
    }

    const fullDims = fitDimensions(decoded.width, decoded.height, FULL_MAX_DIM);
    const fullCanvas = drawToCanvas(decoded.source, fullDims.width, fullDims.height);
    const full = await encodeWebPWithFallback(
      fullCanvas,
      FULL_QUALITIES,
      MAX_FULL_WEBP_BYTES,
      "Full"
    );
    const previewHash = await computePreviewHash(full);

    return {
      full,
      thumb,
      format: "webp",
      width: fullDims.width,
      height: fullDims.height,
      dominantColor,
      hasAlpha,
      previewHash,
    };
  } finally {
    decoded.cleanup();
  }
}
