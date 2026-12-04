import { getVnWeekString, getVnPreviousWeekString } from '@/lib/activityPoints';
import prisma from '@/lib/prisma';
import { LevelMode, RecordStatus } from '@prisma/client';
import { pickDecoAndLayoutBadges, cpFromVnLevels } from '@/lib/creatorPoints';
import { calculateModePt, pickHardestLevel, type HardestLevel } from '@/lib/recordUtils';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import {
  invalidateLeaderboardMemoryCache,
  getLeaderboardMemoryCache,
  setLeaderboardMemoryCache,
  coalesceLeaderboardQuery,
} from '@/lib/leaderboardMemoryCache';
import { isSuperAdminUser } from '@/lib/roles';
import { sanitizeUserClan } from '@/lib/clan';

export const publicUser = {
  id: true,
  username: true,
  displayName: true,
  gdUsername: true,
  avatarUrl: true,
  role: true,
  country: true,
  supporterUntil: true,
  gdVerified: true,
  nameColor: true,
  nameGradient: true,
  nameGlow: true,
  nameFont: true,
  profileTheme: true,
  profileConfig: true,
  clanMember: {
    include: {
      clan: {
        select: {
          id: true,
          name: true,
          tag: true,
          slug: true,
          color: true,
          colorGradient: true,
          isSuspended: true,
          contributions: {
            select: {
              userId: true,
              spPledged: true,
              user: {
                select: {
                  supporterUntil: true,
                  spGrants: {
                    select: { amount: true, expiresAt: true },
                  },
                },
              },
            },
          },
          members: {
            select: { userId: true },
          },
        },
      },
    },
  },
} as const;

const hardestLevelSelect = {
  id: true,
  name: true,
  placement: true,
  gdLevelId: true,
} as const;

const recordSelect = {
  progress: true,
  timeMs: true,
  submittedAt: true,
  levelId: true,
  userId: true,
  level: {
    select: {
      id: true,
      mode: true,
      minPercent: true,
      basePt: true,
      placement: true,
      name: true,
      gdLevelId: true,
      isChallenge: true,
      ratingType: true,
      difficultyFace: true,
    },
  },
} as const;

export function playerDisplayName(player: {
  gdUsername?: string | null;
  username?: string | null;
  displayName?: string | null;
}) {
  return (player.gdUsername || player.displayName || player.username || '').trim();
}

async function getSystemRoleBadgesMap() {
  const badges = await prisma.badge.findMany({
    where: { systemKey: { in: ['ROLE_ADMIN', 'ROLE_MODERATOR', 'ROLE_SUPPORTER'] } },
  });
  return new Map(badges.map((b) => [b.systemKey!, b]));
}

function buildLeaderboardRoles(
  player: { id?: string | null; username?: string | null; role?: string | null; supporterUntil?: Date | string | null },
  roleBadgesMap?: Map<string, any>
) {
  const roles: any[] = [];
  const isSuperAdmin = isSuperAdminUser(player);
  if (isSuperAdmin) {
    roles.push({
      id: 'role-super-admin',
      name: 'Owner',
      icon: 'Crown',
      bgColor: 'rgba(239, 68, 68, 0.2)',
      color: '#ef4444',
      borderColor: 'rgba(239, 68, 68, 0.5)',
      glowColor: '#ef4444',
      sortOrder: 10000,
    });
  } else if (player.role === 'ADMIN') {
    const dbBadge = roleBadgesMap?.get('ROLE_ADMIN');
    roles.push(
      dbBadge
        ? { ...dbBadge, bgColor: dbBadge.bgColor || 'var(--badge-red-bg)', borderColor: dbBadge.borderColor || 'rgba(239, 68, 68, 0.3)' }
        : {
            id: 'role-admin',
            systemKey: 'ROLE_ADMIN',
            name: 'Admin',
            icon: 'Shield',
            bgColor: 'var(--badge-red-bg)',
            color: 'var(--badge-red-text)',
            borderColor: 'rgba(239, 68, 68, 0.3)',
            glowColor: '#ef4444',
            sortOrder: 160,
          }
    );
  } else if (player.role === 'MODERATOR') {
    const dbBadge = roleBadgesMap?.get('ROLE_MODERATOR');
    roles.push(
      dbBadge
        ? { ...dbBadge, bgColor: dbBadge.bgColor || 'var(--badge-green-bg)', borderColor: dbBadge.borderColor || 'rgba(34, 197, 94, 0.3)' }
        : {
            id: 'role-mod',
            systemKey: 'ROLE_MODERATOR',
            name: 'Moderator',
            icon: 'ShieldCheck',
            bgColor: 'var(--badge-green-bg)',
            color: 'var(--badge-green-text)',
            borderColor: 'rgba(34, 197, 94, 0.3)',
            glowColor: '#22c55e',
            sortOrder: 150,
          }
    );
  }
  if (player.supporterUntil && new Date(player.supporterUntil) > new Date()) {
    const dbBadge = roleBadgesMap?.get('ROLE_SUPPORTER');
    roles.push(
      dbBadge
        ? { ...dbBadge, bgColor: dbBadge.bgColor || 'rgba(236, 72, 153, 0.15)', borderColor: dbBadge.borderColor || 'rgba(236, 72, 153, 0.3)' }
        : {
            id: 'role-supporter',
            systemKey: 'ROLE_SUPPORTER',
            name: 'Supporter',
            icon: 'Heart',
            bgColor: 'rgba(236, 72, 153, 0.15)',
            color: '#ec4899',
            borderColor: 'rgba(236, 72, 153, 0.3)',
            glowColor: '#ec4899',
            sortOrder: 110,
          }
    );
  }
  return roles;
}

