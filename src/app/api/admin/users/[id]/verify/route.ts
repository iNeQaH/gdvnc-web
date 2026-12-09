import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { requireAdmin, requireFullAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { claimLegacyRecords } from '@/lib/claimLegacyRecords';
import { syncUserGdBrowserStats } from '@/lib/gdBrowserSync';
import { getVnWeekString } from '@/lib/activityPoints';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import { isSuperAdminUser } from '@/lib/roles';
import { recalculateCreatorPoints } from '@/lib/recalculateCreatorPoints';
import { logAudit } from '@/lib/audit';
import { getClientIp } from '@/lib/requestIp';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let auth: any;
  try {
    auth = await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) {
      return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
    }

    const gdName = target.gdUsername?.trim();
    if (!gdName) {
      return NextResponse.json(
        { error: 'Người dùng chưa nhập tên tài khoản Geometry Dash nên không thể xác minh.' },
        { status: 400 }
      );
    }

    const conflict = await prisma.user.findFirst({
      where: {
        id: { not: id },
        gdVerified: true,
        gdUsername: { equals: gdName, mode: 'insensitive' },
      },
      select: { username: true },
    });
    if (conflict) {
      return NextResponse.json({
        error: `Tên GD "${gdName}" đã được xác minh cho tài khoản ${conflict.username}.`,
      }, { status: 409 });
    }

    // 1. Đồng bộ ngay chỉ số GD
    let syncedStars = target.gdStars || 0;
    let syncedMoons = target.gdMoons || 0;
    let syncedDemons = target.gdDemons || 0;

    try {
      const synced = await syncUserGdBrowserStats(target, { id: auth.userId }, true, true);
      if (synced) {
        syncedStars = synced.stars;
        syncedMoons = synced.moons;
        syncedDemons = synced.demons;
      }
    } catch (err) {
      console.warn('Sync GD stats on verify warning:', err);
    }

    // 2. Cập nhật gdVerified đồng thời thiết lập baseline Điểm Hoạt Động sạch
    // Tuyệt đối không để chênh lệch quá khứ tính thành điểm hoạt động hôm nay
    await prisma.user.update({
      where: { id },
      data: {
        gdVerified: true,
        activityPoints: 0,
        activityDate: getVnWeekString(),
        activityPrevStars: syncedStars,
        activityPrevMoons: syncedMoons,
        activityPrevDemons: syncedDemons,
      },
    });

    const { claimed } = await claimLegacyRecords(id, gdName);

    clearLeaderboardCache();
    bustPublicCache(CACHE_TAGS.home, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);

    await prisma.notification.create({
      data: {
        userId: id,
        title: 'Tài khoản Geometry Dash đã được xác minh',
        message: `Admin đã xác minh tên GD "${gdName}". ${claimed} kỷ lục cũ đã được gắn vào tài khoản của bạn.`,
      },
    });

    return NextResponse.json({
      success: true,
      gdVerified: true,
      gdUsername: target.gdUsername,
      claimed,
    });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi xác minh người dùng.', 500);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let actorJwt;
  try {
    actorJwt = await requireFullAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const actor = await prisma.user.findUnique({
      where: { id: actorJwt.userId },
      select: { id: true, username: true, role: true },
    });
    if (!actor || actor.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Chỉ Admin mới có quyền huỷ liên kết GD.' }, { status: 403 });
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        role: true,
        gdUsername: true,
        gdVerified: true,
        profileConfig: true,
      },
    });
    if (!target) {
      return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
    }

    if (isSuperAdminUser(target) && !isSuperAdminUser(actor)) {
      return NextResponse.json({ error: 'Không thể huỷ liên kết GD của Super Admin.' }, { status: 403 });
    }
    if (target.role === 'ADMIN' && target.id !== actor.id && !isSuperAdminUser(actor)) {
      return NextResponse.json({ error: 'Admin không thể huỷ liên kết GD của Admin khác.' }, { status: 403 });
    }

    const oldGdUsername = target.gdUsername?.trim() || null;
    if (!oldGdUsername && !target.gdVerified) {
      return NextResponse.json({ error: 'Tài khoản này chưa liên kết GD username.' }, { status: 400 });
    }

    let nextProfileConfig: Prisma.InputJsonValue | undefined;
    if (target.profileConfig && typeof target.profileConfig === 'object' && !Array.isArray(target.profileConfig)) {
      const { gdVerifySession: _removed, ...restCfg } = target.profileConfig as Record<string, any>;
      nextProfileConfig = restCfg;
    }

    await prisma.user.update({
      where: { id: target.id },
      data: {
        gdUsername: null,
        gdVerified: false,
        gdStars: 0,
        gdMoons: 0,
        gdDemons: 0,
        gdHasGlobalRank: false,
        gdStatsUpdatedAt: null,
        gdIconSet: Prisma.DbNull,
        creatorPoints: 0,
        activityPoints: 0,
        activityDate: null,
        activityPrevStars: 0,
        activityPrevMoons: 0,
        activityPrevDemons: 0,
        ...(nextProfileConfig !== undefined ? { profileConfig: nextProfileConfig } : {}),
      },
    });

    if (oldGdUsername && oldGdUsername.toLowerCase() !== target.username.toLowerCase()) {
      await prisma.level.updateMany({
        where: {
          creatorId: target.id,
          creatorName: { equals: oldGdUsername, mode: 'insensitive' },
        },
        data: { creatorId: null },
      });
    }

    try {
      const autoBadges = await prisma.badge.findMany({
        where: {
          systemKey: {
            in: [
              'GRINDER_STAR',
              'GRINDER_MOON',
              'GRINDER_DEMON',
              'CREATOR_MYTHIC',
              'CREATOR_LEGENDARY',
              'CREATOR_EPIC',
              'CREATOR_FEATURED',
              'CREATOR_STAR',
            ],
          },
        },
        select: { id: true },
      });
      if (autoBadges.length > 0) {
        await prisma.userBadge.deleteMany({
          where: {
            userId: target.id,
            badgeId: { in: autoBadges.map((b) => b.id) },
          },
        });
      }
    } catch (e) {
      console.warn('cleanup badges on gd unlink warning:', e);
    }

    await recalculateCreatorPoints(target.id);

    clearLeaderboardCache();
    bustPublicCache(CACHE_TAGS.home, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);

    await prisma.notification.create({
      data: {
        userId: target.id,
        title: 'Đã huỷ liên kết tài khoản Geometry Dash',
        message: oldGdUsername
          ? `Admin đã huỷ liên kết tài khoản Geometry Dash "${oldGdUsername}" khỏi hồ sơ của bạn. Các kỷ lục đã duyệt trên web vẫn được giữ nguyên.`
          : 'Admin đã huỷ liên kết tài khoản Geometry Dash khỏi hồ sơ của bạn.',
      },
    });

    void logAudit(
      actor.id,
      'UNLINK_GD_USER',
      {
        targetId: target.id,
        targetUsername: target.username,
        oldGdUsername,
      },
      getClientIp(req)
    );

    return NextResponse.json({
      success: true,
      gdVerified: false,
      gdUsername: null,
      message: oldGdUsername
        ? `Đã huỷ liên kết GD "${oldGdUsername}" cho ${target.username}.`
        : `Đã huỷ liên kết GD cho ${target.username}.`,
    });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi huỷ liên kết GD username.', 500);
  }
}
