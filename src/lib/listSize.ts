import { LevelMode } from '@prisma/client';
import prisma from '@/lib/prisma';
import { LIST_SIZE } from '@/lib/ScoringEngine';

let cachedSize: { at: number; value: number } | null = null;
const CACHE_TTL_MS = 60_000;

export function clearDynamicListSizeCache() {
  cachedSize = null;
}

/**
 * Returns the dynamic Classic ranked list size (at least LIST_SIZE = 1000),
 * matching the current number of ranked Extreme Demons on the list.
 */
export async function getDynamicExtremeListSize(db: any = prisma): Promise<number> {
  if (db === prisma && cachedSize && Date.now() - cachedSize.at < CACHE_TTL_MS) {
    return cachedSize.value;
  }

  const agg = await db.level.aggregate({
    where: {
      mode: LevelMode.CLASSIC,
      isChallenge: false,
      placement: { not: null },
    },
    _max: { placement: true },
    _count: { _all: true },
  });

  const value = Math.max(LIST_SIZE, agg?._max?.placement ?? 0, agg?._count?._all ?? 0);
  if (db === prisma) {
    cachedSize = { at: Date.now(), value };
  }
  return value;
}
