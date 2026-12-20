import {
  buildSearchQueries,
  normalizeToken,
  PackagingObservation,
  rankProductCandidates,
  segmentOcrText,
} from '@arogya/shared';
import { prisma } from '../db/prisma.js';
import { NotConfiguredError } from '../integrations/errors.js';
import { ImageQualityMetrics } from '../integrations/image/processor.js';
import { getOcrProvider } from '../integrations/ocr/index.js';
import {
  openBeautyFactsClient,
  openFoodFactsClient,
} from '../integrations/openfoodfacts/index.js';
import { getObjectStorage } from '../integrations/storage/index.js';
import { getVisionProvider } from '../integrations/vision/index.js';
import { logger } from '../lib/logger.js';
import { upsertExternalProduct } from '../modules/products/importer.js';

export interface ProcessScanJobData {
  scanId: string;
}

/**
 * Executes the background scan pipeline for both PRODUCT and INGREDIENTS scans.
 * Never fabricates data: missing provider credentials mark NEEDS_REVIEW with an explicit notice.
 */
export async function processScanJob(data: ProcessScanJobData): Promise<void> {
  const { scanId } = data;
  const scan = await prisma.scan.findUnique({
    where: { id: scanId },
    include: { images: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } } },
  });
  if (!scan) return;

  try {
    await prisma.scan.update({
      where: { id: scanId },
      data: { status: 'PROCESSING', progressStage: 'checking_quality', failureCode: null, failureMessage: null },
    });

    if (scan.images.length === 0) {
      await prisma.scan.update({
        where: { id: scanId },
        data: {
          status: 'FAILED',
          failureCode: 'NO_IMAGES',
          failureMessage: 'No images attached to this scan.',
        },
      });
      return;
    }

    // 1. Check quality gates across all uploaded photos
    const passedImages = scan.images.filter((img) => {
      const m = img.qualityMetrics as unknown as ImageQualityMetrics | null;
      return !m || m.passedGate !== false;
    });

    if (passedImages.length === 0) {
      const advice = Array.from(
        new Set(
          scan.images.flatMap((img) => {
            const m = img.qualityMetrics as unknown as ImageQualityMetrics | null;
            return m?.warnings ?? [];
          })
        )
      ).join(' ');

      await prisma.scan.update({
        where: { id: scanId },
        data: {
          status: 'FAILED',
          failureCode: 'NEEDS_BETTER_PHOTO',
          failureMessage:
            advice || 'All photos failed quality checks. Hold steady, use brighter light, and move closer.',
        },
      });
      return;
    }

    // 2. Load sanitized buffers from storage
    const storage = getObjectStorage();
    const buffers: Array<{ imageId: string; buffer: Buffer }> = [];
    for (const img of scan.images) {
      const buf = await storage.get(img.storageKey);
      buffers.push({ imageId: img.id, buffer: buf });
    }

    // 3. OCR step (may throw NotConfiguredError)
    await prisma.scan.update({
      where: { id: scanId },
      data: { progressStage: 'reading_text' },
    });

    const ocr = getOcrProvider();
    let mergedText = '';
    const ocrBlocks: Array<{ text: string; confidence: number }> = [];
    let ocrNotConfigured: string | null = null;

    if (!ocr.configured) {
      ocrNotConfigured =
        'OCR service is not configured on this server (set OCR_PROVIDER=tesseract for free local OCR or configure GOOGLE_CLOUD_VISION_API_KEY). You can type or paste the label text manually to run a full ingredient analysis.';
    } else {
      for (const item of buffers) {
        try {
          const out = await ocr.read(item.buffer, { languages: ['en', 'hi', 'bn'] });
          await prisma.ocrResult.upsert({
            where: { scanImageId: item.imageId },
            update: {
              provider: out.provider,
              modelVersion: out.modelVersion ?? null,
              language: out.language,
              rawText: out.rawText,
              blocks: out.blocks as object,
            },
            create: {
              scanImageId: item.imageId,
              provider: out.provider,
              modelVersion: out.modelVersion ?? null,
              language: out.language,
              rawText: out.rawText,
              blocks: out.blocks as object,
            },
          });
          if (out.rawText.trim()) {
            mergedText += `${mergedText ? '\n' : ''}${out.rawText.trim()}`;
          }
          ocrBlocks.push(...out.blocks);
        } catch (err) {
          if (err instanceof NotConfiguredError) {
            ocrNotConfigured = err.message;
            break;
          }
          throw err;
        }
      }
    }

    // Branch A: Ingredients Photo Scan
    if (scan.kind === 'INGREDIENTS') {
      const segmented = mergedText ? segmentOcrText(mergedText) : null;
      let aiStructured: unknown = null;
      let visionNotice: string | null = null;

      const vision = getVisionProvider();
      if (mergedText && vision.configured) {
        try {
          aiStructured = await vision.structureLabel(
            mergedText,
            buffers.map((b) => b.buffer)
          );
        } catch (err) {
          visionNotice = err instanceof Error ? err.message : 'AI structuring unavailable';
          await prisma.errorEvent.create({
            data: {
              scope: 'vision.structureLabel',
              code: 'VISION_FALLBACK',
              message: visionNotice.slice(0, 500),
              context: { scanId },
            },
          });
        }
      } else if (!vision.configured) {
        visionNotice =
          'Optional AI structuring is not configured (ANTHROPIC_API_KEY). Using deterministic parser on OCR/user text.';
      }

      await prisma.scan.update({
        where: { id: scanId },
        data: {
          status: 'NEEDS_REVIEW',
          progressStage: 'awaiting_review',
          detectedProductType: segmented?.detectedProductType ?? null,
          failureCode: ocrNotConfigured ? 'OCR_NOT_CONFIGURED' : null,
          failureMessage: ocrNotConfigured,
          metadata: {
            ...(typeof scan.metadata === 'object' && scan.metadata ? scan.metadata : {}),
            segmented,
            aiStructured,
            integrationNotices: [ocrNotConfigured, visionNotice].filter(Boolean),
          } as object,
        },
      });
      return;
    }

    // Branch B: Product Photo Scan
    await prisma.scan.update({
      where: { id: scanId },
      data: { progressStage: 'identifying_product' },
    });

    const vision = getVisionProvider();
    let observation: PackagingObservation | null = null;
    let visionNotConfigured: string | null = null;

    if (!vision.configured) {
      visionNotConfigured =
        'Vision identification is not configured on this server (missing ANTHROPIC_API_KEY). Use manual search or switch to Ingredients Photo Scan.';
    } else {
      try {
        observation = await vision.describePackaging(
          buffers.map((b) => b.buffer),
          mergedText || undefined
        );
      } catch (err) {
        if (err instanceof NotConfiguredError) {
          visionNotConfigured = err.message;
        } else {
          await prisma.errorEvent.create({
            data: {
              scope: 'vision.describePackaging',
              code: 'VISION_ERROR',
              message: (err instanceof Error ? err.message : 'Vision failed').slice(0, 500),
              context: { scanId },
            },
          });
          await prisma.scan.update({
            where: { id: scanId },
            data: {
              status: 'NEEDS_REVIEW',
              progressStage: 'awaiting_confirmation',
              failureCode: 'AI_TIMEOUT_OR_FAILURE',
              failureMessage:
                'Automatic identification failed or timed out. You can search manually, add clearer photos, or scan the ingredients label.',
            },
          });
          return;
        }
      }
    }

    // Check multiple products edge case
    if (observation?.multipleProductsDetected) {
      await prisma.scan.update({
        where: { id: scanId },
        data: {
          status: 'NEEDS_REVIEW',
          progressStage: 'awaiting_confirmation',
          failureCode: 'MULTIPLE_PRODUCTS_DETECTED',
          failureMessage:
            'Multiple distinct products appear in the photo. Please retake focusing on a single product.',
          metadata: { observation } as object,
        },
      });
      return;
    }

    // Extract high-confidence, readable packaging words (skip symbols & low-conf OCR junk)
    const BOILERPLATE_WORDS = new Set([
      'no', 'with', 'and', 'the', 'for', 'from', 'artificial', 'flavour', 'flavours',
      'flavor', 'flavors', 'added', 'preservative', 'preservatives', 'new', 'pack',
      'net', 'wt', 'weight', 'serving', 'per', 'best', 'before', 'contains',
      'ingredients', 'energy', 'kcal', 'mrp', 'india', 'fssai', 'fda',
      'finest', 'farm', 'fresh', 'real', 'made', 'taste', 'great', 'quality',
    ]);

    const confidentWords = ocrBlocks
      .map((b) => ({
        word: b.text.replace(/[^A-Za-z&']/g, '').trim(),
        confidence: b.confidence,
      }))
      .filter((b) => {
        const lower = b.word.toLowerCase();
        return (
          b.confidence >= 0.55 &&
          b.word.length >= 3 &&
          /^[A-Za-z][A-Za-z'&]*$/.test(b.word) &&
          !BOILERPLATE_WORDS.has(lower)
        );
      })
      .sort((a, b) => b.confidence - a.confidence || b.word.length - a.word.length);

    const uniqueKeywords: string[] = [];
    const seenLower = new Set<string>();
    for (const cw of confidentWords) {
      const k = cw.word.toLowerCase();
      if (!seenLower.has(k)) {
        seenLower.add(k);
        uniqueKeywords.push(cw.word);
      }
      if (uniqueKeywords.length >= 6) break;
    }

    // Build clean search queries from observation or high-confidence OCR words
    const ocrCombinedQuery = uniqueKeywords.slice(0, 4).join(' ').trim();
    const ocrFallbackQueries = uniqueKeywords.length > 0
      ? Array.from(
          new Set([
            ...(ocrCombinedQuery ? [ocrCombinedQuery] : []),
            ...(uniqueKeywords.length >= 2 ? [`${uniqueKeywords[0]} ${uniqueKeywords[1]}`] : []),
            ...(uniqueKeywords.length >= 3 ? [uniqueKeywords.slice(0, 3).join(' ')] : []),
          ])
        )
      : [];

    const queries = observation
      ? buildSearchQueries(observation)
      : ocrFallbackQueries;

    if (queries.length === 0) {
      await prisma.scan.update({
        where: { id: scanId },
        data: {
          status: 'NEEDS_REVIEW',
          progressStage: 'awaiting_confirmation',
          failureCode: ocrNotConfigured && visionNotConfigured ? 'VISION_NOT_CONFIGURED' : 'UNKNOWN_PRODUCT',
          failureMessage:
            ocrNotConfigured && visionNotConfigured
              ? visionNotConfigured
              : 'We could not read enough clear text from this photo to identify the product. Search manually below, upload a brighter straight-on photo, or scan the ingredients label instead.',
          metadata: {
            ocrKeywords: uniqueKeywords,
            integrationNotices: [ocrNotConfigured, visionNotConfigured].filter(Boolean),
          } as object,
        },
      });
      return;
    }

    const detectedType = observation?.productType.value ?? null;

    // Search internal DB first
    const dbMap = new Map<string, { id: string; name: string; brandName: string | null; category: string; quantity: string | null; type: 'FOOD' | 'COSMETIC'; dataCompleteness: number }>();

    for (const q of queries.slice(0, 3)) {
      const norm = normalizeToken(q);
      const hits = await prisma.product.findMany({
        where: {
          ...(detectedType ? { type: detectedType } : {}),
          OR: [
            ...(norm ? [{ normalizedName: { contains: norm } }] : []),
            { name: { contains: q, mode: 'insensitive' } },
            { brand: { name: { contains: q, mode: 'insensitive' } } },
          ],
        },
        include: { brand: true },
        take: 10,
      });
      for (const h of hits) {
        dbMap.set(h.id, {
          id: h.id,
          name: h.name,
          brandName: h.brand?.name ?? null,
          category: h.category,
          quantity: h.quantity,
          type: h.type,
          dataCompleteness: h.dataCompleteness,
        });
      }
    }

    // If few local matches, query real OFF / OBF using the best clean query
    if (dbMap.size < 3 && queries[0]) {
      const client = detectedType === 'COSMETIC' ? openBeautyFactsClient : openFoodFactsClient;
      for (const q of queries.slice(0, 2)) {
        const extResults = await client.searchProducts(q, 6);
        for (const ext of extResults) {
          const upserted = await upsertExternalProduct(ext);
          dbMap.set(upserted.id, {
            id: upserted.id,
            name: upserted.name,
            brandName: ext.brandName,
            category: upserted.category,
            quantity: upserted.quantity,
            type: upserted.type,
            dataCompleteness: upserted.dataCompleteness,
          });
        }
        if (dbMap.size >= 3) break;
      }
    }

    const rankObs: PackagingObservation = observation ?? {
      brand: { value: null, confidence: 0 },
      productName: { value: queries[0]!, confidence: 0.5 },
      variant: { value: null, confidence: 0 },
      packSize: { value: null, confidence: 0 },
      category: { value: null, confidence: 0 },
      productType: { value: detectedType, confidence: detectedType ? 0.6 : 0 },
      claims: [],
      dominantColors: [],
      multipleProductsDetected: false,
      language: null,
    };

    const ranked = rankProductCandidates(rankObs, Array.from(dbMap.values()));

    await prisma.productMatchCandidate.deleteMany({ where: { scanId } });
    if (ranked.candidates.length > 0) {
      await prisma.productMatchCandidate.createMany({
        data: ranked.candidates.map((c) => ({
          scanId,
          productId: c.productId,
          confidence: c.confidence,
          rank: c.rank,
          evidence: c.evidence as object,
        })),
      });
    }

    await prisma.scan.update({
      where: { id: scanId },
      data: {
        status: 'NEEDS_REVIEW',
        progressStage: 'awaiting_confirmation',
        detectedProductType: detectedType,
        failureCode:
          ranked.decision === 'NO_MATCH' ? 'UNKNOWN_PRODUCT' : null,
        failureMessage:
          ranked.decision === 'NO_MATCH'
            ? `No confident match found from OCR text (${queries[0]}). Tap one of the extracted keywords below, type the product name manually, or scan the ingredients label.`
            : null,
        metadata: {
          observation,
          ocrKeywords: uniqueKeywords,
          matchDecision: ranked.decision,
          queriesUsed: queries,
          integrationNotices: [ocrNotConfigured, visionNotConfigured].filter(Boolean),
        } as object,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Scan processing failed';
    logger.error({ err, scanId }, 'Scan job failed');
    await prisma.errorEvent
      .create({
        data: {
          scope: 'worker.scan',
          code: 'SCAN_JOB_ERROR',
          message: message.slice(0, 500),
          context: { scanId },
        },
      })
      .catch(() => {});
    await prisma.scan
      .update({
        where: { id: scanId },
        data: {
          status: 'FAILED',
          failureCode: 'PROCESSING_ERROR',
          failureMessage: 'Could not complete scan processing. Please retry or enter details manually.',
        },
      })
      .catch(() => {});
  }
}
