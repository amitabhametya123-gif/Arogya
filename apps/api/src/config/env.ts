import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

if (process.env.NODE_ENV !== 'test') {
  const localEnv = path.resolve(process.cwd(), '.env');
  const rootEnv = path.resolve(process.cwd(), '../../.env');
  if (fs.existsSync(localEnv)) {
    dotenv.config({ path: localEnv });
  } else if (fs.existsSync(rootEnv)) {
    dotenv.config({ path: rootEnv });
  }
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_ORIGIN: z.string().default('http://localhost:5173'),
  API_PUBLIC_URL: z.string().default('http://localhost:4000'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z
    .string()
    .default('postgresql://arogya:arogya_dev_password@localhost:5432/arogya?schema=public'),

  REDIS_URL: z.string().default('redis://localhost:6379'),
  JOB_RUNNER: z.enum(['bullmq', 'inline']).default('inline'),

  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default('arogya-dev-only-access-secret-do-not-use-in-production'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default('arogya-dev-only-refresh-secret-do-not-use-in-production'),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  COOKIE_DOMAIN: z.string().optional(),
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),

  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./.arogya-storage'),
  S3_ENDPOINT: z.string().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('arogya-uploads'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),

  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().max(25).default(10),
  MAX_IMAGES_PER_SCAN: z.coerce.number().int().min(1).max(10).default(5),
  DAILY_SCAN_QUOTA: z.coerce.number().int().positive().default(30),
  IMAGE_RETENTION_DAYS: z.coerce.number().int().positive().default(30),

  OFF_BASE_URL: z.string().default('https://world.openfoodfacts.org'),
  OBF_BASE_URL: z.string().default('https://world.openbeautyfacts.org'),
  OFF_USER_AGENT: z
    .string()
    .default('AROGYA/0.1.0 (https://github.com/arogya-app; contact@arogya.example)'),
  OFF_SEARCH_RPM: z.coerce.number().int().positive().default(10),
  OFF_READ_RPM: z.coerce.number().int().positive().default(60),

  OCR_PROVIDER: z.enum(['none', 'google_vision', 'gemini', 'tesseract', 'mock']).default('none'),
  GOOGLE_CLOUD_VISION_API_KEY: z.string().optional(),
  TESSERACT_LANGS: z.string().default('eng'),

  VISION_PROVIDER: z.enum(['none', 'anthropic', 'gemini', 'mock']).default('none'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-3-5-sonnet-latest'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
    throw new Error('Invalid environment configuration');
  }
  const value = parsed.data;

  // Never allow mock providers outside NODE_ENV=test
  if (value.NODE_ENV !== 'test') {
    if (value.OCR_PROVIDER === 'mock') {
      throw new Error('OCR_PROVIDER=mock is strictly restricted to NODE_ENV=test');
    }
    if (value.VISION_PROVIDER === 'mock') {
      throw new Error('VISION_PROVIDER=mock is strictly restricted to NODE_ENV=test');
    }
  }

  // Enforce strong, non-default JWT secrets in production
  if (value.NODE_ENV === 'production') {
    const isWeak = (s: string) =>
      s.length < 32 || /change-me|dev-only|do-not-use/i.test(s);
    if (isWeak(value.JWT_ACCESS_SECRET)) {
      throw new Error(
        'JWT_ACCESS_SECRET must be a strong random string (>= 32 chars) in production'
      );
    }
    if (isWeak(value.JWT_REFRESH_SECRET)) {
      throw new Error(
        'JWT_REFRESH_SECRET must be a strong random string (>= 32 chars) in production'
      );
    }
  }

  return value;
}

export const env = loadEnv();
