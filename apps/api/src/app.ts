import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { errorHandler, HttpError, notFoundHandler } from './middleware/errorHandler.js';
import { globalRateLimiter } from './middleware/rateLimit.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { adminRouter } from './modules/admin/routes.js';
import { authRouter } from './modules/auth/routes.js';
import { favoritesRouter } from './modules/favorites/routes.js';
import { ingredientsRouter } from './modules/ingredients/routes.js';
import { productsRouter } from './modules/products/routes.js';
import { scansRouter } from './modules/scans/routes.js';
import { systemRouter } from './modules/system/routes.js';
import { usersRouter } from './modules/users/routes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https://images.openfoodfacts.org', 'https://images.openbeautyfacts.org'],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31536000, includeSubDomains: true } : false,
    })
  );

  const allowlist = new Set(
    env.CORS_ORIGINS.split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowlist.has(origin) || env.NODE_ENV === 'test') {
          cb(null, true);
        } else {
          cb(new HttpError(403, 'CORS_ORIGIN_DENIED', 'Origin not allowed by CORS'));
        }
      },
      credentials: true,
    })
  );

  if (env.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.requestId ?? '',
      })
    );
  }

  app.use(globalRateLimiter);
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: false, limit: '2mb' }));

  const noStore: express.RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  const v1 = express.Router();
  v1.use('/', systemRouter);
  v1.use('/auth', noStore, authRouter);
  v1.use('/users', noStore, usersRouter);
  v1.use('/scans', noStore, scansRouter);
  v1.use('/products', productsRouter);
  v1.use('/ingredients', ingredientsRouter);
  v1.use('/favorites', noStore, favoritesRouter);
  v1.use('/admin', noStore, adminRouter);

  app.use('/api/v1', v1);
  // Convenient root-level health probe for container orchestrators
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'arogya-api' });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
