import { LevelMode } from '@prisma/client';
import prisma from '@/lib/prisma';
import { recalculateUserPp } from '@/lib/recordUtils';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export type AredlCustomCopy = {
  id: string;
  level_id: string;
  copy_id: number;
  added_by?: {
    id?: string;
    username?: string | null;
    global_name?: string | null;
  } | null;
  id_type?: string | null;
  description?: string | null;
  status?: string | null;
  created_at?: string | null;
};

export type SyncCopyStats = {
  levelsChecked: number;
  levelsWithCopies: number;
  created: number;
  updated: number;
  skipped: number;
  mergedStubs: number;
  errors: number;
};

function mapCustomCopyLabel(idType?: string | null): string {
  switch (String(idType || '').trim()) {
    case 'Ldm':
      return 'LDM';
    case 'Bugfix':
      return 'Bugfix';
    case 'GlobedCopy':
      return 'Globed';
    case 'Other':
      return 'Other';
    default:
      return 'LDM';
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function fetchAredlCustomCopiesForLevel(
  gdLevelId: number,
  mode: 'CLASSIC' | 'PLATFORMER',
  attempt = 0
): Promise<AredlCustomCopy[]> {
  const prefix = mode === 'PLATFORMER' ? 'arepl' : 'aredl';
  const url = `https://api.aredl.net/v2/api/${prefix}/levels/${gdLevelId}/custom-copies`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GDVNC/1.0',
      },
      cache: 'no-store',
    });

    if (res.status === 404) return [];
    if (res.status === 429 && attempt < 4) {
      const retryAfter = Number(res.headers.get('retry-after')) || 2;
      await sleep(Math.min(10_000, (retryAfter + attempt) * 1000));
      return fetchAredlCustomCopiesForLevel(gdLevelId, mode, attempt + 1);
    }
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} for ${url}`);
    }
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } finally {
    clearTimeout(timer);
  }
}

async function upsertCustomCopyVariant(
  parent: { id: string; gdLevelId: number },
  copy: AredlCustomCopy,
  stats: SyncCopyStats,
  movedUserIdsAll: Set<string>
) {
  const copyGdId = Number(copy.copy_id);
  if (!Number.isFinite(copyGdId) || copyGdId <= 0 || copyGdId === parent.gdLevelId) {
    stats.skipped++;
    return;
  }
  if (String(copy.status || '').toLowerCase() === 'banned') {
    stats.skipped++;
    return;
  }

  const label = mapCustomCopyLabel(copy.id_type);
  const notes = copy.description ? String(copy.description).trim().slice(0, 1000) : null;
  const creatorName =
    (copy.added_by?.global_name || copy.added_by?.username || '').trim().slice(0, 80) || null;
  const displayName = notes ? notes.slice(0, 120) : `${label} ${copyGdId}`;

  const existingVariant = await prisma.levelVariant.findUnique({
    where: { gdLevelId: copyGdId },
    select: { id: true, levelId: true, label: true, notes: true, name: true, creatorName: true },
  });

  if (existingVariant) {
    if (existingVariant.levelId !== parent.id) {
      stats.skipped++;
      return;
    }
    const needsUpdate =
      existingVariant.label !== label ||
      (notes && existingVariant.notes !== notes) ||
      (!existingVariant.creatorName && creatorName);
    if (needsUpdate) {
      await prisma.levelVariant.update({
        where: { id: existingVariant.id },
        data: {
          label,
          ...(notes ? { notes } : {}),
          ...(existingVariant.name ? {} : { name: displayName }),
          ...(existingVariant.creatorName ? {} : { creatorName }),
        },
      });
      stats.updated++;
    } else {
      stats.skipped++;
    }
    return;
  }

  const existingLevel = await prisma.level.findUnique({
    where: { gdLevelId: copyGdId },
    select: {
      id: true,
      placement: true,
      vnPlacement: true,
      classicRank: true,
    },
  });

  if (
    existingLevel &&
    (existingLevel.placement != null ||
      existingLevel.vnPlacement != null ||
      existingLevel.classicRank != null)
  ) {
    stats.skipped++;
    return;
  }

  await prisma.$transaction(async (tx) => {
    if (existingLevel) {
      const stubRecords = await tx.record.findMany({
        where: { levelId: existingLevel.id },
        select: { userId: true },
      });
      for (const r of stubRecords) {
        if (r.userId) movedUserIdsAll.add(r.userId);
      }

      await tx.record.updateMany({
        where: { levelId: existingLevel.id },
        data: { levelId: parent.id },
      });
      await tx.user.updateMany({
        where: { hardestClassicLevelId: existingLevel.id },
        data: { hardestClassicLevelId: parent.id },
      });
      await tx.user.updateMany({
        where: { hardestPlatformerLevelId: existingLevel.id },
        data: { hardestPlatformerLevelId: parent.id },
      });
      await tx.user.updateMany({
        where: { hardestChallengeLevelId: existingLevel.id },
        data: { hardestChallengeLevelId: parent.id },
      });
      await tx.clan.updateMany({
        where: { favoriteLevelId: existingLevel.id },
        data: { favoriteLevelId: parent.id },
      });
      await tx.level.delete({ where: { id: existingLevel.id } });
      stats.mergedStubs++;
    }

    await tx.levelVariant.create({
      data: {
        levelId: parent.id,
        gdLevelId: copyGdId,
        name: displayName,
        creatorName,
        notes,
        label,
      },
    });
  });

  stats.created++;
}

export async function syncAredlCustomCopiesForLevels(
  levels: Array<{ id: string; gdLevelId: number; mode: LevelMode }>,
  opts?: {
    concurrency?: number;
    delayMs?: number;
    onProgress?: (done: number, total: number, stats: SyncCopyStats) => void;
  }
): Promise<SyncCopyStats> {
  const concurrency = Math.max(1, Math.min(12, opts?.concurrency ?? 8));
  const delayMs = opts?.delayMs ?? 30;
  const stats: SyncCopyStats = {
    levelsChecked: 0,
    levelsWithCopies: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    mergedStubs: 0,
    errors: 0,
  };
  const movedUserIds = new Set<string>();

  let index = 0;
  const total = levels.length;

  async function worker() {
    while (index < total) {
      const currentIdx = index++;
      const lvl = levels[currentIdx];
      try {
        const modeStr = lvl.mode === LevelMode.PLATFORMER ? 'PLATFORMER' : 'CLASSIC';
        const copies = await fetchAredlCustomCopiesForLevel(lvl.gdLevelId, modeStr);
        const validCopies = copies.filter(
          (c) => String(c.status || '').toLowerCase() !== 'banned' && Number(c.copy_id) > 0
        );
        if (validCopies.length > 0) {
          stats.levelsWithCopies++;
          for (const copy of validCopies) {
            await upsertCustomCopyVariant(lvl, copy, stats, movedUserIds);
          }
        }
      } catch (err) {
        stats.errors++;
        if (stats.errors <= 10) {
          console.warn(`[AREDL Custom Copies] Level ${lvl.gdLevelId} error:`, err);
        }
      } finally {
        stats.levelsChecked++;
        if (opts?.onProgress && (stats.levelsChecked % 50 === 0 || stats.levelsChecked === total)) {
          opts.onProgress(stats.levelsChecked, total, { ...stats });
        }
        if (delayMs > 0) await sleep(delayMs);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  if (movedUserIds.size > 0) {
    const uids = Array.from(movedUserIds);
    for (let i = 0; i < uids.length; i += 5) {
      await Promise.all(uids.slice(i, i + 5).map((uid) => recalculateUserPp(uid)));
    }
    clearLeaderboardCache();
  }

  if (stats.created > 0 || stats.updated > 0 || stats.mergedStubs > 0) {
    bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);
  }

  return stats;
}

export async function syncAllAredlCustomCopies(opts?: {
  concurrency?: number;
  delayMs?: number;
  onProgress?: (done: number, total: number, stats: SyncCopyStats) => void;
}): Promise<SyncCopyStats> {
  const levels = await prisma.level.findMany({
    where: { isChallenge: false },
    select: { id: true, gdLevelId: true, mode: true },
    orderBy: [{ placement: { sort: 'asc', nulls: 'last' } }, { gdLevelId: 'asc' }],
  });
  return syncAredlCustomCopiesForLevels(levels, opts);
}
