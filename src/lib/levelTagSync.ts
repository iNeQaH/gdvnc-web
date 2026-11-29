import prisma from '@/lib/prisma';
import { MAX_LEVEL_CATEGORY_TAGS, normalizeTagList } from '@/lib/levelTagsCatalog';
import { fetchGdLevel } from '@/lib/boomlings';
import { pickGdCreatorName, pickGdLevelName } from '@/lib/gdDifficulty';
import { recalculateUserPt } from '@/lib/recordUtils';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export async function assignCategoryTagsToLevel(
  levelId: string,
  rawTagNames: string[],
  tagColors?: Record<string, string>
) {
  const names = normalizeTagList(rawTagNames);
  if (names.length === 0) return;

  const existingAssignments = await prisma.levelTagAssignment.findMany({
    where: { levelId },
    select: { tagId: true },
  });
  let remaining = Math.max(0, MAX_LEVEL_CATEGORY_TAGS - existingAssignments.length);
  if (remaining <= 0) return;

  for (const name of names) {
    if (remaining <= 0) break;
    let tag = await prisma.levelCategoryTag.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (!tag) {
      const picked = tagColors?.[name];
      const color = picked && /^#[0-9a-fA-F]{3,8}$/.test(picked) ? picked : '#3b82f6';
      tag = await prisma.levelCategoryTag.create({
        data: {
          name,
          group: 'CUSTOM',
          color,
          icon: 'Tag',
        },
      });
    }
    if (!existingAssignments.some((a) => a.tagId === tag!.id)) {
      await prisma.levelTagAssignment.createMany({
        data: [{ levelId, tagId: tag.id }],
        skipDuplicates: true,
      });
      existingAssignments.push({ tagId: tag.id });
      remaining--;
    }
  }
}

export async function syncCategoryTagsForLevel(
  levelId: string,
  rawTagNames: string[],
  tagColors?: Record<string, string>
) {
  const names = normalizeTagList(rawTagNames).slice(0, MAX_LEVEL_CATEGORY_TAGS);
  const targetTagIds: string[] = [];

  for (const name of names) {
    let tag = await prisma.levelCategoryTag.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (!tag) {
      const picked = tagColors?.[name];
      const color = picked && /^#[0-9a-fA-F]{3,8}$/.test(picked) ? picked : '#3b82f6';
      tag = await prisma.levelCategoryTag.create({
        data: {
          name,
          group: 'CUSTOM',
          color,
          icon: 'Tag',
        },
      });
    }
    if (!targetTagIds.includes(tag.id)) {
      targetTagIds.push(tag.id);
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.levelTagAssignment.deleteMany({
      where: {
        levelId,
        ...(targetTagIds.length > 0 ? { tagId: { notIn: targetTagIds } } : {}),
      },
    });
    if (targetTagIds.length > 0) {
      await tx.levelTagAssignment.createMany({
        data: targetTagIds.map((tagId) => ({ levelId, tagId })),
        skipDuplicates: true,
      });
    }
  });
}

export async function linkLdmVariantOnApprove(input: {
  parentGdLevelId: number;
  ldmGdLevelId: number;
  ldmName?: string | null;
  ldmCreatorName?: string | null;
  adminId: string;
}): Promise<{ parentLevelId: string; parentName: string }> {
  const parentLevel = await prisma.level.findUnique({
    where: { gdLevelId: input.parentGdLevelId },
    select: { id: true, gdLevelId: true, name: true },
  });
  if (!parentLevel) {
    throw new Error(`Không tìm thấy level gốc có GD ID ${input.parentGdLevelId}.`);
  }
  if (parentLevel.gdLevelId === input.ldmGdLevelId) {
    throw new Error('ID bản LDM trùng với ID level gốc.');
  }

  const existingVariant = await prisma.levelVariant.findUnique({
    where: { gdLevelId: input.ldmGdLevelId },
  });
  if (existingVariant) {
    return { parentLevelId: parentLevel.id, parentName: parentLevel.name };
  }

  const existingStub = await prisma.level.findUnique({
    where: { gdLevelId: input.ldmGdLevelId },
    select: { id: true, name: true, creatorName: true, placement: true, vnPlacement: true, classicRank: true },
  });
  if (existingStub && (existingStub.placement != null || existingStub.vnPlacement != null || existingStub.classicRank != null)) {
    throw new Error(`GD ID ${input.ldmGdLevelId} đang là level đã xếp hạng ("${existingStub.name}").`);
  }

  let name = input.ldmName || existingStub?.name || null;
  let creatorName = input.ldmCreatorName || existingStub?.creatorName || null;
  if (!name || !creatorName) {
    try {
      const gd = await fetchGdLevel(input.ldmGdLevelId);
      if (gd) {
        if (!name) name = pickGdLevelName(gd) || null;
        if (!creatorName) creatorName = pickGdCreatorName(gd) || null;
      }
    } catch {}
  }

  let movedUserIds: string[] = [];
  await prisma.$transaction(async (tx) => {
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
      await tx.user.updateMany({ where: { hardestClassicLevelId: existingStub.id }, data: { hardestClassicLevelId: parentLevel.id } });
      await tx.user.updateMany({ where: { hardestPlatformerLevelId: existingStub.id }, data: { hardestPlatformerLevelId: parentLevel.id } });
      await tx.user.updateMany({ where: { hardestChallengeLevelId: existingStub.id }, data: { hardestChallengeLevelId: parentLevel.id } });
      await tx.clan.updateMany({ where: { favoriteLevelId: existingStub.id }, data: { favoriteLevelId: parentLevel.id } });
      await tx.level.delete({ where: { id: existingStub.id } });
    }

    await tx.levelVariant.create({
      data: {
        levelId: parentLevel.id,
        gdLevelId: input.ldmGdLevelId,
        name: name || `LDM ${input.ldmGdLevelId}`,
        creatorName,
        label: 'LDM',
        createdById: input.adminId,
      },
    });
  });

  for (let i = 0; i < movedUserIds.length; i += 5) {
    const chunk = movedUserIds.slice(i, i + 5);
    await Promise.all(chunk.map((uid) => recalculateUserPt(uid)));
  }
  if (movedUserIds.length > 0) clearLeaderboardCache();
  bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);

  return { parentLevelId: parentLevel.id, parentName: parentLevel.name };
}