function buildTopBadges(
  player: { id?: string | null; username?: string | null; role?: string | null; supporterUntil?: Date | string | null; userBadges?: any[] },
  roleBadgesMap?: Map<string, any>
) {
  const combined = [...(player.userBadges || []).map((ub: any) => ub.badge), ...buildLeaderboardRoles(player, roleBadgesMap)];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const deduped: any[] = [];
  for (const b of combined) {
    if (!b) continue;
    if (b.id && seenIds.has(b.id)) continue;
    if (b.systemKey && seenKeys.has(b.systemKey)) continue;
    if (b.id) seenIds.add(b.id);
    if (b.systemKey) seenKeys.add(b.systemKey);
    deduped.push(b);
  }
  deduped.sort((a, b) => (b.sortOrder ?? 0) - (a.sortOrder ?? 0));
  const hasSuperAdminInTop = deduped.slice(0, 3).some((b) => b.id === 'role-super-admin');
  return deduped.slice(0, hasSuperAdminInTop ? 4 : 3);
}

function hardestFromLevel(
  level: { id: string; name: string; placement: number | null; gdLevelId: number } | null | undefined
): HardestLevel | null {
  if (!level) return null;
  return {
    id: level.id,
    name: level.name,
    placement: level.placement,
    gdLevelId: level.gdLevelId,
  };
}

async function backfillMissingHardest(
  players: Array<{ id: string; hardestLevel: HardestLevel | null }>,
  mode: 'CLASSIC' | 'PLATFORMER' | 'CHALLENGE'
) {
  const missingIds = players.filter((p) => !p.hardestLevel).map((p) => p.id);
  if (!missingIds.length) return;

  const levelMode = mode === 'PLATFORMER' ? LevelMode.PLATFORMER : LevelMode.CLASSIC;
  const records = await prisma.record.findMany({
    where: {
      userId: { in: missingIds },
      status: RecordStatus.APPROVED,
      level: { 
        mode: mode === 'CHALLENGE' ? undefined : levelMode, 
        isChallenge: mode === 'CHALLENGE' 
      },
    },
    select: recordSelect,
  });

  const byUser = new Map<string, typeof records>();
  for (const rec of records) {
    const uid = rec.userId;
    if (!uid) continue;
    const list = byUser.get(uid) || [];
    list.push(rec);
    byUser.set(uid, list);
  }

  const updates: Array<ReturnType<typeof prisma.user.update>> = [];
  for (const player of players) {
    if (player.hardestLevel) continue;
    const hardest = pickHardestLevel(byUser.get(player.id) || [], mode === 'CHALLENGE' ? 'CHALLENGE' : undefined);
    player.hardestLevel = hardest;
    if (hardest?.id) {
      updates.push(
        prisma.user.update({
          where: { id: player.id },
          data:
            mode === 'PLATFORMER'
              ? { hardestPlatformerLevelId: hardest.id }
              : { hardestClassicLevelId: hardest.id },
        })
      );
    }
  }
  if (updates.length) {
    void Promise.all(updates).catch(() => {});
  }
}

function buildLegacyLeaderboardEntries(
  orphanRecords: Array<{
    legacyPlayerName: string | null;
    progress: number | null;
    timeMs: number | null;
    submittedAt: Date;
    levelId: string;
    userId: string | null;
    level: {
      id: string;
      mode: LevelMode;
      minPercent: number;
      basePt: number;
      placement: number | null;
      name: string;
      gdLevelId: number;
      isChallenge: boolean;
      ratingType: string | null;
      difficultyFace: number | null;
    };
  }>,
  claimedUsers: Array<{ gdUsername: string | null }>,
  mode: 'CLASSIC' | 'PLATFORMER' | 'CHALLENGE'
) {
  const claimedGd = new Set(
    claimedUsers
      .map((p) => p.gdUsername?.trim().toLowerCase())
      .filter((n): n is string => Boolean(n))
  );

  const byLegacy = new Map<string, typeof orphanRecords>();
  for (const rec of orphanRecords) {
    const key = (rec.legacyPlayerName || '').trim().toLowerCase();
    if (!key || claimedGd.has(key)) continue;
    const list = byLegacy.get(key);
    if (list) list.push(rec);
    else byLegacy.set(key, [rec]);
  }

  const legacy = [];
  for (const [key, recs] of byLegacy) {
    const pt = calculateModePt(recs, mode);
    if (pt <= 0) continue;
    const displayName = (recs[0].legacyPlayerName || key).trim();
    legacy.push({
      id: `legacy:${key}`,
      username: null as string | null,
      displayName,
      gdUsername: displayName,
      avatarUrl: null as string | null,
      role: 'USER' as const,
      country: null as string | null,
      supporterUntil: null as Date | null,
      classicPt: mode === 'CLASSIC' ? pt : 0,
      platformerPt: mode === 'PLATFORMER' ? pt : 0,
      challengePt: mode === 'CHALLENGE' ? pt : 0,
      isLegacy: true as const,
      hardestLevel: pickHardestLevel(recs, mode === 'CHALLENGE' ? 'CHALLENGE' : undefined),
    });
  }

  return legacy;
}

