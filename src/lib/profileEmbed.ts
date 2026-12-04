import prisma from '@/lib/prisma';
import { RecordStatus, LevelMode, Role } from '@prisma/client';
import {
  dedupeRecordsByLevel,
  isQualifyingClassicRecord,
  isQualifyingPlatformerRecord,
} from '@/lib/recordUtils';
import { isSuperAdminUser } from '@/lib/roles';

export function getSiteBaseUrl() {
  if (process.env.NEXT_PUBLIC_SITE_URL && process.env.NEXT_PUBLIC_SITE_URL.startsWith('http')) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  }
  return 'https://geodat.vn';
}

export function toAbsoluteUrl(url?: string | null) {
  if (!url) return null;
  if (url.startsWith('data:')) return null;
  if (url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  const base = getSiteBaseUrl();
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}

export function profileEmbedImageUrl(avatarUrl: string | null | undefined, username: string) {
  const abs = toAbsoluteUrl(avatarUrl);
  if (abs) return abs;
  if (avatarUrl) {
    return `${getSiteBaseUrl()}/api/avatars/${encodeURIComponent(username)}`;
  }
  return null;
}

export function estimateDataUrlBytes(dataUrl: string) {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  return Math.ceil(base64.length * 3 / 4);
}

export interface ProfileEmbedData {
  username: string;
  role: Role;
  avatarUrl: string | null;
  coverUrl: string | null;
  classicPt: number;
  platformerPt: number;
  creatorPoints: number;
  supporterUntil: Date | null;
  badges: Array<{ color: string; icon: string }>;
  hardestClassic: { name: string } | null;
  hardestPlatformer: { name: string } | null;
  pointLines: string[];
  hardestLines: string[];
  showBadgeRow: boolean;
  clanTag?: string | null;
  rankClassic?: number | null;
  rankPlatformer?: number | null;
  rankCreator?: number | null;
  themeColor: string;
  bio?: string | null;
  title: string;
  description: string;
}

export async function getProfileEmbedData(username: string): Promise<ProfileEmbedData | null> {
  const decodedUsername = decodeURIComponent(username);

  const userInclude = {
    clanMember: {
      include: {
        clan: {
          select: {
            tag: true,
            name: true,
            isSuspended: true,
          },
        },
      },
    },
    records: {
      where: { status: RecordStatus.APPROVED },
      include: { level: true },
    },
    userBadges: {
      include: { badge: true },
    },
  };

  let user = await prisma.user.findUnique({
    where: { username: decodedUsername },
    include: userInclude,
  });

  if (!user) {
    user = await prisma.user.findFirst({
      where: { username: { equals: decodedUsername, mode: 'insensitive' } },
      include: userInclude,
    });
  }

  if (!user) return null;

  if (user.isHardBanned) {
    return {
      username: user.username,
      role: user.role,
      avatarUrl: null,
      coverUrl: null,
      classicPt: 0,
      platformerPt: 0,
      creatorPoints: 0,
      supporterUntil: null,
      badges: [],
      hardestClassic: null,
      hardestPlatformer: null,
      pointLines: [],
      hardestLines: [],
      showBadgeRow: false,
      clanTag: null,
      rankClassic: null,
      rankPlatformer: null,
      rankCreator: null,
      themeColor: '#ef4444',
      bio: null,
      title: `${user.username} (Đã bị BAN)`,
      description: 'Tài khoản này đã bị BAN vĩnh viễn khỏi hệ thống.',
    };
  }

  if (user.isBanned && user.bannedUntil && user.bannedUntil <= new Date()) {
    await prisma.user.update({
      where: { id: user.id },
      data: { isBanned: false, banReason: null, bannedUntil: null },
    });
    user.isBanned = false;
  }

  const dedupedRecords = dedupeRecordsByLevel(user.records);

  const classicForPt = dedupedRecords
    .filter((r) => !r.level.isChallenge && r.level.mode === LevelMode.CLASSIC && isQualifyingClassicRecord(r, r.level))
    .map((r) => ({
      name: r.level.name,
      placement: r.level.placement ?? 999,
    }));

  const platformerForPt = dedupedRecords
    .filter((r) => !r.level.isChallenge && r.level.mode === LevelMode.PLATFORMER && isQualifyingPlatformerRecord(r))
    .map((r) => ({
      name: r.level.name,
      placement: r.level.placement ?? 999,
    }));

  const hardestClassic =
    classicForPt.length > 0
      ? [...classicForPt].sort((a, b) => a.placement - b.placement)[0]
      : null;

  const hardestPlatformer =
    platformerForPt.length > 0
      ? [...platformerForPt].sort((a, b) => a.placement - b.placement)[0]
      : null;

  const sysRoleBadges = await prisma.badge.findMany({
    where: { systemKey: { in: ['ROLE_ADMIN', 'ROLE_MODERATOR', 'ROLE_SUPPORTER'] } },
  });
  const sysRoleMap = new Map(sysRoleBadges.map((b) => [b.systemKey!, b]));
  const existingKeys = new Set(user.userBadges.map((ub) => ub.badge.systemKey).filter(Boolean));

  const badges = user.userBadges
    .slice()
    .map((ub) => ({
      color: ub.badge.color || '#0ea5e9',
      icon: ub.badge.icon || 'star',
      sortOrder: ub.badge.sortOrder ?? 0,
    }));

  const isSuperAdmin = isSuperAdminUser(user);
  const isSupporter = Boolean(user.supporterUntil && new Date(user.supporterUntil) > new Date());
  const roleBadges = [];
  if (isSuperAdmin) {
    roleBadges.push({ color: '#ef4444', icon: 'Crown', sortOrder: 10000 });
  } else if (user.role === Role.ADMIN && !existingKeys.has('ROLE_ADMIN')) {
    const dbRole = sysRoleMap.get('ROLE_ADMIN');
    roleBadges.push({ color: dbRole?.color || '#ef4444', icon: dbRole?.icon || 'Shield', sortOrder: dbRole?.sortOrder ?? 160 });
  } else if (user.role === Role.MODERATOR && !existingKeys.has('ROLE_MODERATOR')) {
    const dbRole = sysRoleMap.get('ROLE_MODERATOR');
    roleBadges.push({ color: dbRole?.color || '#22c55e', icon: dbRole?.icon || 'ShieldCheck', sortOrder: dbRole?.sortOrder ?? 150 });
  }
  if (isSupporter && !existingKeys.has('ROLE_SUPPORTER')) {
    const dbRole = sysRoleMap.get('ROLE_SUPPORTER');
    roleBadges.push({ color: dbRole?.color || '#ec4899', icon: dbRole?.icon || 'Heart', sortOrder: dbRole?.sortOrder ?? 110 });
  }

  const allBadges = [...roleBadges, ...badges].sort((a, b) => b.sortOrder - a.sortOrder);
  const showBadgeRow = user.role !== Role.USER || allBadges.length > 0 || isSupporter;

  const pointLines: string[] = [];
  if (user.classicPt > 0) pointLines.push(`Classic: ${Math.floor(user.classicPt)} Pt`);
  if (user.platformerPt > 0) pointLines.push(`Platformer: ${Math.floor(user.platformerPt)} Pt`);
  if (user.creatorPoints > 0) pointLines.push(`Creator: ${Math.floor(user.creatorPoints)} CP`);

  const hardestLines: string[] = [];
  if (hardestClassic) hardestLines.push(`Classic Hardest: ${hardestClassic.name}`);
  if (hardestPlatformer) hardestLines.push(`Platformer Hardest: ${hardestPlatformer.name}`);

  // Query ranks matching Leaderboard 100%
  const { getPlayerLeaderboard, getCreatorLeaderboard } = await import('@/lib/leaderboard');
  const [classicLb, platformerLb, creatorLb] = await Promise.all([
    user.classicPt > 0.005 ? getPlayerLeaderboard('CLASSIC', 'ALL') : Promise.resolve([]),
    user.platformerPt > 0.005 ? getPlayerLeaderboard('PLATFORMER', 'ALL') : Promise.resolve([]),
    user.creatorPoints > 0.005 ? getCreatorLeaderboard() : Promise.resolve([]),
  ]);
  const cIdx = classicLb.findIndex((e: any) => e.id === user.id);
  const pIdx = platformerLb.findIndex((e: any) => e.id === user.id);
  const crIdx = creatorLb.findIndex((e: any) => e.id === user.id);
  const rankClassic = cIdx >= 0 ? cIdx + 1 : null;
  const rankPlatformer = pIdx >= 0 ? pIdx + 1 : null;
  const rankCreator = crIdx >= 0 ? crIdx + 1 : null;

  const clan = user.clanMember?.clan;
  const clanTag = clan && !clan.isSuspended && clan.tag ? clan.tag : null;

  // Title: "[{clan.tag}] {username}" if clan exists, else "{username}"
  const title = clanTag ? `[${clanTag}] ${user.username}` : user.username;

  // Description: "Classic: #{rank classic} | Platformer: #{rank platformer} | Creator: #{rank creator}"
  // ONLY include items where points > 0!
  const rankParts: string[] = [];
  if (rankClassic !== null) rankParts.push(`Classic: #${rankClassic}`);
  if (rankPlatformer !== null) rankParts.push(`Platformer: #${rankPlatformer}`);
  if (rankCreator !== null) rankParts.push(`Creator: #${rankCreator}`);

  const description = rankParts.length > 0 ? rankParts.join(' | ') : (user.bio?.trim() || 'Hồ sơ người chơi GDVN');

  // Determine user's active theme color for Discord embed border
  let themeColor = '#2563eb';
  if (user.profileTheme === 'sakura') themeColor = '#b45309';
  else if (user.profileTheme === 'christmas') themeColor = '#2563eb';
  else if (user.profileTheme === 'lavender') themeColor = '#a855f7';
  else if (user.profileTheme === 'mint') themeColor = '#10b981';
  else if (user.profileTheme === 'peach') themeColor = '#f43f5e';
  else if (user.profileTheme === 'mono') themeColor = '#71717a';
  else if (user.profileTheme === 'custom') {
    const cfg = user.profileConfig as any;
    if (cfg?.customThemeColors?.[0]) themeColor = cfg.customThemeColors[0];
    else if (cfg?.customThemeColor) themeColor = cfg.customThemeColor;
  } else if (user.nameColor && user.nameColor.startsWith('#')) {
    themeColor = user.nameColor;
  }

  return {
    username: user.username,
    role: isSuperAdmin ? ('SUPER_ADMIN' as any) : user.role,
    avatarUrl: user.avatarUrl,
    coverUrl: user.coverUrl,
    classicPt: user.classicPt,
    platformerPt: user.platformerPt,
    creatorPoints: user.creatorPoints,
    supporterUntil: user.supporterUntil,
    badges: allBadges,
    hardestClassic,
    hardestPlatformer,
    pointLines,
    hardestLines,
    showBadgeRow,
    clanTag,
    rankClassic,
    rankPlatformer,
    rankCreator,
    themeColor,
    bio: user.bio,
    title,
    description,
  };
}

export function buildProfileEmbedDescription(data: ProfileEmbedData) {
  return data.description;
}
