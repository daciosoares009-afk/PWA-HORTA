import { existsSync, mkdirSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { z } from 'zod';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
if (existsSync(path.join(root, '.env'))) loadEnvFile(path.join(root, '.env'));
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1024).max(65535).default(3001),
  FRONTEND_ORIGIN: z.url().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1),
  DATABASE_MODE: z.enum(['local', 'external']).default('external'),
  BOOTSTRAP_ADMIN_EMAIL: z.email().optional(),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(16).optional(),
  SIMULATOR_DEVICE_KEY: z.string().min(32).optional(),
  SIMULATOR_DEVICE_ID: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,64}$/)
    .default('esp32-simulator'),
});
export function getConfig() {
  const config = schema.parse(process.env);
  if (
    config.NODE_ENV === 'production' &&
    (config.DATABASE_MODE === 'local' || !config.FRONTEND_ORIGIN.startsWith('https://'))
  ) {
    throw new Error('Produção exige MongoDB externo e origem HTTPS.');
  }
  return config;
}
export async function openDatabase() {
  const config = getConfig();
  let stop: (() => Promise<unknown>) | undefined;
  if (config.DATABASE_MODE === 'local') {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const dbPath = path.join(root, '.local', 'mongodb');
    mkdirSync(dbPath, { recursive: true });
    const local = await MongoMemoryServer.create({
      binary: { version: '8.2.6' },
      instance: { port: 27027, dbPath, dbName: 'agrosense', storageEngine: 'wiredTiger' },
    });
    stop = () => local.stop({ doCleanup: false, force: false });
  }
  const { default: mongoose } = await import('mongoose');
  mongoose.set('strictQuery', true);
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  return async () => {
    await mongoose.disconnect();
    await stop?.();
  };
}
