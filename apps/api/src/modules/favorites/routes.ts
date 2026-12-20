import { Router } from 'express';
import { z } from 'zod';
import { FavoriteRequestSchema } from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';

export const favoritesRouter = Router();
favoritesRouter.use(requireAuth);

favoritesRouter.get('/', async (req, res, next) => {
  try {
    const items = await prisma.favorite.findMany({
      where: { userId: req.user!.id },
      orderBy: { createdAt: 'desc' },
      include: {
        product: {
          include: {
            brand: true,
            images: { take: 1 },
            analysisResults: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
      },
    });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

favoritesRouter.post('/', validateBody(FavoriteRequestSchema), async (req, res, next) => {
  try {
    const fav = await prisma.favorite.upsert({
      where: {
        userId_productId: {
          userId: req.user!.id,
          productId: req.body.productId,
        },
      },
      update: {},
      create: {
        userId: req.user!.id,
        productId: req.body.productId,
      },
    });
    res.status(201).json(fav);
  } catch (err) {
    next(err);
  }
});

favoritesRouter.delete(
  '/:productId',
  validateParams(z.object({ productId: z.string().uuid() })),
  async (req, res, next) => {
    try {
      await prisma.favorite.deleteMany({
        where: { userId: req.user!.id, productId: String(req.params.productId) },
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);