export async function getPlayerLeaderboard(mode: 'CLASSIC' | 'PLATFORMER' | 'CHALLENGE', device: 'ALL' | 'PC' | 'MOBILE' = 'ALL') {
  const cacheKey = `raw:lb:${mode}:${device}:this`;
  const cached = getLeaderboardMemoryCache<any[]>(cacheKey);
  if (cached) return cached;

  const result = await coalesceLeaderboardQuery(cacheKey, () => computePlayerLeaderboard(mode, device));
  setLeaderboardMemoryCache(cacheKey, result);
  return result;
}

async function computePlayerLeaderboard(mode: 'CLASSIC' | 'PLATFORMER' | 'CHALLENGE', device: 'ALL' | 'PC' | 'MOBILE' = 'ALL') {
  const levelMode = mode === 'PLATFORMER' ? LevelMode.PLATFORMER : LevelMode.CLASSIC;
  const ptField = mode === 'PLATFORMER' ? 'platformerPt' : mode === 'CHALLENGE' ? 'challengePt' : 'classicPt';

  if (device !== 'ALL') {
    const deviceWhere =
      device === 'PC'
        ? {
            OR: [
              { device: { equals: 'PC', mode: 'insensitive' as const } },
            ],
          }
        : {
            OR: [
              { device: { in: ['Mobile', 'Mobile (Android)', 'Mobile (iOS)', 'Android', 'iOS', 'Tablet', 'iPad', 'mobile', 'android', 'ios', 'tablet'] } },
              { device: { contains: 'mobile', mode: 'insensitive' as const } },
              { device: { contains: 'android', mode: 'insensitive' as const } },
              { device: { contains: 'ios', mode: 'insensitive' as const } },
              { device: { contains: 'tablet', mode: 'insensitive' as const } },
              { device: { contains: 'ipad', mode: 'insensitive' as const } },
            ],
          };
    const [userRecords, orphanDeviceRecords, claimedUsers, roleBadgesMap] = await Promise.all([
      prisma.record.findMany({
        where: {
          status: RecordStatus.APPROVED,
          userId: { not: null },
          level: {
            mode: mode === 'CHALLENGE' ? undefined : levelMode,
            isChallenge: mode === 'CHALLENGE',
          },
          ...deviceWhere,
        },
        select: recordSelect,
      }),
      prisma.record.findMany({
        where: {
          userId: null,
          status: RecordStatus.APPROVED,
          legacyPlayerName: { not: null },
          level: {
            mode: mode === 'CHALLENGE' ? undefined : levelMode,
            isChallenge: mode === 'CHALLENGE',
          },
          ...deviceWhere,
        },
        select: {
          legacyPlayerName: true,
          ...recordSelect,
        },
      }),
      prisma.user.findMany({
        where: {
          gdUsername: { not: null },
          isBanned: false,
          OR: [{ [ptField]: { gt: 0 } }, { gdVerified: true }],
        },
        select: { gdUsername: true },
      }),
      getSystemRoleBadgesMap(),
    ]);

    const byUser = new Map<string, typeof userRecords>();
    for (const rec of userRecords) {
      if (!rec.userId) continue;
      const list = byUser.get(rec.userId);
      if (list) list.push(rec);
      else byUser.set(rec.userId, [rec]);
    }

    const userIds = Array.from(byUser.keys());
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds }, isBanned: false },
          select: {
            ...publicUser,
            classicPt: true,
            platformerPt: true,
            challengePt: true,
            userBadges: { include: { badge: true } },
          },
        })
      : [];

    const registeredDevice = users.map((player) => {
      const recs = byUser.get(player.id) || [];
      const calculatedPt = calculateModePt(recs, mode);
      return {
        id: player.id,
        username: player.username,
        gdUsername: player.gdUsername,
        avatarUrl: player.avatarUrl,
        role: player.role,
        country: player.country,
        supporterUntil: player.supporterUntil,
        isSuperAdmin: isSuperAdminUser(player),
        gdVerified: player.gdVerified,
        nameColor: player.nameColor,
        nameGradient: player.nameGradient,
        nameGlow: player.nameGlow,
        nameFont: player.nameFont,
        profileTheme: player.profileTheme,
        profileConfig: player.profileConfig,
        clan: sanitizeUserClan(player.clanMember?.clan),
        clanRole: player.clanMember?.role,
        classicPt: mode === 'CLASSIC' ? calculatedPt : player.classicPt,
        platformerPt: mode === 'PLATFORMER' ? calculatedPt : player.platformerPt,
        challengePt: mode === 'CHALLENGE' ? calculatedPt : player.challengePt,
        displayName: playerDisplayName(player),
        isLegacy: false as const,
        hardestLevel: pickHardestLevel(recs, mode === 'CHALLENGE' ? 'CHALLENGE' : undefined),
        topBadges: buildTopBadges(player, roleBadgesMap)
      };
    });

    const legacyDevice = buildLegacyLeaderboardEntries(orphanDeviceRecords, claimedUsers, mode);

    return [...registeredDevice, ...legacyDevice]
      .filter((p) => (mode === 'PLATFORMER' ? p.platformerPt : mode === 'CHALLENGE' ? p.challengePt : p.classicPt) > 0.005)
      .sort((a, b) => {
        const ap = mode === 'PLATFORMER' ? a.platformerPt : mode === 'CHALLENGE' ? a.challengePt : a.classicPt;
        const bp = mode === 'PLATFORMER' ? b.platformerPt : mode === 'CHALLENGE' ? b.challengePt : b.classicPt;
        return bp - ap;
      });
  }

  const [players, orphanRecords, claimedUsers, roleBadgesMap] = await Promise.all([
    prisma.user.findMany({
      where: { [ptField]: { gt: 0 }, isBanned: false },
      orderBy: { [ptField]: 'desc' },
      select: {
        ...publicUser,
        classicPt: true,
        platformerPt: true,
        challengePt: true,
        hardestClassicLevel: { select: hardestLevelSelect },
        hardestPlatformerLevel: { select: hardestLevelSelect },
        hardestChallengeLevel: { select: hardestLevelSelect },
        userBadges: { include: { badge: true } },
      },
    }),
    prisma.record.findMany({
      where: {
        userId: null,
        status: RecordStatus.APPROVED,
        legacyPlayerName: { not: null },
        level: { 
          mode: mode === 'CHALLENGE' ? undefined : levelMode, 
          isChallenge: mode === 'CHALLENGE' 
        },
      },
      select: {
        legacyPlayerName: true,
        ...recordSelect,
      },
    }),
    prisma.user.findMany({
      where: {
        gdUsername: { not: null },
        isBanned: false,
        OR: [{ [ptField]: { gt: 0 } }, { gdVerified: true }],
      },
      select: { gdUsername: true },
    }),
    getSystemRoleBadgesMap(),
  ]);

  const registered = players.map((player) => {
    const stored =
      mode === 'PLATFORMER'
        ? player.hardestPlatformerLevel
        : mode === 'CHALLENGE'
          ? player.hardestChallengeLevel
          : player.hardestClassicLevel;
    return {
      id: player.id,
      username: player.username,
      gdUsername: player.gdUsername,
      avatarUrl: player.avatarUrl,
      role: player.role,
      country: player.country,
      supporterUntil: player.supporterUntil,
      isSuperAdmin: isSuperAdminUser(player),
      gdVerified: player.gdVerified,
      nameColor: player.nameColor,
      nameGradient: player.nameGradient,
      nameGlow: player.nameGlow,
      nameFont: player.nameFont,
      profileTheme: player.profileTheme,
      profileConfig: player.profileConfig,
      clan: sanitizeUserClan(player.clanMember?.clan),
      clanRole: player.clanMember?.role,
      classicPt: player.classicPt,
      platformerPt: player.platformerPt,
      challengePt: player.challengePt,
      displayName: playerDisplayName(player),
      isLegacy: false as const,
      hardestLevel: hardestFromLevel(stored),
      topBadges: buildTopBadges(player, roleBadgesMap),
    };
  });

  await backfillMissingHardest(registered, mode);

  const legacy = buildLegacyLeaderboardEntries(orphanRecords, claimedUsers, mode);

  return [...registered, ...legacy]
    .filter((p) => (mode === 'PLATFORMER' ? p.platformerPt : mode === 'CHALLENGE' ? p.challengePt : p.classicPt) > 0.005)
    .sort((a, b) => {
      const ap = mode === 'PLATFORMER' ? a.platformerPt : mode === 'CHALLENGE' ? a.challengePt : a.classicPt;
      const bp = mode === 'PLATFORMER' ? b.platformerPt : mode === 'CHALLENGE' ? b.challengePt : b.classicPt;
      return bp - ap;
    });
}

