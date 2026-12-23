import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireActiveUser, setAuthCookie, signToken } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { validateUsername } from '@/lib/username';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import { publicApiError } from '@/lib/apiError';

const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(req: Request) {
  try {
    if (!isBrowserSameOriginFetch(req)) {
      return NextResponse.json({ error: 'Invalid request.' }, { status: 403 });
    }

    let auth;
    try {
      auth = await requireActiveUser();
    } catch {
      return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401 });
    }

    const limited = rateLimit(`change-username:${auth.userId}`, 5, 60 * 60_000);
    if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

    const body = await req.json();
    const en = body?.locale === 'en';

    const check = validateUsername(body?.username);
    if (!check.ok) {
      return NextResponse.json({ error: en ? check.errorEn : check.errorVi }, { status: 400 });
    }
    const cleanUsername = check.value;

    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        id: true,
        username: true,
        role: true,
        tokenVersion: true,
        usernameChangedAt: true,
      },
    });
    if (!user) {
      return NextResponse.json({ error: 'Không tìm thấy tài khoản.' }, { status: 404 });
    }

    if (cleanUsername === user.username) {
      return NextResponse.json(
        { error: en ? 'New username must be different from current username.' : 'Tên đăng nhập mới phải khác tên hiện tại.' },
        { status: 400 }
      );
    }

    if (user.usernameChangedAt) {
      const elapsed = Date.now() - new Date(user.usernameChangedAt).getTime();
      if (elapsed < COOLDOWN_MS) {
        const remainingMs = COOLDOWN_MS - elapsed;
        const remDays = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
        const remHours = Math.ceil((remainingMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
        const nextAllowedAt = new Date(new Date(user.usernameChangedAt).getTime() + COOLDOWN_MS).toISOString();
        const timeStr = remDays > 0 ? `${remDays} ngày ${remHours} giờ` : `${Math.max(1, remHours)} giờ`;
        return NextResponse.json(
          {
            error: en
              ? `You can only change your username once every 7 days. Please wait ${remDays}d ${remHours}h.`
              : `Bạn chỉ có thể đổi tên đăng nhập 7 ngày 1 lần. Vui lòng đợi thêm ${timeStr}.`,
            nextAllowedAt,
          },
          { status: 429 }
        );
      }
    }

    const existing = await prisma.user.findFirst({
      where: {
        username: { equals: cleanUsername, mode: 'insensitive' },
        id: { not: user.id },
      },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: en ? 'This username is already taken.' : 'Tên người dùng này đã được sử dụng.' },
        { status: 400 }
      );
    }

    const now = new Date();
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        username: cleanUsername,
        usernameChangedAt: now,
      },
      select: {
        id: true,
        username: true,
        role: true,
        tokenVersion: true,
        usernameChangedAt: true,
      },
    });

    const token = await signToken({
      userId: updated.id,
      username: updated.username,
      role: updated.role,
      tokenVersion: updated.tokenVersion,
    });
    await setAuthCookie(token);

    clearLeaderboardCache();
    bustPublicCache(CACHE_TAGS.leaderboard, CACHE_TAGS.highlights);

    return NextResponse.json({
      success: true,
      username: updated.username,
      usernameChangedAt: updated.usernameChangedAt,
    });
  } catch (error) {
    return publicApiError(error, 'Lỗi khi đổi tên đăng nhập.');
  }
}
