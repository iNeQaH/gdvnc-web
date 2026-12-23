import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSessionUser, setAuthCookie, signToken } from '@/lib/auth';
import {
  consumeOAuthStateCookie,
  createPendingOAuthCookie,
  getOAuthCredentials,
  getSiteOrigin,
  isValidOAuthProvider,
  type OAuthProvider,
} from '@/lib/oauth';

export const dynamic = 'force-dynamic';

async function fetchOAuthIdentity(
  provider: OAuthProvider,
  code: string,
  redirectUri: string,
  clientId: string,
  clientSecret: string
): Promise<{ externalId: string; label: string; email?: string | null; verifiedEmail?: boolean } | null> {
  if (provider === 'discord') {
    const tokenRes = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenRes.ok) return null;
    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) return null;

    const userRes = await fetch('https://discord.com/api/users/@me', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!userRes.ok) return null;
    const profile = await userRes.json();
    if (!profile?.id) return null;

    const label =
      profile.discriminator && profile.discriminator !== '0'
        ? `${profile.username}#${profile.discriminator}`
        : String(profile.username || profile.global_name || profile.id);
    return { externalId: String(profile.id), label };
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenRes.ok) return null;
  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) return null;

  const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) return null;
  const profile = await userRes.json();
  if (!profile?.id) return null;
  const email = typeof profile.email === 'string' && profile.email.trim() ? profile.email.toLowerCase().trim() : null;
  return {
    externalId: String(profile.id),
    label: String(profile.email || profile.name || profile.id),
    email,
    verifiedEmail: Boolean(profile.verified_email),
  };
}

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const origin = getSiteOrigin(req);

  if (!isValidOAuthProvider(provider)) {
    return NextResponse.redirect(`${origin}/login?oauth_error=invalid_provider`);
  }

  const { searchParams } = new URL(req.url);
  const code = searchParams.get('code');
  const state = searchParams.get('state');
  const oauthErr = searchParams.get('error');

  const stateInfo = await consumeOAuthStateCookie(provider, state);
  const mode = stateInfo?.mode ?? 'login';
  const fallbackPath = mode === 'link' ? '/settings' : mode === 'register' ? '/register' : '/login';

  if (oauthErr || !code || !stateInfo) {
    return NextResponse.redirect(`${origin}${fallbackPath}?oauth_error=cancelled_or_invalid&provider=${provider}`);
  }

  const creds = getOAuthCredentials(provider);
  if (!creds) {
    return NextResponse.redirect(`${origin}${fallbackPath}?oauth_error=not_configured&provider=${provider}`);
  }

  const redirectUri = `${origin}/api/auth/oauth/${provider}/callback`;
  const identity = await fetchOAuthIdentity(provider, code, redirectUri, creds.clientId, creds.clientSecret);
  if (!identity) {
    return NextResponse.redirect(`${origin}${fallbackPath}?oauth_error=exchange_failed&provider=${provider}`);
  }

  if (mode === 'link') {
    const session = await getSessionUser();
    if (!session || session.isBanned || session.isHardBanned) {
      return NextResponse.redirect(`${origin}/login?oauth_error=auth_required`);
    }

    const existingOwner = await prisma.user.findFirst({
      where:
        provider === 'discord'
          ? { discordId: identity.externalId, id: { not: session.userId } }
          : { googleId: identity.externalId, id: { not: session.userId } },
      select: { id: true },
    });

    if (existingOwner) {
      return NextResponse.redirect(`${origin}/settings?oauth_error=already_linked&provider=${provider}`);
    }

    await prisma.user.update({
      where: { id: session.userId },
      data:
        provider === 'discord'
          ? { discordId: identity.externalId, discordOAuthUsername: identity.label }
          : { googleId: identity.externalId, googleEmail: identity.label },
    });

    return NextResponse.redirect(`${origin}/settings?oauth_linked=${provider}`);
  }

  // Login / Register mode: nếu chưa có tài khoản thì chuyển sang trang đặt username để hoàn tất đăng ký
  const user = await prisma.user.findFirst({
    where:
      provider === 'discord'
        ? { discordId: identity.externalId }
        : { googleId: identity.externalId },
    select: {
      id: true,
      username: true,
      role: true,
      tokenVersion: true,
      isBanned: true,
      bannedUntil: true,
      isHardBanned: true,
    },
  });

  if (!user) {
    if (provider === 'google' && identity.email) {
      const existingEmailOwner = await prisma.user.findFirst({
        where: { email: { equals: identity.email, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingEmailOwner) {
        return NextResponse.redirect(`${origin}${fallbackPath}?oauth_error=email_in_use&provider=google`);
      }
    }

    await createPendingOAuthCookie({
      provider,
      externalId: identity.externalId,
      label: identity.label,
      email: identity.email || null,
    });
    return NextResponse.redirect(`${origin}/register?oauth_setup=1`);
  }

  if (user.isHardBanned) {
    return NextResponse.redirect(`${origin}/login?oauth_error=hard_banned`);
  }

  if (user.isBanned) {
    if (user.bannedUntil && user.bannedUntil <= new Date()) {
      await prisma.user.update({
        where: { id: user.id },
        data: { isBanned: false, banReason: null, bannedUntil: null },
      });
    } else {
      return NextResponse.redirect(`${origin}/login?oauth_error=banned`);
    }
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });

  const token = await signToken({
    userId: user.id,
    username: user.username,
    role: user.role,
    tokenVersion: user.tokenVersion,
  });

  await setAuthCookie(token);
  return NextResponse.redirect(`${origin}/`);
}