export async function getCreatorLeaderboard() {
  const cacheKey = 'raw:lb:CREATOR:ALL:this';
  const cached = getLeaderboardMemoryCache<any[]>(cacheKey);
  if (cached) return cached;

  const result = await coalesceLeaderboardQuery(cacheKey, () => computeCreatorLeaderboard());
  setLeaderboardMemoryCache(cacheKey, result);
  return result;
}

async function computeCreatorLeaderboard() {
  const [creators, vnLevels, roleBadgesMap] = await Promise.all([
    prisma.user.findMany({
      where: {
        isBanned: false,
        OR: [{ creatorPoints: { gt: 0 } }, { gdUsername: { not: null } }],
      },
      orderBy: { creatorPoints: 'desc' },
      select: {
        ...publicUser,
        creatorPoints: true,
        userBadges: {
          include: {
            badge: { include: { badgeCategory: true } },
          },
        },
      },
    }),
    prisma.level.findMany({
      where: { isVN: true },
      select: {
        creatorId: true,
        creatorName: true,
        name: true,
        difficulty: true,
        gdLevelId: true,
        ratingType: true,
      },
      orderBy: [{ vnPlacement: 'asc' }, { name: 'asc' }],
    }),
    getSystemRoleBadgesMap(),
  ]);

  type VnLevel = { name: string; difficulty: string; gdLevelId: number; ratingType: string };
  const levelsByCreatorId = new Map<string, VnLevel[]>();
  const levelsByCreatorName = new Map<string, VnLevel[]>();
  const pushLevel = (map: Map<string, VnLevel[]>, key: string, lvl: VnLevel) => {
    if (!key) return;
    const list = map.get(key) || [];
    if (!list.some((l) => l.gdLevelId === lvl.gdLevelId)) list.push(lvl);
    map.set(key, list);
  };

  for (const row of vnLevels) {
    const lvl: VnLevel = {
      name: row.name,
      difficulty: row.difficulty,
      gdLevelId: row.gdLevelId,
      ratingType: row.ratingType,
    };
    if (row.creatorId) pushLevel(levelsByCreatorId, row.creatorId, lvl);
    const nameKey = (row.creatorName || '').trim().toLowerCase();
    if (nameKey) pushLevel(levelsByCreatorName, nameKey, lvl);
  }

  const claimedGd = new Set(
    creators
      .map((c) => c.gdUsername?.trim().toLowerCase())
      .filter((n): n is string => Boolean(n))
  );

  const registered = creators
    .filter((creator) => {
      const gd = creator.gdUsername?.trim().toLowerCase() || '';
      return (creator.creatorPoints || 0) > 0 || (gd && levelsByCreatorName.has(gd)) || levelsByCreatorId.has(creator.id);
    })
    .map((creator) => {
      const { userBadges, ...rest } = creator;
      const gd = creator.gdUsername?.trim().toLowerCase() || '';
      const byId = new Map<number, VnLevel>();
      for (const lvl of levelsByCreatorId.get(creator.id) || []) byId.set(lvl.gdLevelId, lvl);
      for (const lvl of levelsByCreatorName.get(gd) || []) if (!byId.has(lvl.gdLevelId)) byId.set(lvl.gdLevelId, lvl);
      const merged = Array.from(byId.values());
      return {
        ...rest,
        clan: sanitizeUserClan(creator.clanMember?.clan),
        clanRole: creator.clanMember?.role,
        creatorPoints: creator.creatorPoints || 0,
        isSuperAdmin: isSuperAdminUser(creator),
        displayName: playerDisplayName(creator),
        isLegacy: false as const,
        unverified: !creator.gdVerified,
        createdLevels: merged,
        topBadges: buildTopBadges({ ...creator, userBadges }, roleBadgesMap),
        qualityBadges: pickDecoAndLayoutBadges(
          userBadges.map((ub) => ({
            ...ub.badge,
            badgeCategory: ub.badge.badgeCategory,
          }))
        ),
      };
    });

  const legacy = [];
  for (const [key, levels] of levelsByCreatorName) {
    if (!key || claimedGd.has(key)) continue;
    const name = (vnLevels.find((r) => (r.creatorName || '').trim().toLowerCase() === key)?.creatorName || key).trim();
    legacy.push({
      id: `legacy-creator:${key}`,
      username: null as string | null,
      displayName: name,
      gdUsername: name,
      avatarUrl: null as string | null,
      role: 'USER' as const,
      country: null as string | null,
      supporterUntil: null as Date | null,
      gdVerified: false,
      creatorPoints: cpFromVnLevels(levels),
      createdLevels: levels,
      isLegacy: true as const,
      unverified: true,
      qualityBadges: { deco: null, layout: null },
    });
  }

  return [...registered, ...legacy].sort((a, b) => {
    const cp = (b.creatorPoints || 0) - (a.creatorPoints || 0);
    if (cp !== 0) return cp;
    const ln = (b.createdLevels?.length || 0) - (a.createdLevels?.length || 0);
    if (ln !== 0) return ln;
    return String(a.displayName).localeCompare(String(b.displayName), undefined, { sensitivity: 'base' });
  });
}

