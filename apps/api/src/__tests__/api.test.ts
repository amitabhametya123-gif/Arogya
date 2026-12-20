import sharp from 'sharp';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { NotConfiguredError } from '../integrations/errors.js';
import { validateAndProcessImage } from '../integrations/image/processor.js';
import { getOcrProvider, NotConfiguredOcrProvider } from '../integrations/ocr/index.js';
import { getVisionProvider, NotConfiguredVisionProvider } from '../integrations/vision/index.js';
import {
  AdminCreateReferenceSchema,
  FoodRuleSetConfigSchema,
  ProductSubmissionRequestSchema,
} from '@arogya/shared';
import { LocalDiskObjectStorage } from '../integrations/storage/index.js';
import { hashPassword, signAccessToken, verifyAccessToken, verifyPassword } from '../lib/crypto.js';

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

  it('blocks non-admin users from /api/v1/admin/* routes', async () => {
    const userToken = signAccessToken({
      id: '00000000-0000-0000-0000-000000000001',
      role: 'USER',
      email: 'user@example.com',
    });
    const res = await request(app)
      .get('/api/v1/admin/stats')
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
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

describe('VibeSec negative security controls', () => {
  const app = createApp();

  it('rejects unsigned alg:none JWTs', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ sub: '00000000-0000-0000-0000-000000000001', role: 'ADMIN', type: 'access' })
    ).toString('base64url');
    expect(() => verifyAccessToken(`${header}.${payload}.`)).toThrow();
  });

  it('rejects javascript: URLs in reference schema', () => {
    const res = AdminCreateReferenceSchema.safeParse({
      title: 'Malicious Ref',
      organization: 'Evil',
      url: 'javascript:alert(1)',
      year: 2025,
      summary: 'Attempted XSS link',
      evidenceType: 'Opinion',
    });
    expect(res.success).toBe(false);
  });

  it('rejects traversal imageKeys in product submission schema', () => {
    const res = ProductSubmissionRequestSchema.safeParse({
      type: 'FOOD',
      name: 'Test Product',
      category: 'Snacks',
      imageKeys: ['scans/../../etc/passwd'],
    });
    expect(res.success).toBe(false);
  });

  it('rejects negative weights in scoring rule-set config schema', () => {
    const res = FoodRuleSetConfigSchema.safeParse({
      weights: { nutrition: -1, additives: 0.3, organic: 0.1 },
      minCompleteness: 0.5,
      additivePenalties: { LOW: 5, MODERATE: 18, HIGH: 45, maxLowTotalPenalty: 20, maxModerateTotalPenalty: 54 },
      overrides: { highRiskAdditiveCap: 'POOR' },
      ratingThresholds: { excellent: 75, good: 50, poor: 25 },
    });
    expect(res.success).toBe(false);
  });

  it('blocks path traversal and backslashes in LocalDiskObjectStorage', async () => {
    const storage = new LocalDiskObjectStorage('./.arogya-storage-test-sandbox');
    await expect(storage.get('../package.json')).rejects.toThrow(/Invalid storage key|traversal/i);
    await expect(storage.get('scans\\..\\..\\secret')).rejects.toThrow(/Invalid storage key|traversal/i);
    await expect(storage.get('/etc/passwd')).rejects.toThrow(/Invalid storage key|traversal/i);
  });

  it('sets Cache-Control: no-store and hardened CSP headers', async () => {
    const res = await request(app).get('/api/v1/scans');
    expect(res.status).toBe(401);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-security-policy']).toContain("object-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  });

  it('returns 400 INVALID_UPLOAD for unexpected multer form fields', async () => {
    const userToken = signAccessToken({
      id: '00000000-0000-0000-0000-000000000001',
      role: 'USER',
      email: 'user@example.com',
    });
    const res = await request(app)
      .post('/api/v1/scans/product')
      .set('Authorization', `Bearer ${userToken}`)
      .attach('wrong_field', Buffer.from('not-an-image'), 'test.png');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_UPLOAD');
  });
});
