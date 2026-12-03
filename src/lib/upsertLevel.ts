import { fetchGdLevel } from '@/lib/boomlings';
import prisma from '@/lib/prisma';
import { LevelMode, Prisma, RecordStatus } from '@prisma/client';
import { calculateBasePt, calculateLevelBasePt, LIST_SIZE, normalizeMinPercent } from '@/lib/ScoringEngine';
import { recalculateUserPt as recalcUserPt } from '@/lib/recordUtils';
import { schedulePersistLocalListSnapshot } from '@/lib/listSnapshot';
import { formatDifficultyLabel, mapDifficultyFace, mapRatingType, pickGdCreatorName, pickGdLevelName } from '@/lib/gdDifficulty';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import { diffAndLogListChanges } from '@/lib/listChangeLog';
import { clearDynamicListSizeCache, getDynamicExtremeListSize } from '@/lib/listSize';
import { syncCategoryTagsForLevel } from '@/lib/levelTagSync';

export async function triggerBackgroundPtRecalc(levelIds: string[], mode: LevelMode) {
  const records = await prisma.record.findMany({
    where: { levelId: { in: levelIds }, status: RecordStatus.APPROVED },
    select: { userId: true },
    distinct: ['userId'],
  });
  const userIds = records.map((r) => r.userId).filter((id): id is string => Boolean(id));

  // Process in chunks of 5 users concurrently to prevent connection pool exhaustion
  (async () => {
    for (let i = 0; i < userIds.length; i += 5) {
      const chunk = userIds.slice(i, i + 5);
      await Promise.all(chunk.map((id) => recalcUserPt(id)));
    }
  })().catch(console.error);
}

export async function refreshAllLevelBasePt() {
  clearDynamicListSizeCache();
  await normalizeAllChallengePlacements();
  const classicListSize = await getDynamicExtremeListSize();
  const levels = await prisma.level.findMany({
    select: {
      id: true,
      mode: true,
      placement: true,
      difficultyFace: true,
      isChallenge: true,
      ratingType: true,
      basePt: true,
    },
  });
  const updates: { id: string; correctPt: number }[] = [];
  for (const lvl of levels) {
    const listSize = lvl.mode === LevelMode.CLASSIC && !lvl.isChallenge ? classicListSize : LIST_SIZE;
    const correctPt = calculateLevelBasePt(
      lvl.placement,
      lvl.difficultyFace,
      lvl.isChallenge,
      lvl.ratingType,
      listSize
    );
    if (Math.abs(correctPt - lvl.basePt) > 0.01) {
      updates.push({ id: lvl.id, correctPt });
    }
  }
  for (let i = 0; i < updates.length; i += 500) {
    const chunk = updates.slice(i, i + 500);
    const caseSql = Prisma.join(
      chunk.map((u) => Prisma.sql`WHEN ${u.id} THEN ${u.correctPt}`),
      ' '
    );
    const ids = Prisma.join(chunk.map((u) => Prisma.sql`${u.id}`));
    await prisma.$executeRaw`
      UPDATE "Level" SET "basePt" = CASE "id" ${caseSql} END WHERE "id" IN (${ids})
    `;
  }
  return updates.length;
}

export function extractYoutubeId(videoUrl?: string | null): string | null {
  if (!videoUrl) return null;
  const raw = String(videoUrl).trim();
  if (/^[\w-]{11}$/.test(raw)) return raw;
  const ytMatch = raw.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|shorts\/|live\/|v\/|watch\?v=|watch\?.+&v=))([\w-]{11})/
  );
  return ytMatch ? ytMatch[1] : null;
}

/** Keep stored video; fill from upstream only when local is empty. */
export function preferYoutubeId(
  incoming?: string | null,
  existing?: string | null
): string | null {
  return existing || incoming || null;
}

/** Keep custom min-percent; replace dummy 100 with Pointercrate requirement. */
export function preferMinPercent(incoming?: number | null, existing?: number | null): number {
  const inc = Number(incoming);
  const ex = Number(existing);
  const incOk = Number.isFinite(inc) && inc >= 1 && inc <= 100;
  const exOk = Number.isFinite(ex) && ex >= 1 && ex <= 100;
  if (exOk && ex !== 100) return Math.round(ex);
  if (incOk) return Math.round(inc);
  if (exOk) return Math.round(ex);
  return 100;
}

