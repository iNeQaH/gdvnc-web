import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { requireAdmin } from '@/lib/auth';
import { publicApiError } from '@/lib/apiError';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import { getVnPreviousWeekString, getVnWeekString } from '@/lib/activityPoints';
import { logAudit } from '@/lib/audit';
import { getClientIp } from '@/lib/requestIp';

function removePlayerFromList(list: unknown, userId?: string | null, username?: string | null): { next: any[]; removed: number } {
  if (!Array.isArray(list)) return { next: [], removed: 0 };
  const cleanUserId = userId && !userId.startsWith('recap-') && !userId.startsWith('peak-') ? userId : null;
  const cleanUsername = username?.trim().toLowerCase() || null;

  let removed = 0;
  const next = list.filter((item: any) => {
    const matchId = Boolean(cleanUserId && item?.userId && item.userId === cleanUserId);
    const matchName = Boolean(cleanUsername && item?.username && String(item.username).trim().toLowerCase() === cleanUsername);
    if (matchId || matchName) {
      removed += 1;
      return false;
    }
    return true;
  });

  return { next, removed };
}

export async function DELETE(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let actor;
  try {
    actor = await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const scope = body?.scope === 'prev' ? 'prev' : body?.scope === 'peak' ? 'peak' : 'this';
    const rawUserId = typeof body?.userId === 'string' ? body.userId.trim() : '';
    const rawUsername = typeof body?.username === 'string' ? body.username.trim() : '';
    const rawWeekString = typeof body?.weekString === 'string' ? body.weekString.trim() : '';

    if (!rawUserId && !rawUsername) {
      return NextResponse.json({ error: 'Thiếu thông tin người chơi cần xóa.' }, { status: 400 });
    }

    const currentWeekVn = getVnWeekString();
    const targetWeek = rawWeekString || (scope === 'prev' ? getVnPreviousWeekString() : currentWeekVn);
    let removedCount = 0;

    // 1. Nếu là tuần hiện tại ('this') hoặc record peak nằm ở tuần hiện tại
    if (scope === 'this' || (scope === 'peak' && targetWeek === currentWeekVn)) {
      const cleanUserId = rawUserId && !rawUserId.startsWith('recap-') && !rawUserId.startsWith('peak-') ? rawUserId : null;
      const targetUser = cleanUserId
        ? await prisma.user.findUnique({
            where: { id: cleanUserId },
            select: { id: true, username: true, gdStars: true, gdMoons: true, gdDemons: true, activityPoints: true },
          })
        : rawUsername
        ? await prisma.user.findFirst({
            where: { username: { equals: rawUsername, mode: 'insensitive' } },
            select: { id: true, username: true, gdStars: true, gdMoons: true, gdDemons: true, activityPoints: true },
          })
        : null;

      if (targetUser) {
        await prisma.user.update({
          where: { id: targetUser.id },
          data: {
            activityPoints: 0,
            activityDate: currentWeekVn,
            activityPrevStars: targetUser.gdStars || 0,
            activityPrevMoons: targetUser.gdMoons || 0,
            activityPrevDemons: targetUser.gdDemons || 0,
          },
        });
        removedCount += 1;
      }

      // Phòng trường hợp đã có recap cho tuần hiện tại
      const currentRecap = await prisma.weeklyActivityRecap.findUnique({
        where: { weekString: currentWeekVn },
        select: { id: true, allPlayers: true, topPlayers: true },
      });
      if (currentRecap) {
        const allRes = removePlayerFromList(currentRecap.allPlayers, rawUserId, rawUsername);
        const topRes = removePlayerFromList(currentRecap.topPlayers, rawUserId, rawUsername);
        if (allRes.removed > 0 || topRes.removed > 0) {
          await prisma.weeklyActivityRecap.update({
            where: { id: currentRecap.id },
            data: {
              allPlayers: allRes.next as any,
              topPlayers: topRes.next as any,
            },
          });
          removedCount = Math.max(removedCount, 1);
        }
      }
    } else {
      // 2. Nếu là tuần trước ('prev') hoặc 1 tuần lịch sử trong 'peak'
      let recap = await prisma.weeklyActivityRecap.findUnique({
        where: { weekString: targetWeek },
        select: { id: true, weekString: true, allPlayers: true, topPlayers: true },
      });

      if (!recap && scope === 'prev' && !rawWeekString) {
        recap = await prisma.weeklyActivityRecap.findFirst({
          where: { NOT: { topPlayers: { equals: [] } } },
          orderBy: { createdAt: 'desc' },
          select: { id: true, weekString: true, allPlayers: true, topPlayers: true },
        });
      }

      if (!recap) {
        return NextResponse.json({ error: 'Không tìm thấy dữ liệu tuần cần xóa.' }, { status: 404 });
      }

      const allRes = removePlayerFromList(recap.allPlayers, rawUserId, rawUsername);
      const topRes = removePlayerFromList(recap.topPlayers, rawUserId, rawUsername);

      if (allRes.removed > 0 || topRes.removed > 0) {
        await prisma.weeklyActivityRecap.update({
          where: { id: recap.id },
          data: {
            allPlayers: allRes.next as any,
            topPlayers: topRes.next as any,
          },
        });
        removedCount = Math.max(allRes.removed, topRes.removed);
      }
    }

    if (removedCount === 0) {
      return NextResponse.json({ error: 'Không tìm thấy kỷ lục của người chơi này trong tuần đã chọn.' }, { status: 404 });
    }

    clearLeaderboardCache();
    bustPublicCache(CACHE_TAGS.home, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);

    void logAudit(
      actor.userId,
      'DELETE_ACTIVITY_RECORD',
      {
        scope,
        weekString: targetWeek,
        targetUserId: rawUserId || null,
        targetUsername: rawUsername || null,
      },
      getClientIp(req)
    );

    return NextResponse.json({ success: true, removed: removedCount });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi xóa kỷ lục bảng xếp hạng tuần.', 500);
  }
}
