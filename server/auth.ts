import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response, NextFunction } from 'express';
import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth as getFirebaseAdminAuth, type DecodedIdToken } from 'firebase-admin/auth';

export type UserRole = 'admin' | 'super' | 'teacher' | 'student' | 'parent';

export interface SessionPayload {
  role: UserRole;
  schoolId: string;
  homeSchoolId?: string;
  id?: string;
  studentId?: string;
  name: string;
  email?: string;
  authProvider?: 'password' | 'google';
  exp: number;
}

function loadOrCreateSessionSecret(): string {
  const fromEnv = (process.env.SESSION_SECRET || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  try {
    const dataDir = path.resolve(process.cwd(), 'data');
    const secretFile = path.resolve(dataDir, '.session-secret');
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    fs.mkdirSync(dataDir, { recursive: true });
    const fresh = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, fresh, { encoding: 'utf8', mode: 0o600 });
    return fresh;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 365 * 100; // 100 years (logins never expire unless logged out)

function getFirebaseProjectId(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    const projectId = String(raw?.projectId || '').trim();
    if (!projectId || projectId === 'remixed-project-id') return null;
    return projectId;
  } catch {
    return null;
  }
}

let cachedFirebaseApp: App | null = null;

function getFirebaseAdminApp(): App | null {
  if (cachedFirebaseApp) return cachedFirebaseApp;
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;
  cachedFirebaseApp = getApps().length ? getApp() : initializeApp({ projectId });
  return cachedFirebaseApp;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken | null> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    return null;
  }
  const app = getFirebaseAdminApp();
  if (!app) return null;
  try {
    const decoded = await getFirebaseAdminAuth(app).verifyIdToken(idToken);
    if (!decoded || decoded.email_verified !== true || typeof decoded.email !== 'string' || !decoded.email) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  const clean = String(password || '').trim();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | undefined | null): boolean {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex || hashHex.length !== 128) {
    return false;
  }
  try {
    const clean = String(password || '').trim();
    const derived = crypto.scryptSync(clean, salt, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function generatePassword(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += chars[crypto.randomInt(0, chars.length)];
  }
  return out;
}

export function signToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const body = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token: string): SessionPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!timingSafeEqualString(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp <= Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function signPdfDownloadToken(schoolId: string, cardId: string): string {
  const payload = Buffer.from(JSON.stringify({ schoolId, cardId }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`pdf:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyPdfDownloadToken(token: string): { schoolId: string; cardId: string } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(`pdf:${payload}`).digest('base64url');
  if (!timingSafeEqualString(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      schoolId?: string;
      cardId?: string;
    };
    if (!decoded || typeof decoded.schoolId !== 'string' || typeof decoded.cardId !== 'string') {
      return null;
    }
    return { schoolId: decoded.schoolId, cardId: decoded.cardId };
  } catch {
    return null;
  }
}

export interface AuthedRequest extends Request {
  session?: SessionPayload;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const session = verifyToken(token);
  if (!session) {
    res.status(401).json({ error: 'Your session is invalid or expired. Please sign in again.' });
    return;
  }
  req.session = session;
  next();
}

export function requireRoles(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.session || !roles.includes(req.session.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
