import { Router } from 'express';
import { DietaryPreferencesSchema, UpdateProfileRequestSchema } from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import { getObjectStorage } from '../../integrations/storage/index.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody } from '../../middleware/validate.js';

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get('/me', async (req, res, next) => {
  try {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        locale: true,
        dietaryPrefs: true,
        retainImages: true,
        createdAt: true,
      },
    });
    res.json({
      ...user,
      dietaryPrefs: DietaryPreferencesSchema.parse(user.dietaryPrefs ?? {}),
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.patch('/me', validateBody(UpdateProfileRequestSchema), async (req, res, next) => {
  try {
    const current = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      select: { dietaryPrefs: true },
    });
    const mergedPrefs = req.body.dietaryPrefs
      ? DietaryPreferencesSchema.parse({
          ...DietaryPreferencesSchema.parse(current.dietaryPrefs ?? {}),
          ...req.body.dietaryPrefs,
        })
      : undefined;

    const updated = await prisma.user.update({
      where: { id: req.user!.id },
      data: {
        ...(req.body.name !== undefined ? { name: req.body.name } : {}),
        ...(req.body.locale !== undefined ? { locale: req.body.locale } : {}),
        ...(req.body.retainImages !== undefined ? { retainImages: req.body.retainImages } : {}),
        ...(mergedPrefs !== undefined ? { dietaryPrefs: mergedPrefs as object } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        locale: true,
        dietaryPrefs: true,
        retainImages: true,
        createdAt: true,
      },
    });

    res.json({
      ...updated,
      dietaryPrefs: DietaryPreferencesSchema.parse(updated.dietaryPrefs ?? {}),
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.get('/me/stats', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const [user, totalScans, productScans, ingredientScans, totalFavorites, totalSubmissions, scored] =
      await Promise.all([
        prisma.user.findUniqueOrThrow({
          where: { id: userId },
          select: { createdAt: true },
        }),
        prisma.scan.count({ where: { userId } }),
        prisma.scan.count({ where: { userId, kind: 'PRODUCT' } }),
        prisma.scan.count({ where: { userId, kind: 'INGREDIENTS' } }),
        prisma.favorite.count({ where: { userId } }),
        prisma.productSubmission.count({ where: { userId } }),
        prisma.analysisResult.findMany({
          where: { scan: { userId }, totalScore: { not: null } },
          select: { totalScore: true },
        }),
      ]);

    const averageScore =
      scored.length > 0
        ? Math.round(
            scored.reduce((sum, r) => sum + (r.totalScore ?? 0), 0) / scored.length
          )
        : null;
    const msPerDay = 86_400_000;
    const memberDays = Math.max(
      1,
      Math.floor((Date.now() - user.createdAt.getTime()) / msPerDay) + 1
    );

    res.json({
      memberSince: user.createdAt,
      memberDays,
      totalScans,
      productScans,
      ingredientScans,
      totalFavorites,
      totalSubmissions,
      averageScore,
      scoredCount: scored.length,
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.get('/me/export', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const [user, scans, favorites, submissions] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          locale: true,
          dietaryPrefs: true,
          retainImages: true,
          createdAt: true,
        },
      }),
      prisma.scan.findMany({
        where: { userId },
        include: {
          images: {
            select: {
              id: true,
              mimeType: true,
              sizeBytes: true,
              width: true,
              height: true,
              createdAt: true,
              ocrResult: {
                select: { rawText: true, editedText: true, language: true, provider: true },
              },
            },
          },
          analysisResults: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.favorite.findMany({
        where: { userId },
        include: { product: { select: { id: true, name: true, type: true, category: true } } },
      }),
      prisma.productSubmission.findMany({ where: { userId } }),
    ]);

    res.setHeader('Content-Disposition', 'attachment; filename="arogya-personal-data.json"');
    res.json({
      exportedAt: new Date().toISOString(),
      user,
      scans,
      favorites,
      submissions,
    });
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/me', async (req, res, next) => {
  try {
    const userId = req.user!.id;
    const storage = getObjectStorage();

    // Remove all stored scan images belonging to this user
    const images = await prisma.scanImage.findMany({
      where: { scan: { userId } },
      select: { storageKey: true },
    });
    for (const img of images) {
      await storage.delete(img.storageKey).catch(() => {});
    }

    await prisma.user.delete({ where: { id: userId } });
    res.clearCookie('arogya_refresh', { path: '/api/v1/auth' });
    res.json({ ok: true, deletedImages: images.length });
  } catch (err) {
    next(err);
  }
});