export async function getStatLeaderboard(stat: 'stars' | 'moons' | 'demons') {
  const cacheKey = `raw:lb:${stat.toUpperCase()}:ALL:this`;
  const cached = getLeaderboardMemoryCache<any[]>(cacheKey);
  if (cached) return cached;

  const result = await coalesceLeaderboardQuery(cacheKey, () => computeStatLeaderboard(stat));
  setLeaderboardMemoryCache(cacheKey, result);
  return result;
}

async function computeStatLeaderboard(stat: 'stars' | 'moons' | 'demons') {
  const field = stat === 'stars' ? 'gdStars' : stat === 'moons' ? 'gdMoons' : 'gdDemons';
  const [players, roleBadgesMap] = await Promise.all([
    prisma.user.findMany({
      where: {
        [field]: { gt: 0 },
        isBanned: false,
        isHardBanned: false,
      },
      orderBy: { [field]: 'desc' },
      select: {
        ...publicUser,
        classicPt: true,
        platformerPt: true,
        gdStars: true,
        gdMoons: true,
        gdDemons: true,
        userBadges: { include: { badge: true } },
      },
      take: 150,
    }),
    getSystemRoleBadgesMap(),
  ]);

  return players.map((p) => {
    const statVal = p[field] ?? 0;
    return {
      id: p.id,
      username: p.username,
      displayName: p.displayName || p.gdUsername || p.username,
      gdUsername: p.gdUsername,
      avatarUrl: p.avatarUrl,
      role: p.role,
      country: p.country,
      supporterUntil: p.supporterUntil,
      isSuperAdmin: isSuperAdminUser(p),
      gdVerified: p.gdVerified,
      nameColor: p.nameColor,
      nameGradient: p.nameGradient,
      nameGlow: p.nameGlow,
      nameFont: p.nameFont,
      profileTheme: p.profileTheme,
      profileConfig: p.profileConfig,
      clan: sanitizeUserClan(p.clanMember?.clan),
      clanRole: p.clanMember?.role,
      statValue: statVal,
      classicPt: stat === 'stars' ? statVal : p.classicPt,
      platformerPt: stat === 'moons' ? statVal : p.platformerPt,
      gdStars: p.gdStars,
      gdMoons: p.gdMoons,
      gdDemons: p.gdDemons,
      isLegacy: false as const,
      topBadges: buildTopBadges(p, roleBadgesMap),
    };
  });
}


