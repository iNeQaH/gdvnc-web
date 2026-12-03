import prisma from '@/lib/prisma';
import { getVnWeekString } from '@/lib/activityPoints';
import { getVnDateString, type ChartPoint, type ProfileChartMode } from '@/lib/statSnapshots';

export interface ClanModeStat {
  value: number;
  rank: number | null;
}

export interface CompareClanItem {
  id: string;
  name: string;
  tag: string;
  slug: string;
  color: string;
  stats: Record<ProfileChartMode, ClanModeStat>;
}

const ALL_MODES: ProfileChartMode[] = [
  'CLASSIC',
  'PLATFORMER',
  'CHALLENGE',
  'CREATOR',
  'STARS',
  'MOONS',
  'DEMONS',
  'ACTIVITY',
];

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function computeAllClanRankings() {
  const currentWeekVn = getVnWeekString();
  const clans = await prisma.clan.findMany({
    select: {
      id: true,
      name: true,
      tag: true,
      slug: true,
      color: true,
      members: {
        where: { user: { isBanned: false, isHardBanned: false } },
        select: {
          user: {
            select: {
              classicPt: true,
              platformerPt: true,
              challengePt: true,
              creatorPoints: true,
              gdStars: true,
              gdMoons: true,
              gdDemons: true,
              activityPoints: true,
              activityDate: true,
            },
          },
        },
      },
    },
  });

  const rawList = clans.map((c) => {
    let classicPt = 0;
    let platformerPt = 0;
    let challengePt = 0;
    let creatorPoints = 0;
    let gdStars = 0;
    let gdMoons = 0;
    let gdDemons = 0;
    const actList: number[] = [];

    for (const m of c.members) {
      const u = m.user;
      if (!u) continue;
      classicPt += Number(u.classicPt || 0);
      platformerPt += Number(u.platformerPt || 0);
      challengePt += Number(u.challengePt || 0);
      creatorPoints += Number(u.creatorPoints || 0);
      gdStars += Number(u.gdStars || 0);
      gdMoons += Number(u.gdMoons || 0);
      gdDemons += Number(u.gdDemons || 0);
      if (u.activityDate === currentWeekVn) {
        actList.push(Number(u.activityPoints || 0));
      }
    }

    actList.sort((a, b) => b - a);
    const activityPoints = actList.slice(0, 5).reduce((s, v) => s + v, 0);

    return {
      id: c.id,
      name: c.name,
      tag: c.tag,
      slug: c.slug,
      color: c.color,
      values: {
        CLASSIC: Math.round(classicPt * 100) / 100,
        PLATFORMER: Math.round(platformerPt * 100) / 100,
        CHALLENGE: Math.round(challengePt * 100) / 100,
        CREATOR: Math.round(creatorPoints),
        STARS: Math.round(gdStars),
        MOONS: Math.round(gdMoons),
        DEMONS: Math.round(gdDemons),
        ACTIVITY: Math.round(activityPoints),
      } as Record<ProfileChartMode, number>,
    };
  });

  const ranksByClan = new Map<string, Record<ProfileChartMode, number | null>>();
  for (const item of rawList) {
    ranksByClan.set(item.id, {
      CLASSIC: null,
      PLATFORMER: null,
      CHALLENGE: null,
      CREATOR: null,
      STARS: null,
      MOONS: null,
      DEMONS: null,
      ACTIVITY: null,
    });
  }

  const serverTotals: Partial<Record<ProfileChartMode, number>> = {};
  const top1Values: Partial<Record<ProfileChartMode, number>> = {};

  for (const mode of ALL_MODES) {
    const ranked = rawList
      .filter((item) => item.values[mode] > 0)
      .sort((a, b) => b.values[mode] - a.values[mode]);
    serverTotals[mode] = ranked.length;
    top1Values[mode] = ranked[0]?.values[mode] ?? 0;
    ranked.forEach((item, idx) => {
      const rMap = ranksByClan.get(item.id)!;
      rMap[mode] = idx + 1;
    });
  }

  const compareClans: CompareClanItem[] = rawList
    .map((item) => {
      const rMap = ranksByClan.get(item.id)!;
      const stats = {} as Record<ProfileChartMode, ClanModeStat>;
      for (const mode of ALL_MODES) {
        stats[mode] = { value: item.values[mode], rank: rMap[mode] };
      }
      return {
        id: item.id,
        name: item.name,
        tag: item.tag,
        slug: item.slug,
        color: item.color,
        stats,
      };
    })
    .sort((a, b) => b.stats.CLASSIC.value - a.stats.CLASSIC.value || b.stats.ACTIVITY.value - a.stats.ACTIVITY.value);

  return { compareClans, serverTotals, top1Values };
}

