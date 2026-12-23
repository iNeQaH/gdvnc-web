import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { jwtSecretBytes } from '@/lib/secrets';

export type OAuthProvider = 'discord' | 'google';
export type OAuthMode = 'login' | 'register' | 'link';

const STATE_COOKIE = 'gdvnc_oauth_state';
const PENDING_COOKIE = 'gdvnc_oauth_pending';

export interface PendingOAuthPayload {
  provider: OAuthProvider;
  externalId: string;
  label: string;
  email?: string | null;
}

export function isValidOAuthProvider(p: string): p is OAuthProvider {
  return p === 'discord' || p === 'google';
}

export function getSiteOrigin(req: Request): string {
  const url = new URL(req.url);
  const fwdHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = fwdHost || req.headers.get('host') || url.host;
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('0.0.0.0');
  if (isLocal) {
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || url.protocol.replace(':', '') || 'http';
    return `${proto}://${host}`;
  }
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, '');
  if (configured) return configured;
  return `https://${host}`;
}

export function getOAuthCredentials(provider: OAuthProvider): { clientId: string; clientSecret: string } | null {
  if (provider === 'discord') {
    const clientId = process.env.DISCORD_CLIENT_ID?.trim();
    const clientSecret = process.env.DISCORD_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) return null;
    return { clientId, clientSecret };
  }
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function signStatePayload(payload: string): string {
  return crypto.createHmac('sha256', jwtSecretBytes()).update(payload).digest('base64url');
}

export async function createOAuthStateCookie(provider: OAuthProvider, mode: OAuthMode): Promise<string> {
  const nonce = crypto.randomBytes(16).toString('hex');
  const exp = Date.now() + 10 * 60 * 1000;
  const raw = Buffer.from(JSON.stringify({ provider, mode, nonce, exp })).toString('base64url');
  const sig = signStatePayload(raw);
  const value = `${raw}.${sig}`;

  const store = await cookies();
  store.set(STATE_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });

  return nonce;
}

export async function consumeOAuthStateCookie(
  provider: OAuthProvider,
  returnedNonce: string | null
): Promise<{ mode: OAuthMode } | null> {
  const store = await cookies();
  const rawCookie = store.get(STATE_COOKIE)?.value;
  store.delete(STATE_COOKIE);
  if (!rawCookie || !returnedNonce) return null;

  const [raw, sig] = rawCookie.split('.');
  if (!raw || !sig) return null;
  const expected = signStatePayload(raw);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (
      parsed.provider !== provider ||
      parsed.nonce !== returnedNonce ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    const mode: OAuthMode = parsed.mode === 'link' ? 'link' : parsed.mode === 'register' ? 'register' : 'login';
    return { mode };
  } catch {
    return null;
  }
}

export async function createPendingOAuthCookie(payload: PendingOAuthPayload): Promise<void> {
  const exp = Date.now() + 15 * 60 * 1000;
  const raw = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = signStatePayload(raw);
  const value = `${raw}.${sig}`;

  const store = await cookies();
  store.set(PENDING_COOKIE, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 900,
  });
}

export async function readPendingOAuthCookie(): Promise<PendingOAuthPayload | null> {
  const store = await cookies();
  const rawCookie = store.get(PENDING_COOKIE)?.value;
  if (!rawCookie) return null;

  const [raw, sig] = rawCookie.split('.');
  if (!raw || !sig) return null;
  const expected = signStatePayload(raw);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (
      !isValidOAuthProvider(parsed.provider) ||
      typeof parsed.externalId !== 'string' ||
      !parsed.externalId ||
      typeof parsed.label !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return {
      provider: parsed.provider,
      externalId: parsed.externalId,
      label: parsed.label,
      email: typeof parsed.email === 'string' && parsed.email ? parsed.email : null,
    };
  } catch {
    return null;
  }
}

export async function clearPendingOAuthCookie(): Promise<void> {
  const store = await cookies();
  store.delete(PENDING_COOKIE);
}