export function preferText(incoming?: string | null, existing?: string | null): string | null {
  const a = String(incoming ?? '').trim();
  if (a) return a;
  const b = String(existing ?? '').trim();
  if (b) return b;
  return null;
}

export async function fetchGdBrowser(gdLevelId: number): Promise<any | null> {
  return fetchGdLevel(gdLevelId);
}

async function shiftPlacementsAndRecalcPt(
  tx: any,
  pMode: LevelMode,
  targetPlacement: number | null,
  existingLevel: { id: string; placement: number | null } | null
) {
  const affectedLevelIds: string[] = [];

  if (targetPlacement !== null) {
    if (!existingLevel) {
      await tx.level.updateMany({
        where: { mode: pMode, isChallenge: false, placement: { gte: targetPlacement } },
        data: { placement: { increment: 1 } },
      });
    } else {
      const oldPlacement = existingLevel.placement;
      if (oldPlacement !== null && oldPlacement !== targetPlacement) {
        if (oldPlacement < targetPlacement) {
          await tx.level.updateMany({
            where: { mode: pMode, isChallenge: false, placement: { gt: oldPlacement, lte: targetPlacement } },
            data: { placement: { decrement: 1 } },
          });
        } else {
          await tx.level.updateMany({
            where: { mode: pMode, isChallenge: false, placement: { gte: targetPlacement, lt: oldPlacement } },
            data: { placement: { increment: 1 } },
          });
        }
      } else if (oldPlacement === null) {
        await tx.level.updateMany({
          where: { mode: pMode, isChallenge: false, placement: { gte: targetPlacement } },
          data: { placement: { increment: 1 } },
        });
      }
    }
  }

  const allRankedLevels = await tx.level.findMany({
    where: { mode: pMode, isChallenge: false, placement: { not: null } },
    select: { id: true, placement: true, basePt: true, difficultyFace: true, ratingType: true },
  });

  const listSize = pMode === LevelMode.CLASSIC ? await getDynamicExtremeListSize(tx) : LIST_SIZE;
  const updatesToRun: { id: string; correctPt: number }[] = [];
  for (const lvl of allRankedLevels) {
    const correctPt = calculateLevelBasePt(lvl.placement!, lvl.difficultyFace, false, lvl.ratingType, listSize);
    if (Math.abs(correctPt - lvl.basePt) > 0.01) {
      affectedLevelIds.push(lvl.id);
      updatesToRun.push({ id: lvl.id, correctPt });
    }
  }
  if (updatesToRun.length > 0) {
    for (let i = 0; i < updatesToRun.length; i += 500) {
      const chunk = updatesToRun.slice(i, i + 500);
      const caseSql = Prisma.join(
        chunk.map((u) => Prisma.sql`WHEN ${u.id} THEN ${u.correctPt}`),
        ' '
      );
      const ids = Prisma.join(chunk.map((u) => Prisma.sql`${u.id}`));
      await tx.$executeRaw`
        UPDATE "Level" SET "basePt" = CASE "id" ${caseSql} END WHERE "id" IN (${ids})
      `;
    }
  }
  return affectedLevelIds;
}

