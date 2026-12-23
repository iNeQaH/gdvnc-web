import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSessionUser, requireActiveUser } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import {
  createOAuthStateCookie,
  getOAuthCredentials,
  getSiteOrigin,
  isValidOAuthProvider,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = getSiteOrigin(req);

  if (!isValidOAuthProvider(provider)) {
    return NextResponse.redirect(`${origin}/login?oauth_error=invalid_provider`);
  }

  const { searchParams } = new URL(req.url);
  const rawMode = searchParams.get('mode');
  const mode = rawMode === 'link' ? 'link' : rawMode === 'register' ? 'register' : 'login';
  const fallbackTarget = mode === 'link' ? '/settings' : mode === 'register' ? '/register' : '/login';

  if (mode === 'link') {
    const session = await getSessionUser();
    if (!session || session.isBanned || session.isHardBanned) {
      return NextResponse.redirect(`${origin}/login?oauth_error=auth_required`);
    }
  }

  const creds = getOAuthCredentials(provider);
  if (!creds) {
    return NextResponse.redirect(`${origin}${fallbackTarget}?oauth_error=not_configured&provider=${provider}`);
  }

  const nonce = await createOAuthStateCookie(provider, mode);
  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;

  if (provider === 'discord') {
    const authUrl = new URL('https://discord.com/api/oauth2/authorize');
    authUrl.searchParams.set('client_id', creds.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'identify');
    authUrl.searchParams.set('state', nonce);
    authUrl.searchParams.set('prompt', 'consent');
    return NextResponse.redirect(authUrl.toString());
  }

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', creds.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', nonce);
  authUrl.searchParams.set('prompt', 'select_account');
  return NextResponse.redirect(authUrl.toString());
}

export async function DELETE(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let auth;
  try {
    auth = await requireActiveUser();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { provider } = await params;
  if (!isValidOAuthProvider(provider)) {
    return NextResponse.json({ error: 'Provider không hợp lệ.' }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { passwordHash: true, discordId: true, googleId: true },
  });
  if (!user) {
    return NextResponse.json({ error: 'Không tìm thấy tài khoản.' }, { status: 404 });
  }

  const remainingAuthMethods =
    (user.passwordHash ? 1 : 0) +
    (provider !== 'discord' && user.discordId ? 1 : 0) +
    (provider !== 'google' && user.googleId ? 1 : 0);

  if (remainingAuthMethods === 0) {
    return NextResponse.json(
      { error: 'Bạn không thể hủy liên kết phương thức đăng nhập duy nhất. Hãy đặt mật khẩu hoặc liên kết tài khoản khác trước.' },
      { status: 400 }
    );
  }

  if (provider === 'discord') {
    await prisma.user.update({
      where: { id: auth.userId },
      data: { discordId: null, discordOAuthUsername: null },
    });
  } else {
    await prisma.user.update({
      where: { id: auth.userId },
      data: { googleId: null, googleEmail: null },
    });
  }

  return NextResponse.json({ success: true });
}
