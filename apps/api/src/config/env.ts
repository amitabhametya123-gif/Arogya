import 'dotenv/config';
import { z } from 'zod';

export const DEV_DEFAULT_JWT_ACCESS_SECRET =
  'arogya-dev-only-access-secret-do-not-use-in-production';
export const DEV_DEFAULT_JWT_REFRESH_SECRET =
  'arogya-dev-only-refresh-secret-do-not-use-in-production';
export const DEV_DEFAULT_ADMIN_SESSION_SECRET =
  'arogya-dev-only-admin-session-secret-do-not-use-in-production';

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

  JWT_ACCESS_SECRET: z.string().min(16).default(DEV_DEFAULT_JWT_ACCESS_SECRET),
  JWT_REFRESH_SECRET: z.string().min(16).default(DEV_DEFAULT_JWT_REFRESH_SECRET),
  ADMIN_SESSION_SECRET: z.string().min(16).default(DEV_DEFAULT_ADMIN_SESSION_SECRET),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COOKIE_SECURE: z.string().optional(),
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

  VISION_PROVIDER: z.enum(['none', 'gemini', 'anthropic', 'mock']).default('none'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().default('claude-3-5-sonnet-latest'),

  // Single separate admin account (credentials ONLY via environment variables)
  ADMIN_EMAIL: z.string().optional(),
  ADMIN_PASSWORD_HASH: z.string().optional(),
});

export type AppEnv = Omit<z.infer<typeof EnvSchema>, 'COOKIE_SECURE'> & {
  COOKIE_SECURE: boolean;
};

function isInsecureProductionSecret(value: string, devDefault: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length < 32 ||
    trimmed === devDefault ||
    trimmed.toLowerCase().startsWith('change-me-')
  );
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
    throw new Error('Invalid environment configuration');
  }
  const raw = parsed.data;

  // In production, COOKIE_SECURE defaults to true unless explicitly set to "false"
  const rawCookieSecure = raw.COOKIE_SECURE?.trim().toLowerCase();
  const cookieSecure =
    rawCookieSecure === 'true'
      ? true
      : rawCookieSecure === 'false'
      ? false
      : raw.NODE_ENV === 'production';

  // Refuse to start in production with built-in dev defaults or placeholder JWT secrets
  if (raw.NODE_ENV === 'production') {
    const insecure: string[] = [];
    if (isInsecureProductionSecret(raw.JWT_ACCESS_SECRET, DEV_DEFAULT_JWT_ACCESS_SECRET)) {
      insecure.push('JWT_ACCESS_SECRET');
    }
    if (isInsecureProductionSecret(raw.JWT_REFRESH_SECRET, DEV_DEFAULT_JWT_REFRESH_SECRET)) {
      insecure.push('JWT_REFRESH_SECRET');
    }
    if (isInsecureProductionSecret(raw.ADMIN_SESSION_SECRET, DEV_DEFAULT_ADMIN_SESSION_SECRET)) {
      insecure.push('ADMIN_SESSION_SECRET');
    }
    if (insecure.length > 0) {
      throw new Error(
        `Refusing to start in production with default, placeholder, or short (<32 chars) secrets: ${insecure.join(
          ', '
        )}. Generate strong random values (e.g. node -e "console.log(require('crypto').randomBytes(48).toString('hex'))").`
      );
    }
    if (raw.ADMIN_SESSION_SECRET === raw.JWT_ACCESS_SECRET) {
      throw new Error(
        'Refusing to start in production: ADMIN_SESSION_SECRET must be different from JWT_ACCESS_SECRET.'
      );
    }
  }

  // Never allow mock providers outside NODE_ENV=test
  if (raw.NODE_ENV !== 'test') {
    if (raw.OCR_PROVIDER === 'mock') {
      throw new Error('OCR_PROVIDER=mock is strictly restricted to NODE_ENV=test');
    }
    if (raw.VISION_PROVIDER === 'mock') {
      throw new Error('VISION_PROVIDER=mock is strictly restricted to NODE_ENV=test');
    }
  }

  return {
    ...raw,
    COOKIE_SECURE: cookieSecure,
  };
}

export const env = loadEnv();
