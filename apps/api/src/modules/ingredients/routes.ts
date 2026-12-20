import { Router } from 'express';
import { z } from 'zod';
import { NO_REFERENCE_TEXT, PaginationQuerySchema } from '@arogya/shared';
import { prisma } from '../../db/prisma.js';
import { requireAuth } from '../../middleware/auth.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { validateParams, validateQuery } from '../../middleware/validate.js';

export const ingredientsRouter = Router();
ingredientsRouter.use(requireAuth);

ingredientsRouter.get(
  '/search',
  validateQuery(
    PaginationQuerySchema.extend({
      q: z.string().trim().max(120).optional().default(''),
      kind: z.enum(['FOOD_INGREDIENT', 'ADDITIVE', 'COSMETIC']).optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const { q, kind, page, pageSize } = req.query as unknown as {
        q: string;
        kind?: 'FOOD_INGREDIENT' | 'ADDITIVE' | 'COSMETIC';
        page: number;
        pageSize: number;
      };

      const where = {
        ...(kind ? { kind } : {}),
        ...(q
          ? {
              OR: [
                { canonicalName: { contains: q, mode: 'insensitive' as const } },
                { inciName: { contains: q, mode: 'insensitive' as const } },
                { eNumber: { contains: q, mode: 'insensitive' as const } },
                { insNumber: { contains: q, mode: 'insensitive' as const } },
                { aliases: { has: q.toLowerCase() } },
              ],
            }
          : {}),
      };

      const [items, total] = await Promise.all([
        prisma.ingredient.findMany({
          where,
          skip: (page - 1) * pageSize,
          take: pageSize,
          orderBy: { canonicalName: 'asc' },
          include: {
            additive: true,
            cosmeticInfo: true,
            references: { include: { reference: true } },
          },
        }),
        prisma.ingredient.count({ where }),
      ]);

      res.json({ items, total, page, pageSize });
    } catch (err) {
      next(err);
    }
  }
);

ingredientsRouter.get(
  '/:id',
  validateParams(z.object({ id: z.string().uuid() })),
  async (req, res, next) => {
    try {
      const ing = await prisma.ingredient.findUnique({
        where: { id: String(req.params.id) },
        include: {
          additive: true,
          cosmeticInfo: true,
          references: { include: { reference: true } },
        },
      });
      if (!ing) {
        throw new HttpError(404, 'INGREDIENT_NOT_FOUND', 'Ingredient not found.');
      }
      res.json({
        ...ing,
        referenceNotice: ing.references.length === 0 ? NO_REFERENCE_TEXT : null,
      });
    } catch (err) {
      next(err);
    }
  }
);