export async function recordClanStatSnapshot(
  clanId: string,
  stats: Record<ProfileChartMode, ClanModeStat>
) {
  const today = getVnDateString();
  try {
    const payload = {
      classicPt: stats.CLASSIC.value,
      classicRank: stats.CLASSIC.rank,
      platformerPt: stats.PLATFORMER.value,
      platformerRank: stats.PLATFORMER.rank,
      challengePt: stats.CHALLENGE.value,
      challengeRank: stats.CHALLENGE.rank,
      creatorPoints: Math.round(stats.CREATOR.value),
      creatorRank: stats.CREATOR.rank,
      gdStars: Math.round(stats.STARS.value),
      starsRank: stats.STARS.rank,
      gdMoons: Math.round(stats.MOONS.value),
      moonsRank: stats.MOONS.rank,
      gdDemons: Math.round(stats.DEMONS.value),
      demonsRank: stats.DEMONS.rank,
      activityPoints: Math.round(stats.ACTIVITY.value),
      activityRank: stats.ACTIVITY.rank,
    };
    await prisma.clanStatSnapshot.upsert({
      where: { clanId_date: { clanId, date: today } },
      create: { clanId, date: today, ...payload },
      update: payload,
    });
  } catch (err) {
    console.warn('recordClanStatSnapshot error:', err);
  }
}

export async function getClanChartHistory(
  clanId: string,
  stats: Record<ProfileChartMode, ClanModeStat>
): Promise<Record<ProfileChartMode, ChartPoint[]>> {
  const today = getVnDateString();
  const cutoff = addDays(today, -90);

  const snapshots = await prisma.clanStatSnapshot.findMany({
    where: { clanId, date: { gte: cutoff } },
    orderBy: { date: 'asc' },
  });

  const buildMode = (
    pick: (s: (typeof snapshots)[number]) => { value: number; rank: number | null },
    cur: ClanModeStat
  ): ChartPoint[] => {
    const pts: ChartPoint[] = snapshots.map((s) => ({ date: s.date, ...pick(s) }));
    const idx = pts.findIndex((p) => p.date === today);
    if (idx >= 0) pts[idx] = { date: today, value: cur.value, rank: cur.rank };
    else pts.push({ date: today, value: cur.value, rank: cur.rank });
    return pts.sort((a, b) => a.date.localeCompare(b.date));
  };

  return {
    CLASSIC: buildMode((s) => ({ value: s.classicPt, rank: s.classicRank }), stats.CLASSIC),
    PLATFORMER: buildMode((s) => ({ value: s.platformerPt, rank: s.platformerRank }), stats.PLATFORMER),
    CHALLENGE: buildMode((s) => ({ value: s.challengePt, rank: s.challengeRank }), stats.CHALLENGE),
    CREATOR: buildMode((s) => ({ value: s.creatorPoints, rank: s.creatorRank }), stats.CREATOR),
    STARS: buildMode((s) => ({ value: s.gdStars, rank: s.starsRank }), stats.STARS),
    MOONS: buildMode((s) => ({ value: s.gdMoons, rank: s.moonsRank }), stats.MOONS),
    DEMONS: buildMode((s) => ({ value: s.gdDemons, rank: s.demonsRank }), stats.DEMONS),
    ACTIVITY: buildMode((s) => ({ value: s.activityPoints, rank: s.activityRank }), stats.ACTIVITY),
  };
}
