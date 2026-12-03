import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve project root both under `tsx server/index.ts` and compiled `dist/server/server/index.js`
export const PROJECT_ROOT = __dirname.endsWith(path.join('dist', 'server', 'server'))
  ? path.resolve(__dirname, '..', '..', '..')
  : path.resolve(__dirname, '..');

export interface AppConfig {
  port: number;
  adminPassword: string;
  bankerPassword: string;
  dbPath: string;
  nodeEnv: string;
  clientDistDir: string;
  publicImagesDir: string;
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const defaultDataDir = path.join(PROJECT_ROOT, 'data');
  const dataRoot = process.env.RENDER_DISK_PATH || process.env.DATA_DIR || defaultDataDir;
  const dbPath = overrides.dbPath || process.env.DB_PATH || path.join(dataRoot, 'trading-sim.db');

  return {
    port: overrides.port ?? Number(process.env.PORT || 3000),
    adminPassword: overrides.adminPassword ?? process.env.ADMIN_PASSWORD ?? 'Alpha1234*',
    bankerPassword: overrides.bankerPassword ?? process.env.BANKER_PASSWORD ?? 'Banker1234*',
    dbPath,
    nodeEnv: overrides.nodeEnv ?? process.env.NODE_ENV ?? 'development',
    clientDistDir: overrides.clientDistDir ?? path.join(PROJECT_ROOT, 'dist', 'client'),
    publicImagesDir: overrides.publicImagesDir ?? path.join(PROJECT_ROOT, 'client', 'public', 'images'),
  };
}
