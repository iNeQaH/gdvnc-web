import crypto from 'node:crypto';
import { LevelMode } from '@prisma/client';
import prisma from '@/lib/prisma';
import { syncExternalListToDb } from '@/lib/externalLists';
import { triggerBackgroundPpRecalc } from '@/lib/upsertLevel';
import { syncAredlCustomCopiesForLevels } from '@/lib/aredlCustomCopies';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

const SYNC_STATE_KEY = 'external_list_sync_state';
const CHECK_TIMEOUT_MS = 12_000;

type SyncState = {
  aredlLastChangeAt?: string | null;
  areplLastChangeAt?: string | null;
  pointercrateHash?: string | null;
  lastCheckedAt?: string | null;
  lastSyncedAt?: string | null;
};

let inFlightPromise: Promise<AutoSyncResult> | null = null;

export type AutoSyncResult = {
  checkedAt: string;
  classicTriggered: boolean;
  platformerTriggered: boolean;
  classicResult?: { synced: number; created: number; updated: number; stale: number; copiesImported: number };
  platformerResult?: { synced: number; created: number; updated: number; stale: number; copiesImported: number };
  skippedBecauseInFlight?: boolean;
};

async function fetchJsonWithTimeout(url: string, headers?: Record<string, string>) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'GDVNC/1.0',
        ...(headers || {}),
      },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getLatestAredlChangeAt(prefix: 'aredl' | 'arepl'): Promise<string | null> {
  const data = await fetchJsonWithTimeout(`https://api.aredl.net/v2/api/${prefix}/changelog?per_page=1`);
  const first = Array.isArray(data?.data) ? data.data[0] : null;
  return typeof first?.created_at === 'string' ? first.created_at : null;
}

async function getPointercrateTopHash(): Promise<string | null> {
  const [p1, p2] = await Promise.all([
    fetchJsonWithTimeout('https://pointercrate.com/api/v2/demons/listed/?limit=100&after=0', {
      Referer: 'https://pointercrate.com/',
    }),
    fetchJsonWithTimeout('https://pointercrate.com/api/v2/demons/listed/?limit=100&after=100', {
      Referer: 'https://pointercrate.com/',
    }),
  ]);
  const combined = [...(Array.isArray(p1) ? p1 : []), ...(Array.isArray(p2) ? p2 : [])]
    .filter((d) => Number(d?.position) >= 1 && Number(d?.position) <= 150)
    .sort((a, b) => Number(a.position) - Number(b.position))
    .map((d) => `${d.position}:${d.level_id}:${d.requirement ?? 100}`);

  if (combined.length < 10) return null;
  return crypto.createHash('sha256').update(combined.join('|')).digest('hex');
}

async function loadSyncState(): Promise<SyncState> {
  const row = await prisma.siteContent.findUnique({ where: { key: SYNC_STATE_KEY } });
  if (!row?.html) return {};
  try {
    return JSON.parse(row.html) as SyncState;
  } catch {
    return {};
  }
}

async function saveSyncState(state: SyncState) {
  await prisma.siteContent.upsert({
    where: { key: SYNC_STATE_KEY },
    create: { key: SYNC_STATE_KEY, html: JSON.stringify(state) },
    update: { html: JSON.stringify(state) },
  });
}

async function importCopiesForNewGdIds(gdIds: number[], mode: LevelMode): Promise<number> {
  if (!gdIds || gdIds.length === 0) return 0;
  const levels = await prisma.level.findMany({
    where: { gdLevelId: { in: gdIds }, isChallenge: false },
    select: { id: true, gdLevelId: true, mode: true },
  });
  if (levels.length === 0) return 0;
  const stats = await syncAredlCustomCopiesForLevels(
    levels.map((l) => ({ ...l, mode })),
    { concurrency: 4, delayMs: 50 }
  );
  return stats.created;
}

async function runCheckAndSync(opts?: { force?: boolean }): Promise<AutoSyncResult> {
  const nowIso = new Date().toISOString();
  const prevState = await loadSyncState();
  const nextState: SyncState = { ...prevState, lastCheckedAt: nowIso };

  const [aredlRes, areplRes, pcRes] = await Promise.allSettled([
    getLatestAredlChangeAt('aredl'),
    getLatestAredlChangeAt('arepl'),
    getPointercrateTopHash(),
  ]);

  const latestAredl = aredlRes.status === 'fulfilled' ? aredlRes.value : null;
  const latestArepl = areplRes.status === 'fulfilled' ? areplRes.value : null;
  const latestPcHash = pcRes.status === 'fulfilled' ? pcRes.value : null;

  const classicChanged =
    Boolean(opts?.force) ||
    (latestAredl != null && latestAredl !== prevState.aredlLastChangeAt) ||
    (latestPcHash != null && latestPcHash !== prevState.pointercrateHash);

  const platformerChanged =
    Boolean(opts?.force) ||
    (latestArepl != null && latestArepl !== prevState.areplLastChangeAt);

  const result: AutoSyncResult = {
    checkedAt: nowIso,
    classicTriggered: false,
    platformerTriggered: false,
  };

  if (classicChanged) {
    result.classicTriggered = true;
    const syncRes = await syncExternalListToDb('CLASSIC', { force: true });
    if (syncRes.affectedIds.length > 0) {
      await triggerBackgroundPpRecalc(syncRes.affectedIds, LevelMode.CLASSIC);
    }
    const copiesImported = await importCopiesForNewGdIds(syncRes.createdGdIds || [], LevelMode.CLASSIC);
    result.classicResult = {
      synced: syncRes.synced,
      created: syncRes.created,
      updated: syncRes.updated,
      stale: syncRes.stale,
      copiesImported,
    };
    if (latestAredl) nextState.aredlLastChangeAt = latestAredl;
    if (latestPcHash) nextState.pointercrateHash = latestPcHash;
    nextState.lastSyncedAt = nowIso;
  }

  if (platformerChanged) {
    result.platformerTriggered = true;
    const syncRes = await syncExternalListToDb('PLATFORMER', { force: true });
    if (syncRes.affectedIds.length > 0) {
      await triggerBackgroundPpRecalc(syncRes.affectedIds, LevelMode.PLATFORMER);
    }
    const copiesImported = await importCopiesForNewGdIds(syncRes.createdGdIds || [], LevelMode.PLATFORMER);
    result.platformerResult = {
      synced: syncRes.synced,
      created: syncRes.created,
      updated: syncRes.updated,
      stale: syncRes.stale,
      copiesImported,
    };
    if (latestArepl) nextState.areplLastChangeAt = latestArepl;
    nextState.lastSyncedAt = nowIso;
  }

  if (result.classicTriggered || result.platformerTriggered) {
    bustPublicCache(CACHE_TAGS.levels, CACHE_TAGS.highlights, CACHE_TAGS.leaderboard);
  }

  await saveSyncState(nextState);
  return result;
}

export async function checkAndSyncExternalLists(opts?: { force?: boolean }): Promise<AutoSyncResult> {
  if (inFlightPromise) {
    return {
      checkedAt: new Date().toISOString(),
      classicTriggered: false,
      platformerTriggered: false,
      skippedBecauseInFlight: true,
    };
  }
  inFlightPromise = runCheckAndSync(opts).finally(() => {
    inFlightPromise = null;
  });
  return inFlightPromise;
}