export async function getActivityLeaderboard(week: string = 'this') {
  const normalizedWeek = week === 'prev' ? 'prev' : week === 'peak' ? 'peak' : 'this';
  const cacheKey = `raw:lb:ACTIVITY:ALL:${normalizedWeek}`;
  const cached = getLeaderboardMemoryCache<any[]>(cacheKey);
  if (cached) return cached;

  const result = await coalesceLeaderboardQuery(cacheKey, () => computeActivityLeaderboard(normalizedWeek));
  setLeaderboardMemoryCache(cacheKey, result);
  return result;
}

async function computeActivityLeaderboard(week: string = 'this') {
  if (week === 'peak') {
    const currentWeekVn = getVnWeekString();
    const [recaps, currentUsers] = await Promise.all([
      prisma.weeklyActivityRecap.findMany({
        select: {
          weekString: true,
          allPlayers: true,
          topPlayers: true,
        },
        orderBy: { weekString: 'asc' },
      }),
      prisma.user.findMany({
        where: {
          activityDate: currentWeekVn,
          activityPoints: { gt: 0 },
          isBanned: false,
        },
        select: {
          id: true,
          username: true,
          displayName: true,
          activityPoints: true,
          gdStars: true,
          gdMoons: true,
          gdDemons: true,
          activityPrevStars: true,
          activityPrevMoons: true,
          activityPrevDemons: true,
        },
      }),
    ]);

    type PeakEntry = {
      key: string;
      userId?: string;
      username?: string;
      displayName?: string;
      points: number;
      peakWeek: string;
      starsGained: number;
      moonsGained: number;
      demonsGained: number;
      clanTag?: string | null;
      clanName?: string | null;
      clanSlug?: string | null;
    };

    const bestByUser = new Map<string, PeakEntry>();

    const consider = (entry: PeakEntry) => {
      if (!entry.key || entry.points <= 0) return;
      const existing = bestByUser.get(entry.key);
      if (!existing || entry.points > existing.points) {
        bestByUser.set(entry.key, entry);
      }
    };

    for (const recap of recaps) {
      const list: any[] =
        Array.isArray(recap.allPlayers) && (recap.allPlayers as any[]).length > 0
          ? (recap.allPlayers as any[])
          : Array.isArray(recap.topPlayers)
            ? (recap.topPlayers as any[])
            : [];
      for (const p of list) {
        const pts = Number(p?.points || 0);
        if (pts <= 0) continue;
        const key = p.userId || (p.username ? `name:${String(p.username).toLowerCase()}` : '');
        consider({
          key,
          userId: p.userId || undefined,
          username: p.username || undefined,
          displayName: p.displayName || undefined,
          points: pts,
          peakWeek: recap.weekString,
          starsGained: Number(p.starsGained || 0),
          moonsGained: Number(p.moonsGained || 0),
          demonsGained: Number(p.demonsGained || 0),
          clanTag: p.clanTag || null,
          clanName: p.clanName || null,
          clanSlug: p.clanSlug || null,
        });
      }
    }

    for (const u of currentUsers) {
      const pts = Number(u.activityPoints || 0);
      if (pts <= 0) continue;
      consider({
        key: u.id,
        userId: u.id,
        username: u.username,
        displayName: u.displayName || undefined,
        points: pts,
        peakWeek: currentWeekVn,
        starsGained: Math.max(0, (u.gdStars || 0) - (u.activityPrevStars || 0)),
        moonsGained: Math.max(0, (u.gdMoons || 0) - (u.activityPrevMoons || 0)),
        demonsGained: Math.max(0, (u.gdDemons || 0) - (u.activityPrevDemons || 0)),
      });
    }

    const sortedPeaks = Array.from(bestByUser.values()).sort((a, b) => b.points - a.points);
    if (sortedPeaks.length === 0) return [];

    const userIds = sortedPeaks.map((e) => e.userId).filter((id): id is string => Boolean(id));
    const userMap = new Map<string, any>();
    const roleBadgesMap = await getSystemRoleBadgesMap();
    if (userIds.length > 0) {
      const dbUsers = await prisma.user.findMany({
        where: { id: { in: userIds }, isBanned: false },
        select: {
          ...publicUser,
          displayedBadgeIds: true,
          hideAllBadges: true,
          userBadges: { include: { badge: true } },
        },
      });
      for (const u of dbUsers) userMap.set(u.id, u);
    }

    return sortedPeaks
      .filter((entry) => !entry.userId || userMap.has(entry.userId))
      .map((entry, idx) => {
        const u = entry.userId ? userMap.get(entry.userId) : null;
        return {
          id: entry.userId || `peak-${idx}`,
          rank: idx + 1,
          username: u?.username || entry.username || '',
          displayName: u?.displayName || entry.displayName || u?.gdUsername || entry.username || '',
          gdUsername: u?.gdUsername || entry.username || '',
          avatarUrl: u?.avatarUrl || null,
          role: u?.role || 'USER',
          country: u?.country || 'VN',
          supporterUntil: u?.supporterUntil || null,
          isSuperAdmin: u ? isSuperAdminUser(u) : false,
          gdVerified: u?.gdVerified ?? true,
          nameColor: u?.nameColor || null,
          nameGradient: u?.nameGradient || null,
          nameGlow: u?.nameGlow || null,
          nameFont: u?.nameFont || null,
          profileTheme: u?.profileTheme || null,
          profileConfig: u?.profileConfig || null,
          clan:
            sanitizeUserClan(u?.clanMember?.clan) ||
            (entry.clanTag ? { name: entry.clanName || entry.clanTag, tag: entry.clanTag, slug: entry.clanSlug || '' } : null),
          clanRole: u?.clanMember?.role,
          activityPoints: entry.points,
          peakWeek: entry.peakWeek,
          starsGained: entry.starsGained,
          moonsGained: entry.moonsGained,
          demonsGained: entry.demonsGained,
          statValue: entry.points,
          classicPt: entry.points,
          platformerPt: 0,
          gdStars: 0,
          gdMoons: 0,
          gdDemons: 0,
          isLegacy: false as const,
          topBadges: u ? buildTopBadges(u, roleBadgesMap) : [],
        };
      });
  }

  if (week === 'prev') {
    const targetWeek = getVnPreviousWeekString();
    let recap = await prisma.weeklyActivityRecap.findUnique({
      where: { weekString: targetWeek },
    });

    // Nếu không tìm thấy hoặc bản ghi trống, fallback sang recap gần nhất có dữ liệu
    if (!recap || (!recap.allPlayers && (!Array.isArray(recap.topPlayers) || recap.topPlayers.length === 0))) {
      recap = await prisma.weeklyActivityRecap.findFirst({
        where: {
          NOT: { topPlayers: { equals: [] } }
        },
        orderBy: { createdAt: 'desc' },
      });
    }

    const recapPlayers: any[] = Array.isArray(recap?.allPlayers) && (recap.allPlayers as any[]).length > 0
      ? (recap.allPlayers as any[])
      : Array.isArray(recap?.topPlayers) ? (recap.topPlayers as any[]) : [];

    if (recapPlayers.length === 0) return [];

    const userIds = recapPlayers.map((p) => p.userId).filter(Boolean);
    const userMap = new Map<string, any>();
    const roleBadgesMap = await getSystemRoleBadgesMap();
    if (userIds.length > 0) {
      const dbUsers = await prisma.user.findMany({
        where: { id: { in: userIds }, isBanned: false },
        select: {
          id: true,
          username: true,
          displayName: true,
          gdUsername: true,
          avatarUrl: true,
          role: true,
          country: true,
          supporterUntil: true,
          gdVerified: true,
          nameColor: true,
          nameGradient: true,
          nameGlow: true,
          nameFont: true,
          profileTheme: true,
          profileConfig: true,
          displayedBadgeIds: true,
          hideAllBadges: true,
          userBadges: {
            include: { badge: true },
          },
          clanMember: {
            select: {
              role: true,
              clan: {
                select: {
                  name: true,
                  tag: true,
                  slug: true,
                  color: true,
                  colorGradient: true,
                  isSuspended: true,
                },
              },
            },
          },
        },
      });
      for (const u of dbUsers) userMap.set(u.id, u);
    }

    const activeRecapWeek = recap?.weekString || targetWeek;
    return recapPlayers
      .filter((p) => !p.userId || userMap.has(p.userId))
      .map((p, idx) => {
        const u = userMap.get(p.userId);
        return {
          id: p.userId || `recap-${idx}`,
          rank: idx + 1,
          activityWeekString: activeRecapWeek,
        username: p.username || u?.username || '',
        displayName: p.displayName || u?.displayName || p.username || u?.username || '',
        gdUsername: u?.gdUsername || p.username || '',
        avatarUrl: u?.avatarUrl || null,
        role: u?.role || 'USER',
        country: u?.country || 'VN',
        supporterUntil: u?.supporterUntil || null,
        isSuperAdmin: u ? isSuperAdminUser(u) : false,
        gdVerified: u?.gdVerified ?? true,
        nameColor: u?.nameColor || null,
        nameGradient: u?.nameGradient || null,
        nameGlow: u?.nameGlow || null,
        nameFont: u?.nameFont || null,
        profileTheme: u?.profileTheme || null,
        profileConfig: u?.profileConfig || null,
        clan: sanitizeUserClan(u?.clanMember?.clan) || (p.clanTag ? { name: p.clanName || p.clanTag, tag: p.clanTag, slug: p.clanSlug || '' } : null),
        clanRole: u?.clanMember?.role,
        activityPoints: p.points || 0,
        starsGained: p.starsGained || 0,
        moonsGained: p.moonsGained || 0,
        demonsGained: p.demonsGained || 0,
        statValue: p.points || 0,
        classicPt: p.points || 0,
        platformerPt: 0,
        gdStars: 0,
        gdMoons: 0,
        gdDemons: 0,
        isLegacy: false as const,
        topBadges: u ? buildTopBadges(u, roleBadgesMap) : [],
      };
    });
  }

  const currentWeekVn = getVnWeekString();
  const [players, roleBadgesMap] = await Promise.all([
    prisma.user.findMany({
      where: {
        activityDate: currentWeekVn,
        activityPoints: { gt: 0 },
        isBanned: false,
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        gdUsername: true,
        avatarUrl: true,
        role: true,
        country: true,
        supporterUntil: true,
        gdVerified: true,
        nameColor: true,
        nameGradient: true,
        nameGlow: true,
        nameFont: true,
        profileTheme: true,
        profileConfig: true,
        activityPoints: true,
        activityDate: true,
        gdStars: true,
        gdMoons: true,
        gdDemons: true,
        activityPrevStars: true,
        activityPrevMoons: true,
        activityPrevDemons: true,
        displayedBadgeIds: true,
        hideAllBadges: true,
        userBadges: {
          include: { badge: true },
        },
        clanMember: {
          select: {
            role: true,
            clan: {
              select: {
                name: true,
                tag: true,
                slug: true,
                color: true,
                colorGradient: true,
                isSuspended: true,
              },
            },
          },
        },
      },
      orderBy: [
        { activityPoints: 'desc' },
        { gdStars: 'desc' },
        { username: 'asc' },
      ],
      take: 100,
    }),
    getSystemRoleBadgesMap(),
  ]);

  return players.map((p, idx) => {
    const starsGained = Math.max(0, (p.gdStars || 0) - (p.activityPrevStars || 0));
    const moonsGained = Math.max(0, (p.gdMoons || 0) - (p.activityPrevMoons || 0));
    const demonsGained = Math.max(0, (p.gdDemons || 0) - (p.activityPrevDemons || 0));

    return {
      id: p.id,
      rank: idx + 1,
      activityWeekString: currentWeekVn,
      username: p.username,
      displayName: p.displayName || p.gdUsername || p.username,
      gdUsername: p.gdUsername,
      avatarUrl: p.avatarUrl,
      role: p.role,
      country: p.country,
      supporterUntil: p.supporterUntil,
      isSuperAdmin: isSuperAdminUser(p),
      gdVerified: p.gdVerified,
      nameColor: p.nameColor,
      nameGradient: p.nameGradient,
      nameGlow: p.nameGlow,
      nameFont: p.nameFont,
      profileTheme: p.profileTheme,
      profileConfig: p.profileConfig,
      clan: sanitizeUserClan(p.clanMember?.clan),
      clanRole: p.clanMember?.role,
      activityPoints: p.activityPoints,
      starsGained,
      moonsGained,
      demonsGained,
      statValue: p.activityPoints,
      classicPt: p.activityPoints,
      platformerPt: 0,
      gdStars: p.gdStars,
      gdMoons: p.gdMoons,
      gdDemons: p.gdDemons,
      isLegacy: false as const,
      topBadges: buildTopBadges(p, roleBadgesMap),
    };
  });
}

export function clearLeaderboardCache() {
  invalidateLeaderboardMemoryCache();
  bustPublicCache(CACHE_TAGS.leaderboard, CACHE_TAGS.highlights);
}