function parseOptionalPositiveInt(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = parseInt(String(value), 10);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

async function shiftVnPlacements(
  tx: any,
  target: number | null,
  existing: { id: string; vnPlacement: number | null; isVN: boolean } | null,
  willBeVn: boolean
) {
  const exclude = existing?.id;
  const notSelf = exclude ? { id: { not: exclude } } : {};
  const vnWhere = { isVN: true, isChallenge: false, ...notSelf };
  const old = existing?.isVN ? existing.vnPlacement : null;
  const next = willBeVn ? target : null;

  if (old != null && old !== next) {
    if (next == null) {
      await tx.level.updateMany({
        where: { ...vnWhere, vnPlacement: { gt: old } },
        data: { vnPlacement: { decrement: 1 } },
      });
      return;
    }
    if (old < next) {
      await tx.level.updateMany({
        where: { ...vnWhere, vnPlacement: { gt: old, lte: next } },
        data: { vnPlacement: { decrement: 1 } },
      });
    } else {
      await tx.level.updateMany({
        where: { ...vnWhere, vnPlacement: { gte: next, lt: old } },
        data: { vnPlacement: { increment: 1 } },
      });
    }
    return;
  }

  if (old == null && next != null) {
    await tx.level.updateMany({
      where: { ...vnWhere, vnPlacement: { gte: next } },
      data: { vnPlacement: { increment: 1 } },
    });
  }
}

export async function shiftChallengePlacements(
  tx: any,
  targetPlacement: number | null,
  currentLevelId: string | null
): Promise<{ affectedIds: string[]; finalPlacement: number | null }> {
  const affectedIds: string[] = [];

  const otherLevels = await tx.level.findMany({
    where: {
      isChallenge: true,
      placement: { not: null },
      ...(currentLevelId ? { id: { not: currentLevelId } } : {}),
    },
    select: {
      id: true,
      name: true,
      placement: true,
      difficultyFace: true,
      basePt: true,
    },
    orderBy: [
      { placement: 'asc' },
      { difficultyFace: 'desc' },
      { name: 'asc' },
      { createdAt: 'asc' },
    ],
  });

  const updates: { id: string; placement: number; basePt: number }[] = [];
  let finalPlacement: number | null = null;

  if (targetPlacement === null) {
    finalPlacement = null;
    let rank = 1;
    for (const lvl of otherLevels) {
      const nextRank = rank++;
      const correctPt = calculateLevelBasePt(nextRank, lvl.difficultyFace, true);
      if (lvl.placement !== nextRank || Math.abs((lvl.basePt ?? 0) - correctPt) > 0.01) {
        updates.push({ id: lvl.id, placement: nextRank, basePt: correctPt });
        affectedIds.push(lvl.id);
      }
    }
  } else {
    const effectivePlacement = Math.max(1, Math.min(targetPlacement, otherLevels.length + 1));
    finalPlacement = effectivePlacement;
    let rank = 1;
    for (const lvl of otherLevels) {
      if (rank === effectivePlacement) {
        rank++;
      }
      const nextRank = rank++;
      const correctPt = calculateLevelBasePt(nextRank, lvl.difficultyFace, true);
      if (lvl.placement !== nextRank || Math.abs((lvl.basePt ?? 0) - correctPt) > 0.01) {
        updates.push({ id: lvl.id, placement: nextRank, basePt: correctPt });
        affectedIds.push(lvl.id);
      }
    }
  }

  for (const u of updates) {
    await tx.level.update({
      where: { id: u.id },
      data: { placement: u.placement, basePt: u.basePt },
    });
  }

  return { affectedIds, finalPlacement };
}

export async function normalizeAllChallengePlacements(txArg?: any): Promise<number> {
  const db = txArg || prisma;
  const levels = await db.level.findMany({
    where: { isChallenge: true, placement: { not: null } },
    select: { id: true, name: true, placement: true, difficultyFace: true, basePt: true },
    orderBy: [
      { placement: 'asc' },
      { difficultyFace: 'desc' },
      { name: 'asc' },
      { createdAt: 'asc' },
    ],
  });

  const updates: { id: string; placement: number; basePt: number }[] = [];
  const affected: string[] = [];
  let rank = 1;
  for (const lvl of levels) {
    const nextRank = rank++;
    const correctPt = calculateLevelBasePt(nextRank, lvl.difficultyFace, true);
    if (lvl.placement !== nextRank || Math.abs((lvl.basePt ?? 0) - correctPt) > 0.01) {
      updates.push({ id: lvl.id, placement: nextRank, basePt: correctPt });
      affected.push(lvl.id);
    }
  }

  for (const u of updates) {
    await db.level.update({
      where: { id: u.id },
      data: { placement: u.placement, basePt: u.basePt },
    });
  }

  if (affected.length > 0) {
    await triggerBackgroundPtRecalc(affected, LevelMode.CLASSIC);
  }
  return updates.length;
}

async function shiftClassicRankPlacements(
  tx: any,
  target: number | null,
  existing: { id: string; classicRank: number | null } | null
) {
  const exclude = existing?.id;
  const notSelf = exclude ? { id: { not: exclude } } : {};
  const baseWhere = { mode: LevelMode.CLASSIC, isChallenge: false, ...notSelf };
  const old = existing?.classicRank ?? null;
  const next = target;

  if (old != null && old !== next) {
    if (next == null) {
      // Removing from Classic List — shift everything above down
      await tx.level.updateMany({
        where: { ...baseWhere, classicRank: { gt: old } },
        data: { classicRank: { decrement: 1 } },
      });
      return;
    }
    if (old < next) {
      await tx.level.updateMany({
        where: { ...baseWhere, classicRank: { gt: old, lte: next } },
        data: { classicRank: { decrement: 1 } },
      });
    } else {
      await tx.level.updateMany({
        where: { ...baseWhere, classicRank: { gte: next, lt: old } },
        data: { classicRank: { increment: 1 } },
      });
    }
    return;
  }

  if (old == null && next != null) {
    // New entry — push everything at or below down
    await tx.level.updateMany({
      where: { ...baseWhere, classicRank: { gte: next } },
      data: { classicRank: { increment: 1 } },
    });
  }
}

export async function getOrCreateStubLevel(input: {
  gdLevelId: number;
  name?: string;
  creatorName?: string;
  isPlatformer?: boolean;
}) {
  const existing = await prisma.level.findUnique({ where: { gdLevelId: input.gdLevelId } });
  if (existing) return existing;
  const data = {
    gdLevelId: input.gdLevelId,
    name: input.name || 'Unknown Level',
    creatorName: input.creatorName || 'Unknown',
    mode: input.isPlatformer ? LevelMode.PLATFORMER : LevelMode.CLASSIC,
    difficulty: 'Unrated',
    basePt: 0,
    minPercent: 100,
    placement: null as number | null,
  };
  try {
    return await prisma.level.create({ data });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      const raced = await prisma.level.findUnique({ where: { gdLevelId: input.gdLevelId } });
      if (raced) return raced;
    }
    throw error;
  }
}

