import zxing from '@zxing/library';
import sharp from 'sharp';
import { normalizeBarcode } from '../../modules/products/source.js';

const {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatOneDReader,
  RGBLuminanceSource,
} = zxing;

const SUPPORTED_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.ITF,
  BarcodeFormat.CODE_128,
];

function decodeRgbaBuffer(data: Buffer, width: number, height: number): string | null {
  const len = width * height;
  const luminances = new Uint8ClampedArray(len);
  for (let i = 0; i < len; i++) {
    const r = data[i * 4] ?? 0;
    const g = data[i * 4 + 1] ?? 0;
    const b = data[i * 4 + 2] ?? 0;
    luminances[i] = ((r + g * 2 + b) >> 2) & 0xff;
  }

  const hints = new Map<number, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  const reader = new MultiFormatOneDReader(hints);

  try {
    const source = new RGBLuminanceSource(luminances, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const result = reader.decode(bitmap);
    return normalizeBarcode(result.getText());
  } catch {
    return null;
  }
}

/**
 * Attempts to decode a retail barcode directly from an uploaded image buffer
 * (tries normal orientation and 90° rotation for sideways phone shots).
 */
export async function decodeBarcodeFromImageBuffer(imageBuffer: Buffer): Promise<string | null> {
  try {
    const base = sharp(imageBuffer)
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true });

    const { data, info } = await base.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const direct = decodeRgbaBuffer(data, info.width, info.height);
    if (direct) return direct;

    // Try 90° rotation for vertically-printed barcodes on bottles/pouches
    const rotated = await sharp(imageBuffer)
      .rotate(90)
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return decodeRgbaBuffer(rotated.data, rotated.info.width, rotated.info.height);
  } catch {
    return null;
  }
}
