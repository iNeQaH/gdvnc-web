import { notFound, permanentRedirect } from 'next/navigation';
import prisma from '@/lib/prisma';
import { isAllDigitsId, UUID_RE } from '@/lib/levelUrl';
import { RecordStatus } from '@prisma/client';
import { dedupeRecordsByUser } from '@/lib/recordUtils';

const publicUserSelect = {
  id: true,
  username: true,
  displayName: true,
  gdUsername: true,
  avatarUrl: true,
  classicPt: true,
  platformerPt: true,
  gdVerified: true,
  isBanned: true,
  supporterUntil: true,
  nameColor: true,
  nameGradient: true,
  nameGlow: true,
  nameFont: true,
  clanMember: {
    select: {
      role: true,
      clan: {
        select: {
          name: true,
          tag: true,
          color: true,
          colorGradient: true,
          slug: true,
          isSuspended: true,
        },
      },
    },
  },
} as const;

const levelInclude = {
  creator: {
    select: publicUserSelect,
  },
  variants: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true,
      gdLevelId: true,
      name: true,
      creatorName: true,
      notes: true,
      label: true,
      createdAt: true,
    },
  },
  tagAssignments: {
    include: {
      tag: true,
    },
    orderBy: {
      tag: { sortOrder: 'desc' as const },
    },
  },
  records: {
    where: {
      status: RecordStatus.APPROVED,
      OR: [{ userId: null }, { user: { isBanned: false } }],
    },
    include: {
      user: {
        select: publicUserSelect,
      },
    },
    orderBy: [
      { timeMs: 'asc' as const },
      { progress: 'desc' as const },
      { submittedAt: 'asc' as const },
    ],
  },
};

function needsDifficultyRefresh(level: { difficulty: string; difficultyFace: number }) {
  if (level.difficultyFace === 0) return true;
  if (level.difficulty === 'Extreme Demon' && level.difficultyFace !== 14) return true;
  if (level.difficulty === 'Demon') return true;
  return false;
}

async function refreshDifficultyFromGd<T extends { id: string; gdLevelId: number; difficulty: string; difficultyFace: number }>(
  level: T
): Promise<T> {
  if (!needsDifficultyRefresh(level)) return level;
  return level;
}

export async function resolvePublicLevel(id: string) {
  if (isAllDigitsId(id)) {
    const gdLevelId = Number(id);
    const level = await prisma.level.findUnique({
      where: { gdLevelId },
      include: levelInclude,
    });
    if (!level) {
      const variant = await prisma.levelVariant.findUnique({
        where: { gdLevelId },
        select: { level: { select: { gdLevelId: true } } },
      });
      if (variant?.level?.gdLevelId) {
        permanentRedirect(`/levels/${variant.level.gdLevelId}`);
      }
      notFound();
    }
    const refreshed = await refreshDifficultyFromGd(level);

    let verifiedCreator = refreshed.creator?.gdVerified && !refreshed.creator?.isBanned ? refreshed.creator : null;
    if (!verifiedCreator && refreshed.creatorName && !/^unknown$/i.test(refreshed.creatorName.trim())) {
      verifiedCreator = await prisma.user.findFirst({
        where: {
          isBanned: false,
          gdVerified: true,
          gdUsername: { equals: refreshed.creatorName.trim(), mode: 'insensitive' },
        },
        select: publicUserSelect,
      });
    }

    return {
      ...refreshed,
      hasLdm: refreshed.variants.length > 0,
      categoryTags: refreshed.tagAssignments.map((a) => a.tag),
      verifiedCreator,
    };
  }

  if (UUID_RE.test(id)) {
    const level = await prisma.level.findUnique({
      where: { id },
      select: { gdLevelId: true },
    });
    if (!level) notFound();
    permanentRedirect(`/levels/${level.gdLevelId}`);
  }

  notFound();
}

export function victorCountForLevel(level: {
  mode: any;
  minPercent: number;
  basePt: number;
  placement: number | null;
  name: string;
  records: any[];
}) {
  return dedupeRecordsByUser(
    level.records.map((r) => ({
      ...r,
      level: {
        mode: level.mode,
        minPercent: level.minPercent,
        basePt: level.basePt,
        placement: level.placement,
        name: level.name,
      },
    }))
  ).length;
}
