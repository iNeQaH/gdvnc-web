import prisma from '@/lib/prisma';
import { LevelMode } from '@prisma/client';
import { awardedPtForProgress, calculatePlayerPt, isRatedLevel, UNRANKED_MIN_PT } from '@/lib/ScoringEngine';
import { isQualifyingClassicRecord, isQualifyingPlatformerRecord } from '@/lib/recordUtils';

export type ProfileChartMode =
  | 'CLASSIC'
  | 'PLATFORMER'
  | 'CHALLENGE'
  | 'CREATOR'
  | 'STARS'
  | 'MOONS'
  | 'DEMONS'
  | 'ACTIVITY';

export interface ChartPoint {
  date: string; // YYYY-MM-DD
  value: number;
  rank: number | null;
}

export function getVnDateString(date = new Date()): string {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return vn.toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function recordUserStatSnapshot(
  userId: string,
  current: {
    classicPt: number;
    classicRank: number | null;
    platformerPt: number;
    platformerRank: number | null;
    challengePt: number;
    challengeRank: number | null;
    creatorPoints: number;
    creatorRank: number | null;
    gdStars: number;
    starsRank: number | null;
    gdMoons: number;
    moonsRank: number | null;
    gdDemons: number;
    demonsRank: number | null;
    activityPoints: number;
    activityRank: number | null;
  }
) {
  const today = getVnDateString();
  try {
    await prisma.userStatSnapshot.upsert({
      where: { userId_date: { userId, date: today } },
      create: {
        userId,
        date: today,
        classicPt: current.classicPt,
        classicRank: current.classicRank,
        platformerPt: current.platformerPt,
        platformerRank: current.platformerRank,
        challengePt: current.challengePt,
        challengeRank: current.challengeRank,
        creatorPoints: Math.round(current.creatorPoints),
        creatorRank: current.creatorRank,
        gdStars: current.gdStars,
        starsRank: current.starsRank,
        gdMoons: current.gdMoons,
        moonsRank: current.moonsRank,
        gdDemons: current.gdDemons,
        demonsRank: current.demonsRank,
        activityPoints: Math.round(current.activityPoints),
        activityRank: current.activityRank,
      },
      update: {
        classicPt: current.classicPt,
        classicRank: current.classicRank,
        platformerPt: current.platformerPt,
        platformerRank: current.platformerRank,
        challengePt: current.challengePt,
        challengeRank: current.challengeRank,
        creatorPoints: Math.round(current.creatorPoints),
        creatorRank: current.creatorRank,
        gdStars: current.gdStars,
        starsRank: current.starsRank,
        gdMoons: current.gdMoons,
        moonsRank: current.moonsRank,
        gdDemons: current.gdDemons,
        demonsRank: current.demonsRank,
        activityPoints: Math.round(current.activityPoints),
        activityRank: current.activityRank,
      },
    });
  } catch (err) {
    console.warn('recordUserStatSnapshot error:', err);
  }
}

function clampTo90Days(points: ChartPoint[], today: string, fallbackValue: number, fallbackRank: number | null): ChartPoint[] {
  const cutoff = addDays(today, -90);
  if (points.length === 0) {
    return [{ date: today, value: fallbackValue, rank: fallbackRank }];
  }
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const beforeOrAtCutoff = sorted.filter((p) => p.date <= cutoff);
  const insideWindow = sorted.filter((p) => p.date > cutoff);

  const result: ChartPoint[] = [];
  if (beforeOrAtCutoff.length > 0) {
    const carry = beforeOrAtCutoff[beforeOrAtCutoff.length - 1];
    result.push({ date: cutoff, value: carry.value, rank: carry.rank });
  }
  for (const p of insideWindow) {
    result.push(p);
  }
  if (result.length === 0 || result[result.length - 1].date !== today) {
    result.push({ date: today, value: fallbackValue, rank: fallbackRank });
  }
  return result;
}

function buildBackfilledRecordCurve(
  records: any[],
  mode: 'CLASSIC' | 'PLATFORMER' | 'CHALLENGE',
  snapshotsByDate: Map<string, { value: number; rank: number | null }>,
  today: string,
  currentValue: number,
  currentRank: number | null
): ChartPoint[] {
  const eligible = records
    .filter((r) => {
      if (mode === 'CHALLENGE') return Boolean(r.level?.isChallenge);
      if (r.level?.isChallenge) return false;
      if (mode === 'CLASSIC') return r.level?.mode === LevelMode.CLASSIC;
      return r.level?.mode === LevelMode.PLATFORMER;
    })
    .filter((r) => {
      if (!r.level?.isChallenge && !isRatedLevel(r.level?.ratingType)) return false;
      if (!r.level?.isChallenge && r.level?.placement == null && (r.level?.difficultyFace ?? 0) < 14) return false;
      if (r.level?.mode === LevelMode.PLATFORMER) return isQualifyingPlatformerRecord(r);
      return isQualifyingClassicRecord(r, r.level);
    })
    .map((r) => ({
      rec: r,
      date: getVnDateString(new Date(r.reviewedAt || r.submittedAt)),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const byDate = new Map<string, ChartPoint>();
  const bestByLevel = new Map<string, number>();

  for (const item of eligible) {
    const r = item.rec;
    const pt =
      r.level.mode === LevelMode.PLATFORMER
        ? Number.isFinite(r.level.basePt) && r.level.basePt > 0
          ? Math.max(UNRANKED_MIN_PT, r.level.basePt)
          : 0
        : awardedPtForProgress(r.progress, r.level.minPercent, r.level.basePt);

    if (pt > 0) {
      const prev = bestByLevel.get(r.levelId) ?? 0;
      if (pt > prev) bestByLevel.set(r.levelId, pt);
    }

    const total = calculatePlayerPt(Array.from(bestByLevel.values()));
    const snap = snapshotsByDate.get(item.date);
    byDate.set(item.date, {
      date: item.date,
      value: snap ? snap.value : total,
      rank: snap ? snap.rank : null,
    });
  }

  for (const [d, snap] of snapshotsByDate.entries()) {
    if (!byDate.has(d)) {
      byDate.set(d, { date: d, value: snap.value, rank: snap.rank });
    }
  }

  byDate.set(today, { date: today, value: currentValue, rank: currentRank });
  return clampTo90Days(Array.from(byDate.values()), today, currentValue, currentRank);
}

export async function getUserChartHistory(
  userId: string,
  records: any[],
  current: {
    classicPt: number;
    classicRank: number | null;
    platformerPt: number;
    platformerRank: number | null;
    challengePt: number;
    challengeRank: number | null;
    creatorPoints: number;
    creatorRank: number | null;
    gdStars: number;
    starsRank: number | null;
    gdMoons: number;
    moonsRank: number | null;
    gdDemons: number;
    demonsRank: number | null;
    activityPoints: number;
    activityRank: number | null;
  }
): Promise<Record<ProfileChartMode, ChartPoint[]>> {
  const today = getVnDateString();
  const cutoff = addDays(today, -90);

  const snapshots = await prisma.userStatSnapshot.findMany({
    where: { userId },
    orderBy: { date: 'asc' },
  });

  const makeSnapMap = (pick: (s: (typeof snapshots)[number]) => { value: number; rank: number | null }) => {
    const m = new Map<string, { value: number; rank: number | null }>();
    for (const s of snapshots) {
      m.set(s.date, pick(s));
    }
    return m;
  };

  const buildSnapshotOnly = (
    pick: (s: (typeof snapshots)[number]) => { value: number; rank: number | null },
    curVal: number,
    curRank: number | null
  ): ChartPoint[] => {
    const pts: ChartPoint[] = snapshots
      .filter((s) => s.date >= cutoff || s.date <= cutoff)
      .map((s) => ({ date: s.date, ...pick(s) }));
    const idx = pts.findIndex((p) => p.date === today);
    if (idx >= 0) pts[idx] = { date: today, value: curVal, rank: curRank };
    else pts.push({ date: today, value: curVal, rank: curRank });
    return clampTo90Days(pts, today, curVal, curRank);
  };

  return {
    CLASSIC: buildBackfilledRecordCurve(
      records,
      'CLASSIC',
      makeSnapMap((s) => ({ value: s.classicPt, rank: s.classicRank })),
      today,
      current.classicPt,
      current.classicRank
    ),
    PLATFORMER: buildBackfilledRecordCurve(
      records,
      'PLATFORMER',
      makeSnapMap((s) => ({ value: s.platformerPt, rank: s.platformerRank })),
      today,
      current.platformerPt,
      current.platformerRank
    ),
    CHALLENGE: buildBackfilledRecordCurve(
      records,
      'CHALLENGE',
      makeSnapMap((s) => ({ value: s.challengePt, rank: s.challengeRank })),
      today,
      current.challengePt,
      current.challengeRank
    ),
    CREATOR: buildSnapshotOnly(
      (s) => ({ value: s.creatorPoints, rank: s.creatorRank }),
      current.creatorPoints,
      current.creatorRank
    ),
    STARS: buildSnapshotOnly(
      (s) => ({ value: s.gdStars, rank: s.starsRank }),
      current.gdStars,
      current.starsRank
    ),
    MOONS: buildSnapshotOnly(
      (s) => ({ value: s.gdMoons, rank: s.moonsRank }),
      current.gdMoons,
      current.moonsRank
    ),
    DEMONS: buildSnapshotOnly(
      (s) => ({ value: s.gdDemons, rank: s.demonsRank }),
      current.gdDemons,
      current.demonsRank
    ),
    ACTIVITY: buildSnapshotOnly(
      (s) => ({ value: s.activityPoints, rank: s.activityRank }),
      current.activityPoints,
      current.activityRank
    ),
  };
}
