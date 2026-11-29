import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { fetchGdLevel } from '@/lib/boomlings';
import { pickGdCreatorName, pickGdLevelName } from '@/lib/gdDifficulty';
import { recalculateUserPt } from '@/lib/recordUtils';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import { clipText } from '@/lib/validate';

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const levelId = typeof body.levelId === 'string' ? body.levelId.trim() : '';
    const gdLevelId = Number.parseInt(String(body.gdLevelId ?? ''), 10);
    const label = clipText(body.label || 'LDM', 32) || 'LDM';
    let name = clipText(body.name, 120) || null;

    if (!levelId || !Number.isFinite(gdLevelId) || gdLevelId <= 0) {
      return NextResponse.json({ error: 'Thiếu thông tin level gốc hoặc GD Level ID hợp lệ.' }, { status: 400 });
    }

    const parentLevel = await prisma.level.findUnique({
      where: { id: levelId },
      select: { id: true, gdLevelId: true, name: true },
    });
    if (!parentLevel) {
      return NextResponse.json({ error: 'Không tìm thấy level gốc.' }, { status: 404 });
    }
    if (parentLevel.gdLevelId === gdLevelId) {
      return NextResponse.json({ error: 'GD Level ID trùng với chính level gốc.' }, { status: 400 });
    }

    const existingVariant = await prisma.levelVariant.findUnique({
      where: { gdLevelId },
      include: { level: { select: { name: true, gdLevelId: true } } },
    });
    if (existingVariant) {
      return NextResponse.json(
        {
          error: `GD ID ${gdLevelId} đã được liên kết với "${existingVariant.level?.name || existingVariant.levelId}".`,
        },
        { status: 409 }
      );
    }

    const existingStub = await prisma.level.findUnique({
      where: { gdLevelId },
      select: { id: true, name: true, creatorName: true, placement: true, vnPlacement: true, classicRank: true },
    });
    if (existingStub && (existingStub.placement != null || existingStub.vnPlacement != null || existingStub.classicRank != null)) {
      return NextResponse.json(
        { error: `GD ID ${gdLevelId} đang là level đã xếp hạng trên danh sách ("${existingStub.name}"). Vui lòng gỡ xếp hạng trước khi gộp làm bản phụ.` },
        { status: 409 }
      );
    }

    let creatorName = clipText(body.creatorName, 80) || null;
    if (!name || !creatorName) {
      if (!name && existingStub?.name && !/^unknown/i.test(existingStub.name)) {
        name = existingStub.name;
      }
      if (!creatorName && existingStub?.creatorName && !/^unknown/i.test(existingStub.creatorName)) {
        creatorName = existingStub.creatorName;
      }
      if (!name || !creatorName) {
        try {
          const gdData = await fetchGdLevel(gdLevelId);
          if (gdData) {
            if (!name) name = pickGdLevelName(gdData) || null;
            if (!creatorName) creatorName = pickGdCreatorName(gdData) || null;
          }
        } catch {}
      }
    }

    let movedUserIds: string[] = [];

    const variant = await prisma.$transaction(async (tx) => {
      if (existingStub) {
        const stubRecords = await tx.record.findMany({
          where: { levelId: existingStub.id },
          select: { userId: true },
        });
        movedUserIds = Array.from(
          new Set(stubRecords.map((r) => r.userId).filter((uid): uid is string => Boolean(uid)))
        );

        await tx.record.updateMany({
          where: { levelId: existingStub.id },
          data: { levelId: parentLevel.id },
        });
        await tx.user.updateMany({
          where: { hardestClassicLevelId: existingStub.id },
          data: { hardestClassicLevelId: parentLevel.id },
        });
        await tx.user.updateMany({
          where: { hardestPlatformerLevelId: existingStub.id },
          data: { hardestPlatformerLevelId: parentLevel.id },
        });
        await tx.user.updateMany({
          where: { hardestChallengeLevelId: existingStub.id },
          data: { hardestChallengeLevelId: parentLevel.id },
        });
        await tx.clan.updateMany({
          where: { favoriteLevelId: existingStub.id },
          data: { favoriteLevelId: parentLevel.id },
        });
        await tx.level.delete({ where: { id: existingStub.id } });
      }

      return tx.levelVariant.create({
        data: {
          levelId: parentLevel.id,
          gdLevelId,
          name: name || `Variant ${gdLevelId}`,
          creatorName,
          label,
          createdById: admin.userId,
        },
      });
    });

    for (let i = 0; i < movedUserIds.length; i += 5) {
      const chunk = movedUserIds.slice(i, i + 5);
      await Promise.all(chunk.map((uid) => recalculateUserPt(uid)));
    }

    if (movedUserIds.length > 0) {
      clearLeaderboardCache();
    }
    bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);

    return NextResponse.json({
      success: true,
      variant,
      mergedStubRecords: movedUserIds.length,
    });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi liên kết bản phụ level', 500);
  }
}