export async function upsertLevelFromForm(input: {
  id?: string;
  gdLevelId: number | string;
  name?: string;
  creatorName?: string;
  description?: string;
  videoUrl?: string;
  minPercent?: number | string;
  placement?: number | string | null;
  mode?: LevelMode | string;
  isVN?: boolean;
  isChallenge?: boolean;
  difficultyFace?: number;
  ratingType?: string;
  vnPlacement?: number | string | null;
  classicRank?: number | string | null;
  categoryTags?: string[];
}) {
  const gdLevelId = parseInt(String(input.gdLevelId), 10);
  if (!gdLevelId) throw new Error('Thiếu Level ID.');

  const youtubeId = extractYoutubeId(input.videoUrl);
  const pMode = (input.mode as LevelMode) || LevelMode.CLASSIC;
  const targetPlacement = parseOptionalPositiveInt(input.placement);

  const isVirtualId = typeof input.id === 'string' && input.id.includes(':');
  const realId = input.id && !isVirtualId ? input.id : undefined;

  const existingLevel = realId
    ? await prisma.level.findUnique({ where: { id: realId } })
    : await prisma.level.findUnique({ where: { gdLevelId } });

  if (existingLevel && existingLevel.gdLevelId !== gdLevelId) {
    const clash = await prisma.level.findUnique({ where: { gdLevelId } });
    if (clash && clash.id !== existingLevel.id) {
      throw new Error('Level ID này đã tồn tại trên danh sách.');
    }
  }

  const formName = preferText(input.name, null);
  const formCreator = preferText(input.creatorName, null);
  const namedForm = formName && !/^unknown$/i.test(formName) ? formName : null;
  const creatorForm = formCreator && !/^unknown$/i.test(formCreator) ? formCreator : null;

  let gdbData: any = null;
  if (!existingLevel || (!namedForm && !existingLevel.name) || (!creatorForm && !existingLevel.creatorName) || !existingLevel.difficultyFace || existingLevel.difficultyFace === 10 || !existingLevel.ratingType || existingLevel.ratingType === 'NONE') {
    gdbData = await fetchGdBrowser(gdLevelId);
  }

  const gdbFace = gdbData ? mapDifficultyFace(gdbData) : 0;
  const gdbRating = gdbData ? mapRatingType(gdbData) : 'NONE';
  const gdbDiff = gdbData?.difficulty ? String(gdbData.difficulty) : null;

  const name = namedForm || existingLevel?.name || pickGdLevelName(gdbData) || (gdLevelId ? `Level ${gdLevelId}` : 'Unknown');
  const creatorName = creatorForm || existingLevel?.creatorName || pickGdCreatorName(gdbData) || 'GD Creator';
  const difficulty = gdbDiff || existingLevel?.difficulty || (gdbFace ? formatDifficultyLabel(gdbFace) : 'Demon');
  const description =
    input.description !== undefined
      ? String(input.description)
      : (existingLevel?.description ||
        (gdbData?.description !== undefined && gdbData?.description !== null
          ? gdbData.description
          : ''));

  const isChallengeLevel = input.isChallenge !== undefined ? !!input.isChallenge : !!existingLevel?.isChallenge;
  const isVnLevel = input.isVN !== undefined ? !!input.isVN : !!existingLevel?.isVN;
  const targetVnPlacement =
    isVnLevel && !isChallengeLevel ? parseOptionalPositiveInt(input.vnPlacement) : null;
  const targetClassicRank =
    pMode === LevelMode.CLASSIC && !isChallengeLevel
      ? parseOptionalPositiveInt(input.classicRank)
      : null;

  const placementChanged =
    !isChallengeLevel &&
    (!existingLevel ||
      existingLevel.placement !== targetPlacement ||
      existingLevel.mode !== pMode);

  const challengePlacementChanged =
    isChallengeLevel
      ? (!existingLevel ||
          !existingLevel.isChallenge ||
          existingLevel.placement !== targetPlacement)
      : !!existingLevel?.isChallenge;

  const classicRankChanged =
    !existingLevel ||
    (existingLevel as any).classicRank !== targetClassicRank;

  const affectedLevelIds: string[] = [];

  let derivedFace = 10;
  if (input.difficultyFace !== undefined && input.difficultyFace > 0) {
    if (input.difficultyFace === 10 && gdbFace > 0) {
      derivedFace = gdbFace;
    } else {
      derivedFace = input.difficultyFace;
    }
  } else if (gdbFace > 0) {
    derivedFace = gdbFace;
  } else if (existingLevel?.difficultyFace && existingLevel.difficultyFace > 0) {
    derivedFace = existingLevel.difficultyFace;
  } else {
    derivedFace = mapDifficultyFace(difficulty) || 10;
  }

  let derivedRating: string = 'NONE';
  if (input.ratingType !== undefined) {
    derivedRating = input.ratingType || 'NONE';
  } else if (gdbRating !== 'NONE') {
    derivedRating = gdbRating;
  } else if (existingLevel?.ratingType && existingLevel.ratingType !== 'NONE') {
    derivedRating = existingLevel.ratingType;
  }

  const dynamicListSize =
    pMode === LevelMode.CLASSIC && !isChallengeLevel
      ? await getDynamicExtremeListSize()
      : LIST_SIZE;
  const finalPt = calculateLevelBasePt(
    targetPlacement,
    derivedFace,
    isChallengeLevel,
    derivedRating,
    dynamicListSize
  );

  const updateData: any = {
    gdLevelId,
    name,
    creatorName,
    difficulty,
    description,
    youtubeId: youtubeId ?? existingLevel?.youtubeId ?? null,
    placement: targetPlacement,
    minPercent: normalizeMinPercent(input.minPercent, existingLevel ? normalizeMinPercent(existingLevel.minPercent, 100) : 100),
    basePt: finalPt,
    mode: pMode,
    isVN: isVnLevel,
    isChallenge: isChallengeLevel,
    difficultyFace: derivedFace,
    ratingType: derivedRating,
    vnPlacement: targetVnPlacement,
    classicRank: targetClassicRank,
  };

  const vnChanged =
    !existingLevel ||
    existingLevel.isVN !== isVnLevel ||
    existingLevel.vnPlacement !== targetVnPlacement ||
    existingLevel.isChallenge !== isChallengeLevel;

  const oldRankedSnapshot =
    (targetPlacement != null || existingLevel?.placement != null)
      ? await prisma.level.findMany({
          where: isChallengeLevel
            ? { isChallenge: true, placement: { not: null } }
            : { mode: pMode, isChallenge: false, placement: { not: null } },
          select: { gdLevelId: true, name: true, placement: true, ratingType: true, difficultyFace: true },
        })
      : [];

  let savedLevelId: string | null = existingLevel?.id ?? null;

  await prisma.$transaction(
    async (tx) => {
      if (placementChanged) {
        const shifted = await shiftPlacementsAndRecalcPt(tx, pMode, targetPlacement, existingLevel);
        affectedLevelIds.push(...shifted);
      }
      if (challengePlacementChanged) {
        const { affectedIds: shifted, finalPlacement } = await shiftChallengePlacements(
          tx,
          isChallengeLevel ? targetPlacement : null,
          existingLevel?.id || null
        );
        affectedLevelIds.push(...shifted);
        if (isChallengeLevel && finalPlacement !== null) {
          updateData.placement = finalPlacement;
          updateData.basePt = calculateLevelBasePt(finalPlacement, derivedFace, true, derivedRating);
        } else if (!isChallengeLevel && existingLevel?.isChallenge) {
          updateData.placement = null;
          updateData.basePt = calculateLevelBasePt(null, derivedFace, false, derivedRating);
        }
      }
      if (vnChanged) {
        await shiftVnPlacements(tx, targetVnPlacement, existingLevel, isVnLevel && !isChallengeLevel);
      }
      if (classicRankChanged) {
        await shiftClassicRankPlacements(tx, targetClassicRank, existingLevel as any);
      }

      let upserted;
      if (existingLevel) {
        upserted = await tx.level.update({
          where: { id: existingLevel.id },
          data: updateData,
        });
      } else {
        upserted = await tx.level.upsert({
          where: { gdLevelId },
          create: { gdLevelId, ...updateData },
          update: updateData,
        });
      }
      savedLevelId = upserted.id;

      if (!affectedLevelIds.includes(upserted.id)) {
        affectedLevelIds.push(upserted.id);
      }
    },
    { maxWait: 15000, timeout: 30000 }
  );

  clearDynamicListSizeCache();

  if (savedLevelId && Array.isArray(input.categoryTags)) {
    await syncCategoryTagsForLevel(savedLevelId, input.categoryTags);
  }

  if (affectedLevelIds.length > 0 && (placementChanged || challengePlacementChanged || !existingLevel || Math.abs((existingLevel.basePt ?? 0) - finalPt) > 0.01)) {
    await triggerBackgroundPtRecalc(affectedLevelIds, pMode);
  }

  const postListSize = pMode === LevelMode.CLASSIC ? await getDynamicExtremeListSize() : LIST_SIZE;
  const ranked = await prisma.level.findMany({
    where: { mode: pMode, isChallenge: false, placement: { not: null } },
    select: { id: true, placement: true, basePt: true, difficultyFace: true, ratingType: true },
  });
  const diffs = ranked.filter(
    (l) => Math.abs(calculateLevelBasePt(l.placement!, l.difficultyFace, false, l.ratingType, postListSize) - l.basePt) > 0.01
  );
  for (const l of diffs) {
    await prisma.level.update({
      where: { id: l.id },
      data: { basePt: calculateLevelBasePt(l.placement!, l.difficultyFace, false, l.ratingType, postListSize) },
    });
  }
  if (diffs.length > 0) {
    await triggerBackgroundPtRecalc(diffs.map((d) => d.id), pMode);
  }

  if (oldRankedSnapshot.length > 0 || (targetPlacement != null && targetPlacement <= 150)) {
    try {
      const newRankedSnapshot = await prisma.level.findMany({
        where: isChallengeLevel
          ? { isChallenge: true, placement: { not: null } }
          : { mode: pMode, isChallenge: false, placement: { not: null } },
        select: { gdLevelId: true, name: true, placement: true, ratingType: true, difficultyFace: true },
      });
      const listType = isChallengeLevel
        ? 'CHALLENGE'
        : pMode === LevelMode.PLATFORMER
        ? 'PEMON'
        : 'DEMON';
      void diffAndLogListChanges(
        listType,
        oldRankedSnapshot,
        newRankedSnapshot
      ).catch(console.error);
    } catch (err) {
      console.error('Failed to log admin level diff:', err);
    }
  }

  if (!isChallengeLevel) {
    schedulePersistLocalListSnapshot(pMode === LevelMode.PLATFORMER ? 'PLATFORMER' : 'CLASSIC');
  }

  bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);
  return { name, creatorName, gdLevelId };
}
