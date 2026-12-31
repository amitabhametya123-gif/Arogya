import bcrypt from 'bcryptjs';
import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env, loadEnv } from '../config/env.js';
import { NotConfiguredError } from '../integrations/errors.js';
import { validateAndProcessImage } from '../integrations/image/processor.js';
import { getOcrProvider, NotConfiguredOcrProvider } from '../integrations/ocr/index.js';
import {
  GeminiVisionProvider,
  getVisionProvider,
  NotConfiguredVisionProvider,
} from '../integrations/vision/index.js';
import { hashPassword, signAccessToken, verifyAccessToken, verifyPassword } from '../lib/crypto.js';
import { signAdminSessionToken, verifyAdminSessionToken } from '../middleware/adminAuth.js';
import jwt from 'jsonwebtoken';

describe('API system & security envelope', () => {
  const app = createApp();

  it('serves /api/v1/health with X-Request-Id', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeTruthy();
  });

  it('reports integration configuration honestly without fake providers', async () => {
    const res = await request(app).get('/api/v1/integrations/status');
    expect(res.status).toBe(200);
    expect(res.body.database).toBeDefined();
    expect(res.body.ocr.configured).toBe(false);
    expect(res.body.vision.configured).toBe(false);
    expect(res.body.externalDatabases.openFoodFacts.license).toContain('ODbL');
  });

  it('returns 503 DATABASE_UNAVAILABLE instead of opaque 500 when DB is unconfigured', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.com', password: 'Password123' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('returns consistent error envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: expect.stringContaining('not found'),
      },
    });
  });

  it('blocks unauthenticated access to protected endpoints', async () => {
    const res = await request(app).get('/api/v1/scans');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('blocks normal users and Bearer tokens from /api/v1/admin/* routes', async () => {
    const prevEmail = env.ADMIN_EMAIL;
    const prevHash = env.ADMIN_PASSWORD_HASH;
    env.ADMIN_EMAIL = 'admin-test@example.com';
    env.ADMIN_PASSWORD_HASH = await bcrypt.hash('StrongAdminPass99', 10);
    try {
      const userToken = signAccessToken({
        id: '00000000-0000-0000-0000-000000000001',
        role: 'USER',
        email: 'user@example.com',
      });
      const res = await request(app)
        .get('/api/v1/admin/stats')
        .set('Authorization', `Bearer ${userToken}`);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('ADMIN_UNAUTHORIZED');

      // Even a user JWT claiming ADMIN role cannot access the separate admin panel API
      const forgedRoleToken = signAccessToken({
        id: '00000000-0000-0000-0000-000000000001',
        role: 'ADMIN',
        email: 'admin-test@example.com',
      });
      const res2 = await request(app)
        .get('/api/v1/admin/auth/me')
        .set('Authorization', `Bearer ${forgedRoleToken}`);
      expect(res2.status).toBe(401);
    } finally {
      env.ADMIN_EMAIL = prevEmail;
      env.ADMIN_PASSWORD_HASH = prevHash;
    }
  });

  it('authenticates the single env admin via bcrypt + httpOnly cookie and logs out', async () => {
    const prevEmail = env.ADMIN_EMAIL;
    const prevHash = env.ADMIN_PASSWORD_HASH;
    env.ADMIN_EMAIL = 'admin-test@example.com';
    env.ADMIN_PASSWORD_HASH = await bcrypt.hash('StrongAdminPass99', 10);
    try {
      const bad = await request(app)
        .post('/api/v1/admin/auth/login')
        .send({ email: 'admin-test@example.com', password: 'WrongPassword' });
      expect(bad.status).toBe(401);

      const agent = request.agent(app);
      const ok = await agent
        .post('/api/v1/admin/auth/login')
        .send({ email: 'admin-test@example.com', password: 'StrongAdminPass99' });
      expect(ok.status).toBe(200);
      expect(ok.body.admin.email).toBe('admin-test@example.com');
      const setCookie = ok.headers['set-cookie'];
      expect(Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie)).toContain('HttpOnly');
      expect(Array.isArray(setCookie) ? setCookie.join(';') : String(setCookie)).toContain('arogya_admin_session=');

      const me = await agent.get('/api/v1/admin/auth/me');
      expect(me.status).toBe(200);
      expect(me.body.admin.email).toBe('admin-test@example.com');

      const out = await agent.post('/api/v1/admin/auth/logout');
      expect(out.status).toBe(200);

      const afterLogout = await agent.get('/api/v1/admin/auth/me');
      expect(afterLogout.status).toBe(401);
    } finally {
      env.ADMIN_EMAIL = prevEmail;
      env.ADMIN_PASSWORD_HASH = prevHash;
    }
  });

  it('validates request payloads with Zod', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: '123',
      name: '',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('exposes OpenAPI 3 document in non-production', async () => {
    const res = await request(app).get('/api/v1/docs');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.paths['/scans/ingredients']).toBeDefined();
  });
});

