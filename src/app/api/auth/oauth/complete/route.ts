import { NextResponse } from 'next/server';
import { Role } from '@prisma/client';
import prisma from '@/lib/prisma';
import { publicApiError } from '@/lib/apiError';
import { setAuthCookie, signToken } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { clearPendingOAuthCookie, readPendingOAuthCookie } from '@/lib/oauth';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { getClientIp } from '@/lib/requestIp';
import { validateUsername } from '@/lib/username';

export async function POST(req: Request) {
  try {
    if (!isBrowserSameOriginFetch(req)) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 403 });
    }

    const limited = rateLimit(`oauth-register:${getClientIp(req)}`, 10, 60 * 60_000);
    if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

    const pending = await readPendingOAuthCookie();
    if (!pending) {
      return NextResponse.json(
        { error: 'Phiên đăng ký OAuth đã hết hạn hoặc không hợp lệ. Vui lòng thử lại.' },
        { status: 400 }
      );
    }

    const body = await req.json();
    const en = body?.locale === 'en';

    const check = validateUsername(body?.username);
    if (!check.ok) {
      return NextResponse.json({ error: en ? check.errorEn : check.errorVi }, { status: 400 });
    }
    const cleanUsername = check.value;

    const existingUsername = await prisma.user.findFirst({
      where: { username: { equals: cleanUsername, mode: 'insensitive' } },
      select: { id: true },
    });
    if (existingUsername) {
      return NextResponse.json(
        { error: en ? 'This username is already taken.' : 'Tên người dùng đã được sử dụng.' },
        { status: 400 }
      );
    }

    const existingProvider = await prisma.user.findFirst({
      where:
        pending.provider === 'discord'
          ? { discordId: pending.externalId }
          : { googleId: pending.externalId },
      select: { id: true },
    });
    if (existingProvider) {
      await clearPendingOAuthCookie();
      return NextResponse.json(
        { error: en ? 'This account is already registered.' : 'Tài khoản này đã được đăng ký trước đó.' },
        { status: 400 }
      );
    }

    let emailToSave: string | null = null;
    if (pending.provider === 'google' && pending.email) {
      const cleanEmail = pending.email.toLowerCase().trim();
      const existingEmail = await prisma.user.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existingEmail) {
        return NextResponse.json(
          {
            error: en
              ? 'This email is already used by another account. Please sign in and link Google in Settings.'
              : 'Email Google này đã thuộc về một tài khoản khác. Vui lòng đăng nhập và liên kết trong Cài đặt.',
          },
          { status: 400 }
        );
      }
      emailToSave = cleanEmail;
    }

    const newUser = await prisma.user.create({
      data: {
        username: cleanUsername,
        email: emailToSave,
        passwordHash: null,
        role: Role.USER,
        country: 'Việt Nam',
        gdVerified: false,
        lastLoginAt: new Date(),
        ...(pending.provider === 'discord'
          ? { discordId: pending.externalId, discordOAuthUsername: pending.label }
          : { googleId: pending.externalId, googleEmail: pending.label }),
      },
    });

    await clearPendingOAuthCookie();

    const token = await signToken({
      userId: newUser.id,
      username: newUser.username,
      role: newUser.role,
      tokenVersion: newUser.tokenVersion,
    });
    await setAuthCookie(token);

    return NextResponse.json({
      success: true,
      user: {
        id: newUser.id,
        username: newUser.username,
        role: newUser.role,
        avatarUrl: newUser.avatarUrl,
        discordTag: newUser.discordTag,
        gdUsername: newUser.gdUsername,
        gdVerified: newUser.gdVerified,
        classicPt: newUser.classicPt,
        platformerPt: newUser.platformerPt,
        creatorPoints: newUser.creatorPoints,
        spPoints: newUser.spPoints,
        supporterUntil: newUser.supporterUntil,
      },
    });
  } catch (error) {
    return publicApiError(error, 'Lỗi khi hoàn tất đăng ký tài khoản.');
  }
}
