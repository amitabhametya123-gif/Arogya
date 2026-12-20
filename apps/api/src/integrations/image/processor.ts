import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_EDGE_PX,
} from '@arogya/shared';
import { IMAGE_QUALITY_THRESHOLDS } from '../../config/thresholds.js';
import { HttpError } from '../../middleware/errorHandler.js';

export interface ImageQualityMetrics {
  width: number;
  height: number;
  brightness: number; // 0..255
  laplacianVariance: number;
  isBlurry: boolean;
  isTooDark: boolean;
  isTooBright: boolean;
  isLowResolution: boolean;
  warnings: string[];
  passedGate: boolean;
}

export interface ProcessedImageResult {
  buffer: Buffer;
  mimeType: string;
  extension: string;
  width: number;
  height: number;
  sizeBytes: number;
  sha256: string;
  qualityMetrics: ImageQualityMetrics;
}

/**
 * Computes approximate Laplacian variance (focus/sharpness) and mean brightness
 * on a downscaled grayscale buffer.
 */
async function computeQualityMetrics(imageBuffer: Buffer, width: number, height: number): Promise<ImageQualityMetrics> {
  const { data, info } = await sharp(imageBuffer)
    .resize({ width: 320, height: 320, fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;

  // Mean brightness
  let brightnessSum = 0;
  for (let i = 0; i < data.length; i++) {
    brightnessSum += data[i] ?? 0;
  }
  const brightness = Math.round((brightnessSum / Math.max(1, data.length)) * 10) / 10;

  // Discrete 4-neighbor Laplacian variance
  let sum = 0;
  let sumSq = 0;
  let count = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const idx = y * w + x;
      const center = data[idx] ?? 0;
      const lap =
        (data[idx - 1] ?? 0) +
        (data[idx + 1] ?? 0) +
        (data[idx - w] ?? 0) +
        (data[idx + w] ?? 0) -
        4 * center;
      sum += lap;
      sumSq += lap * lap;
      count++;
    }
  }
  const mean = sum / Math.max(1, count);
  const variance = sumSq / Math.max(1, count) - mean * mean;
  const laplacianVariance = Math.round(Math.max(0, variance) * 10) / 10;

  const isLowResolution =
    width < IMAGE_QUALITY_THRESHOLDS.minWidth || height < IMAGE_QUALITY_THRESHOLDS.minHeight;
  const isBlurry = laplacianVariance < IMAGE_QUALITY_THRESHOLDS.minLaplacianVariance;
  const isTooDark = brightness < IMAGE_QUALITY_THRESHOLDS.minBrightness;
  const isTooBright = brightness > IMAGE_QUALITY_THRESHOLDS.maxBrightness;

  const warnings: string[] = [];
  if (isLowResolution) {
    warnings.push('Image resolution is low — move closer so the label fills the frame.');
  }
  if (isBlurry) {
    warnings.push('Photo appears blurry — hold the camera steady and refocus before capturing.');
  }
  if (isTooDark) {
    warnings.push('Photo looks too dark — move into brighter, even lighting.');
  }
  if (isTooBright) {
    warnings.push('Photo appears overexposed — avoid harsh glare or direct flash.');
  }

  return {
    width,
    height,
    brightness,
    laplacianVariance,
    isBlurry,
    isTooDark,
    isTooBright,
    isLowResolution,
    warnings,
    passedGate: !isLowResolution && !isTooDark,
  };
}

/**
 * Validates image strictly by magic bytes (NOT file extension), decodes & re-encodes with sharp
 * to strip EXIF (including GPS) and embedded payloads, normalizes orientation/size, and computes quality.
 */
export async function validateAndProcessImage(
  rawBuffer: Buffer,
  maxBytes: number
): Promise<ProcessedImageResult> {
  if (!rawBuffer || rawBuffer.length === 0) {
    throw new HttpError(400, 'EMPTY_IMAGE', 'Uploaded image file is empty.');
  }
  if (rawBuffer.length > maxBytes) {
    throw new HttpError(413, 'FILE_TOO_LARGE', `Image exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
  }

  const detected = await fileTypeFromBuffer(rawBuffer);
  if (
    !detected ||
    !(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(detected.mime)
  ) {
    throw new HttpError(
      400,
      'UNSUPPORTED_IMAGE_TYPE',
      'Only JPEG, PNG, and WebP images are accepted (verified by file signature).'
    );
  }

  let metadata: sharp.Metadata;
  try {
    metadata = await sharp(rawBuffer, { animated: false, limitInputPixels: 25_000_000 }).metadata();
  } catch {
    throw new HttpError(400, 'INVALID_IMAGE', 'File could not be decoded as a valid image.');
  }

  if (!metadata.width || !metadata.height) {
    throw new HttpError(400, 'INVALID_IMAGE', 'Image dimensions could not be determined.');
  }
  if ((metadata.pages ?? 1) > 1) {
    throw new HttpError(400, 'ANIMATED_IMAGE_NOT_SUPPORTED', 'Animated or multi-page images are not supported.');
  }

  const basePipeline = sharp(rawBuffer, { animated: false, limitInputPixels: 25_000_000 })
    .rotate() // auto-rotate from EXIF before stripping metadata
    .resize({
      width: MAX_IMAGE_EDGE_PX,
      height: MAX_IMAGE_EDGE_PX,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .normalize(); // mild contrast normalization for OCR readability

  let outputBuffer: Buffer;
  let mimeType: string;
  let extension: string;

  if (detected.mime === 'image/png') {
    outputBuffer = await basePipeline.png({ compressionLevel: 8 }).toBuffer();
    mimeType = 'image/png';
    extension = 'png';
  } else if (detected.mime === 'image/webp') {
    outputBuffer = await basePipeline.webp({ quality: 88 }).toBuffer();
    mimeType = 'image/webp';
    extension = 'webp';
  } else {
    outputBuffer = await basePipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer();
    mimeType = 'image/jpeg';
    extension = 'jpg';
  }

  const processedMeta = await sharp(outputBuffer).metadata();
  const width = processedMeta.width ?? metadata.width;
  const height = processedMeta.height ?? metadata.height;
  const sha256 = crypto.createHash('sha256').update(outputBuffer).digest('hex');
  const qualityMetrics = await computeQualityMetrics(outputBuffer, width, height);

  return {
    buffer: outputBuffer,
    mimeType,
    extension,
    width,
    height,
    sizeBytes: outputBuffer.length,
    sha256,
    qualityMetrics,
  };
}
