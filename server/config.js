import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const PORT = Number(process.env.PORT || 3001);
const detectedUrl =
  process.env.APP_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '') ||
  `http://localhost:${PORT}`;
export const APP_URL = detectedUrl.replace(/\/+$/, '');
export const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
export const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
export const GOOGLE_CLIENT_SECRET = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
export const GOOGLE_OAUTH_ENABLED = Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
export const ALLOW_DEMO_AUTH = process.env.ALLOW_DEMO_AUTH !== '0';
export const GOOGLE_REDIRECT_URI = `${APP_URL}/api/auth/google/callback`;
export const SESSION_COOKIE = 'tp_session';
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB
