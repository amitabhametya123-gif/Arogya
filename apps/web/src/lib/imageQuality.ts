import { ALLOWED_IMAGE_MIME_TYPES, MAX_UPLOAD_SIZE_BYTES, MIN_IMAGE_DIMENSION_PX } from '@arogya/shared';

export interface ClientImageCheck {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  laplacianVariance: number;
  brightness: number;
  isBlurry: boolean;
  isLowRes: boolean;
  isTooDark: boolean;
  warnings: string[];
  error: string | null;
}

/**
 * Client-side pre-check before upload: MIME type, size, resolution, brightness,
 * and discrete Laplacian variance blur estimate.
 */
export async function checkImageQuality(file: File): Promise<ClientImageCheck> {
  const previewUrl = URL.createObjectURL(file);

  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      file,
      previewUrl,
      width: 0,
      height: 0,
      laplacianVariance: 0,
      brightness: 0,
      isBlurry: false,
      isLowRes: false,
      isTooDark: false,
      warnings: [],
      error: 'Unsupported format. Please upload JPEG, PNG, or WebP.',
    };
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    return {
      file,
      previewUrl,
      width: 0,
      height: 0,
      laplacianVariance: 0,
      brightness: 0,
      isBlurry: false,
      isLowRes: false,
      isTooDark: false,
      warnings: [],
      error: 'File exceeds the 10 MB upload limit.',
    };
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image could not be loaded'));
      el.src = previewUrl;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    const targetW = Math.min(256, width);
    const targetH = Math.max(1, Math.round((height / Math.max(1, width)) * targetW));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        previewUrl,
        width,
        height,
        laplacianVariance: 100,
        brightness: 128,
        isBlurry: false,
        isLowRes: width < MIN_IMAGE_DIMENSION_PX || height < MIN_IMAGE_DIMENSION_PX,
        isTooDark: false,
        warnings: [],
        error: null,
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const pixels = ctx.getImageData(0, 0, targetW, targetH).data;
    const gray = new Float32Array(targetW * targetH);
    let bSum = 0;

    for (let i = 0; i < gray.length; i++) {
      const r = pixels[i * 4] ?? 0;
      const g = pixels[i * 4 + 1] ?? 0;
      const b = pixels[i * 4 + 2] ?? 0;
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[i] = y;
      bSum += y;
    }

    const brightness = bSum / Math.max(1, gray.length);
    let sum = 0;
    let sumSq = 0;
    let count = 0;

    for (let y = 1; y < targetH - 1; y++) {
      for (let x = 1; x < targetW - 1; x++) {
        const idx = y * targetW + x;
        const lap =
          (gray[idx - 1] ?? 0) +
          (gray[idx + 1] ?? 0) +
          (gray[idx - targetW] ?? 0) +
          (gray[idx + targetW] ?? 0) -
          4 * (gray[idx] ?? 0);
        sum += lap;
        sumSq += lap * lap;
        count++;
      }
    }

    const mean = sum / Math.max(1, count);
    const variance = Math.max(0, sumSq / Math.max(1, count) - mean * mean);

    const isLowRes = width < MIN_IMAGE_DIMENSION_PX || height < MIN_IMAGE_DIMENSION_PX;
    const isBlurry = variance < 35;
    const isTooDark = brightness < 35;

    const warnings: string[] = [];
    if (isLowRes) warnings.push('Low resolution — move closer so the label fills the frame.');
    if (isBlurry) warnings.push('Photo looks blurry — hold steady and tap to refocus.');
    if (isTooDark) warnings.push('Lighting is dim — move to a brighter area or avoid shadows.');

    return {
      file,
      previewUrl,
      width,
      height,
      laplacianVariance: Math.round(variance * 10) / 10,
      brightness: Math.round(brightness * 10) / 10,
      isBlurry,
      isLowRes,
      isTooDark,
      warnings,
      error: null,
    };
  } catch {
    return {
      file,
      previewUrl,
      width: 0,
      height: 0,
      laplacianVariance: 0,
      brightness: 0,
      isBlurry: false,
      isLowRes: false,
      isTooDark: false,
      warnings: ['Could not run preview quality check on this browser.'],
      error: null,
    };
  }
}
