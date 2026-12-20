import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { env } from '../../config/env.js';

export interface ObjectStorage {
  readonly providerName: string;
  put(buffer: Buffer, contentType: string, extension: string): Promise<string>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

function sanitizeKey(key: string): string {
  if (!key || key.includes('\0') || key.includes('\\') || path.isAbsolute(key)) {
    throw new Error('Invalid storage key');
  }
  const normalized = path.posix.normalize(key);
  if (!normalized || normalized.startsWith('..') || normalized.includes('/../') || normalized.startsWith('/')) {
    throw new Error('Invalid storage key');
  }
  return normalized;
}

export class LocalDiskObjectStorage implements ObjectStorage {
  public readonly providerName = 'local_disk';
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
  }

  async put(buffer: Buffer, _contentType: string, extension: string): Promise<string> {
    await fs.mkdir(this.rootDir, { recursive: true });
    const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
    const key = `scans/${crypto.randomUUID()}.${safeExt}`;
    const fullPath = path.resolve(this.rootDir, key);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, buffer);
    return key;
  }

  private async assertInsideRoot(safeKey: string): Promise<string> {
    const base = await fs.realpath(this.rootDir).catch(() => this.rootDir);
    const candidate = path.resolve(base, safeKey);
    const rel = path.relative(base, candidate);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error('Storage path traversal blocked');
    }
    // Resolve symlinks if the file already exists
    try {
      const targetReal = await fs.realpath(candidate);
      const realRel = path.relative(base, targetReal);
      if (!realRel || realRel.startsWith('..') || path.isAbsolute(realRel)) {
        throw new Error('Storage symlink traversal blocked');
      }
      return targetReal;
    } catch (err) {
      if (err instanceof Error && err.message.includes('traversal')) throw err;
      return candidate;
    }
  }

  async get(key: string): Promise<Buffer> {
    const safe = sanitizeKey(key);
    const fullPath = await this.assertInsideRoot(safe);
    return fs.readFile(fullPath);
  }

  async delete(key: string): Promise<void> {
    const safe = sanitizeKey(key);
    const fullPath = await this.assertInsideRoot(safe);
    await fs.unlink(fullPath).catch(() => {});
  }
}

export class S3ObjectStorage implements ObjectStorage {
  public readonly providerName = 's3';
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor() {
    this.bucket = env.S3_BUCKET;
    this.client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }

  async put(buffer: Buffer, contentType: string, extension: string): Promise<string> {
    const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'bin';
    const key = `scans/${crypto.randomUUID()}.${safeExt}`;
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType,
      })
    );
    return key;
  }

  async get(key: string): Promise<Buffer> {
    const safe = sanitizeKey(key);
    const res = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: safe,
      })
    );
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error('Object body empty');
    return Buffer.from(bytes);
  }

  async delete(key: string): Promise<void> {
    const safe = sanitizeKey(key);
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: safe,
      })
    );
  }
}

let storageInstance: ObjectStorage | null = null;

export function getObjectStorage(): ObjectStorage {
  if (storageInstance) return storageInstance;
  if (env.STORAGE_PROVIDER === 's3') {
    storageInstance = new S3ObjectStorage();
  } else {
    storageInstance = new LocalDiskObjectStorage(env.LOCAL_STORAGE_DIR);
  }
  return storageInstance;
}