describe('Adapter placeholders & crypto', () => {
  it('throws NotConfiguredError for unconfigured OCR and Vision providers', async () => {
    expect(getOcrProvider()).toBeInstanceOf(NotConfiguredOcrProvider);
    expect(getVisionProvider()).toBeInstanceOf(NotConfiguredVisionProvider);
    await expect(getOcrProvider().read(Buffer.from([1, 2, 3]))).rejects.toBeInstanceOf(
      NotConfiguredError
    );
    await expect(getVisionProvider().describePackaging([])).rejects.toBeInstanceOf(
      NotConfiguredError
    );
  });

  it('hashes and verifies passwords with argon2id', async () => {
    const hash = await hashPassword('SafePass123');
    expect(hash).toContain('$argon2id$');
    expect(await verifyPassword(hash, 'SafePass123')).toBe(true);
    expect(await verifyPassword(hash, 'WrongPass123')).toBe(false);
  });

  it('refuses production startup with default/placeholder/identical secrets and defaults COOKIE_SECURE=true', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/Refusing to start in production/);

    const s1 = 'a'.repeat(48);
    const s2 = 'b'.repeat(48);
    const s3 = 'c'.repeat(48);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'change-me-access-secret-minimum-32-chars-dev-only',
        JWT_REFRESH_SECRET: s2,
        ADMIN_SESSION_SECRET: s3,
      })
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: s1,
        JWT_REFRESH_SECRET: s2,
        ADMIN_SESSION_SECRET: s1,
      })
    ).toThrow(/must be different/);

    const prod = loadEnv({
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: s1,
      JWT_REFRESH_SECRET: s2,
      ADMIN_SESSION_SECRET: s3,
    });
    expect(prod.COOKIE_SECURE).toBe(true);
  });

  it('signs admin tokens with ADMIN_SESSION_SECRET (not JWT_ACCESS_SECRET)', () => {
    const token = signAdminSessionToken('admin-test@example.com');
    expect(verifyAdminSessionToken(token).email).toBe('admin-test@example.com');

    // A token forged with JWT_ACCESS_SECRET must fail verification
    const forged = jwt.sign(
      { sub: 'env-admin', role: 'ADMIN', email: 'admin-test@example.com', type: 'admin_session' },
      env.JWT_ACCESS_SECRET
    );
    expect(() => verifyAdminSessionToken(forged)).toThrow();
  });

  it('selects GeminiVisionProvider when VISION_PROVIDER=gemini and GEMINI_API_KEY is set', () => {
    const prevProvider = env.VISION_PROVIDER;
    const prevKey = env.GEMINI_API_KEY;
    try {
      env.VISION_PROVIDER = 'gemini';
      env.GEMINI_API_KEY = 'test-key-placeholder';
      expect(getVisionProvider()).toBeInstanceOf(GeminiVisionProvider);
    } finally {
      env.VISION_PROVIDER = prevProvider;
      env.GEMINI_API_KEY = prevKey;
    }
  });

  it('signs and verifies short-lived access JWTs', () => {
    const token = signAccessToken({
      id: '00000000-0000-0000-0000-000000000002',
      role: 'USER',
      email: 'a@example.com',
    });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe('00000000-0000-0000-0000-000000000002');
    expect(decoded.role).toBe('USER');
  });
});

describe('Upload validation & sharp sanitization', () => {
  it('rejects non-image polyglot/spoofed files by magic bytes', async () => {
    const fakeJpg = Buffer.from('<script>alert("xss")</script>');
    await expect(validateAndProcessImage(fakeJpg, 1024 * 1024)).rejects.toMatchObject({
      code: 'UNSUPPORTED_IMAGE_TYPE',
    });
  });

  it('re-encodes valid PNGs, strips metadata, and computes quality metrics', async () => {
    const png = await sharp({
      create: { width: 400, height: 400, channels: 3, background: { r: 220, g: 220, b: 220 } },
    })
      .png()
      .toBuffer();

    const processed = await validateAndProcessImage(png, 5 * 1024 * 1024);
    expect(processed.mimeType).toBe('image/png');
    expect(processed.width).toBe(400);
    expect(processed.height).toBe(400);
    expect(processed.sha256).toHaveLength(64);
    expect(typeof processed.qualityMetrics.laplacianVariance).toBe('number');
    expect(processed.qualityMetrics.isLowResolution).toBe(false);
  });
});
