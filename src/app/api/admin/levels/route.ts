import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { logAudit } from '@/lib/audit';
import { getClientIp } from '@/lib/requestIp';
import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { calculateBasePp, calculateLevelBasePp, LIST_SIZE } from '@/lib/ScoringEngine';
import { upsertLevelFromForm, triggerBackgroundPpRecalc, shiftChallengePlacements } from '@/lib/upsertLevel';
import { clearDynamicListSizeCache, getDynamicExtremeListSize } from '@/lib/listSize';
import { schedulePersistLocalListSnapshot } from '@/lib/listSnapshot';
import { LevelMode, Prisma, RecordStatus } from '@prisma/client';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let adminUser;
  try { adminUser = await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const body = await req.json();
    if (!body.gdLevelId) return NextResponse.json({ error: 'Thiếu Level ID.' }, { status: 400 });
    const result = await upsertLevelFromForm(body);
    return NextResponse.json({ success: true, level: result });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi server', 500);
  }
}

export async function PATCH(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let adminUser;
  try { adminUser = await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const body = await req.json();
    if (body?.unlinkCreator && body.id) {
      await prisma.level.update({
        where: { id: body.id },
        data: { creatorId: null },
      });
      bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights);
      return NextResponse.json({ success: true });
    }
    if (body?.id && typeof body.isChallenge === 'boolean') {
      const level = await prisma.level.findUnique({ where: { id: body.id } });
      if (!level) return NextResponse.json({ error: 'Level not found' }, { status: 404 });

      let affectedIds: string[] = [level.id];
      await prisma.$transaction(async (tx) => {
        if (!body.isChallenge) {
          const unrankedFace = level.difficultyFace || 0;
          const newBasePp = calculateLevelBasePp(null, unrankedFace, false);
          await tx.level.update({
            where: { id: body.id },
            data: { isChallenge: false, placement: null, basePp: newBasePp },
          });
          const { affectedIds: shifted } = await shiftChallengePlacements(tx, null, body.id);
          affectedIds.push(...shifted);
        } else {
          const newBasePp = calculateLevelBasePp(null, level.difficultyFace, true);
          await tx.level.update({
            where: { id: body.id },
            data: { isChallenge: true, placement: null, basePp: newBasePp },
          });
        }
      });
      if (affectedIds.length > 0) {
        await triggerBackgroundPpRecalc(affectedIds, level.mode);
      }
      bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi server', 500);
  }
}

export async function DELETE(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let adminUser;
  try { adminUser = await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing id param' }, { status: 400 });

    const level = await prisma.level.findUnique({ where: { id } });
    if (!level) return NextResponse.json({ error: 'Level not found' }, { status: 404 });

    const oldPlacement = level.placement;
    const oldVnPlacement = level.vnPlacement;
    const oldClassicRank = (level as any).classicRank as number | null;
    const mode = level.mode;
    let affectedLevelIds: string[] = [];

    // Fetch users who had an approved record on this level BEFORE cascade delete removes them
    const deletedLevelRecords = await prisma.record.findMany({
      where: { levelId: id, status: RecordStatus.APPROVED },
      select: { userId: true },
      distinct: ['userId'],
    });
    const deletedLevelUserIds = deletedLevelRecords
      .map((r) => r.userId)
      .filter((uid): uid is string => Boolean(uid));

    await prisma.$transaction(async (tx) => {
      await tx.level.delete({ where: { id } });

      if (oldVnPlacement !== null) {
        await tx.level.updateMany({
          where: { isVN: true, isChallenge: false, vnPlacement: { gt: oldVnPlacement } },
          data: { vnPlacement: { decrement: 1 } },
        });
      }

      if (oldClassicRank !== null) {
        await tx.level.updateMany({
          where: { mode: LevelMode.CLASSIC, isChallenge: false, classicRank: { gt: oldClassicRank } },
          data: { classicRank: { decrement: 1 } },
        });
      }

      if (oldPlacement !== null) {
        if (level.isChallenge) {
          const { affectedIds: shifted } = await shiftChallengePlacements(tx, null, id);
          affectedLevelIds.push(...shifted);
        } else {
          await tx.level.updateMany({
            where: { mode, isChallenge: false, placement: { gt: oldPlacement } },
            data: { placement: { decrement: 1 } },
          });

          const allRankedLevels = await tx.level.findMany({
            where: { mode, isChallenge: false, placement: { not: null } },
            select: { id: true, placement: true, basePp: true, difficultyFace: true, ratingType: true },
          });

          const listSize = mode === LevelMode.CLASSIC ? await getDynamicExtremeListSize(tx) : LIST_SIZE;
          const updatesToRun: { id: string; correctPp: number }[] = [];
          for (const lvl of allRankedLevels) {
            const correctPp = calculateLevelBasePp(lvl.placement!, lvl.difficultyFace, false, lvl.ratingType, listSize);
            if (Math.abs(correctPp - lvl.basePp) > 0.01) {
              affectedLevelIds.push(lvl.id);
              updatesToRun.push({ id: lvl.id, correctPp });
            }
          }
          if (updatesToRun.length > 0) {
            for (let i = 0; i < updatesToRun.length; i += 500) {
              const chunk = updatesToRun.slice(i, i + 500);
              const caseSql = Prisma.join(
                chunk.map((u) => Prisma.sql`WHEN ${u.id} THEN ${u.correctPp}`),
                ' '
              );
              const ids = Prisma.join(chunk.map((u) => Prisma.sql`${u.id}`));
              await tx.$executeRaw`
                UPDATE "Level" SET "basePp" = CASE "id" ${caseSql} END WHERE "id" IN (${ids})
              `;
            }
          }
        }
      }
    }, { maxWait: 15000, timeout: 30000 });

    if (deletedLevelUserIds.length > 0) {
      const { recalculateUserPp } = await import('@/lib/recordUtils');
      for (let i = 0; i < deletedLevelUserIds.length; i += 5) {
        const chunk = deletedLevelUserIds.slice(i, i + 5);
        await Promise.all(chunk.map((uid) => recalculateUserPp(uid)));
      }
    }
    if (affectedLevelIds.length > 0) {
      await triggerBackgroundPpRecalc(affectedLevelIds, mode);
    }

    bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);

    if (!level.isChallenge) {
      schedulePersistLocalListSnapshot(mode === LevelMode.PLATFORMER ? 'PLATFORMER' : 'CLASSIC');
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return publicApiError(error, 'Server error', 500);
  }
}

export async function GET(req: Request) {
  let adminUser;
  try { adminUser = await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const levels = await prisma.level.findMany({
      orderBy: [{ placement: 'asc' }, { vnPlacement: 'asc' }]
    });
    return NextResponse.json({ success: true, levels });
  } catch (error: any) {
    return publicApiError(error, 'Server error', 500);
  }
}
