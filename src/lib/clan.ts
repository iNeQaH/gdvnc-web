import prisma from '@/lib/prisma';
import { getVnWeekString } from '@/lib/activityPoints';
import {
  CLAN_DELETE_WEEKS,
  CLAN_FREEZE_WEEKS,
  CLAN_TIER_CONFIG,
  SP_COIN_ACTIVITY_VALUE,
  calculateUserSp,
  computeClanEffectivePoints,
  getClanTier,
} from '@/lib/clanTypes';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export {
  CLAN_DELETE_WEEKS,
  CLAN_FREEZE_WEEKS,
  CLAN_TIER_CONFIG,
  SP_COIN_ACTIVITY_VALUE,
  calculateUserSp,
  computeClanEffectivePoints,
  getClanTier,
};

/**
 * Tính điểm hoạt động tuần hiện tại của Clan (tổng Top 5 thành viên có điểm hoạt động cao nhất trong tuần).
 */
export function computeClanCurrentWeekActivity(
  members: Array<{ user?: { activityPoints?: number | null; activityDate?: string | null } | null }> = [],
  currentWeekVn: string = getVnWeekString()
): number {
  const scores: number[] = [];
  for (const m of members) {
    if (m.user && m.user.activityDate === currentWeekVn) {
      scores.push(m.user.activityPoints || 0);
    }
  }
  scores.sort((a, b) => b - a);
  return scores.slice(0, 5).reduce((sum, v) => sum + v, 0);
}

/**
 * Tính tổng SP Coin hợp lệ đang đóng góp trong Clan (clamp theo số SP tối đa hiện có của từng thành viên).
 */
export function computeClanTotalSp(
  contributions: Array<{ userId: string; spPledged: number; user?: any }> = [],
  memberUserIds?: Set<string>
): number {
  let totalSp = 0;
  for (const contrib of contributions || []) {
    if (memberUserIds && !memberUserIds.has(contrib.userId)) continue;
    const userMax = calculateUserSp(contrib.user);
    totalSp += Math.max(0, Math.min(contrib.spPledged, userMax));
  }
  return totalSp;
}

/**
 * Trả về cấp bậc Tier (1, 2, 3, 4) từ dữ liệu Clan.
 */
export function getClanTierFromClan(clan: any): number {
  if (!clan) return 1;
  if (typeof clan.tier === 'number') return clan.tier;
  const memberIds = Array.isArray(clan.members)
    ? new Set<string>(clan.members.map((m: any) => m.userId))
    : undefined;
  const currentWeekPoints = Array.isArray(clan.members)
    ? computeClanCurrentWeekActivity(clan.members)
    : 0;
  const totalActivity = (Number(clan.totalActivityPoints) || 0) + currentWeekPoints;
  const totalSp = Array.isArray(clan.contributions)
    ? computeClanTotalSp(clan.contributions, memberIds)
    : (Number(clan.totalSp) || 0);
  const effectivePoints = computeClanEffectivePoints(totalActivity, totalSp);
  if (effectivePoints > 0) {
    return getClanTier(effectivePoints).tier;
  }
  return clan.colorGradient ? 2 : 1;
}

/**
 * Định dạng và làm sạch dữ liệu clan cho user: nếu clan rơi xuống Tier < 2,
 * tự động loại bỏ colorGradient để tag trở về màu đơn sắc (solid color).
 */
export function sanitizeUserClan(clan: any) {
  if (!clan) return null;
  const tier = getClanTierFromClan(clan);
  const { contributions: _c, members: _m, ...rest } = clan;
  return {
    ...rest,
    tier,
    colorGradient: tier >= 2 ? (clan.colorGradient ?? null) : null,
  };
}

/**
 * Đồng bộ trạng thái hoạt động, SP Coin đóng góp, đóng băng / tự động mở băng,
 * tính Tier từ tổng điểm xét Tier (Điểm hoạt động tích lũy + SP Coin * 100) và làm sạch đặc quyền giao diện theo Tier.
 */
export async function syncAndGetClanStatus(clanId: string) {
  const clan = await prisma.clan.findUnique({
    where: { id: clanId },
    include: {
      contributions: {
        include: {
          user: {
            select: {
              id: true,
              username: true,
              supporterUntil: true,
              spGrants: { select: { id: true, amount: true, expiresAt: true } },
            },
          },
        },
      },
      members: {
        where: { user: { isBanned: false } },
        select: {
          userId: true,
          user: {
            select: {
              activityPoints: true,
              activityDate: true,
            },
          },
        },
      },
    },
  });

  if (!clan) return null;

  const memberUserIds = new Set(clan.members.map((m) => m.userId));

  // Đồng bộ và clamp SP Coin đóng góp theo thời hạn Supporter hiện tại
  let totalSp = 0;
  for (const contrib of clan.contributions) {
    if (!memberUserIds.has(contrib.userId)) {
      await prisma.clanSpContribution.deleteMany({
        where: { clanId: clan.id, userId: contrib.userId },
      });
      continue;
    }

    const userMaxSp = calculateUserSp(contrib.user);
    const validPledge = Math.min(contrib.spPledged, userMaxSp);

    if (contrib.spPledged !== validPledge) {
      if (validPledge <= 0) {
        await prisma.clanSpContribution.deleteMany({
          where: { clanId: clan.id, userId: contrib.userId },
        });
      } else {
        await prisma.clanSpContribution.update({
          where: { userId: contrib.userId },
          data: { spPledged: validPledge },
        });
      }
      contrib.spPledged = validPledge;
    }

    totalSp += Math.max(0, validPledge);
  }

  const currentWeekVn = getVnWeekString();
  const currentWeekActivity = computeClanCurrentWeekActivity(clan.members, currentWeekVn);
  const bankedActivityPoints = clan.totalActivityPoints || 0;
  const totalActivityPoints = bankedActivityPoints + currentWeekActivity;
  const spActivityEquivalent = totalSp * SP_COIN_ACTIVITY_VALUE;
  const effectiveTierPoints = computeClanEffectivePoints(totalActivityPoints, totalSp);
  const isProtectedBySp = totalSp >= 1;

  let isSuspended = Boolean(clan.isSuspended);
  let inactiveWeeks = clan.inactiveWeeks || 0;

  // Nếu Clan đang bị đóng băng nhưng có điểm hoạt động > 0 hoặc có SP Coin đóng góp >= 1 -> tự động mở băng
  if (isSuspended && (currentWeekActivity > 0 || isProtectedBySp)) {
    isSuspended = false;
    inactiveWeeks = 0;
    await prisma.clan.update({
      where: { id: clan.id },
      data: {
        isSuspended: false,
        inactiveWeeks: 0,
        gracePeriodUntil: null,
      },
    });
  } else if (isProtectedBySp && inactiveWeeks > 0) {
    inactiveWeeks = 0;
    await prisma.clan.update({
      where: { id: clan.id },
      data: {
        inactiveWeeks: 0,
      },
    });
  }

  const tierInfo = getClanTier(effectiveTierPoints);

  // Nếu dưới Tier 2: xóa sạch colorGradient và themeGradient để tag & theme trở về solid color
  if (tierInfo.tier < 2 && (clan.colorGradient || clan.themeGradient)) {
    await prisma.clan.update({
      where: { id: clanId },
      data: {
        colorGradient: null,
        themeGradient: null,
      },
    });
    clan.colorGradient = null;
    clan.themeGradient = null;
    bustPublicCache(CACHE_TAGS.leaderboard, CACHE_TAGS.highlights);
  }

  // Nếu dưới Tier 3: tắt hiệu ứng hào quang Glow và gỡ bỏ clanTheme (đặc quyền Tier 3+)
  if (tierInfo.tier < 3) {
    let needsTier3Reset = false;
    let nextThemeColor = clan.themeColor;
    let nextThemeGradient = clan.themeGradient;
    let nextClanTheme = clan.clanTheme;
    if (nextThemeColor && nextThemeColor.includes('/*glow:1')) {
      nextThemeColor = nextThemeColor.replace(/\/\*glow:1/g, '/*glow:0');
      needsTier3Reset = true;
    }
    if (nextThemeGradient && nextThemeGradient.includes('/*glow:1')) {
      nextThemeGradient = nextThemeGradient.replace(/\/\*glow:1/g, '/*glow:0');
      needsTier3Reset = true;
    }
    if (nextClanTheme) {
      nextClanTheme = null;
      needsTier3Reset = true;
    }
    if (needsTier3Reset) {
      await prisma.clan.update({
        where: { id: clanId },
        data: {
          themeColor: nextThemeColor,
          themeGradient: nextThemeGradient,
          clanTheme: nextClanTheme,
        },
      });
      clan.themeColor = nextThemeColor;
      clan.themeGradient = nextThemeGradient;
      clan.clanTheme = nextClanTheme;
    }
  }

  return {
    ...clan,
    colorGradient: tierInfo.tier >= 2 ? clan.colorGradient : null,
    themeGradient: tierInfo.tier >= 2 ? clan.themeGradient : null,
    clanTheme: tierInfo.tier >= 3 ? (clan.clanTheme ?? null) : null,
    totalSp,
    spActivityEquivalent,
    effectiveTierPoints,
    isProtectedBySp,
    activityPoints: currentWeekActivity,
    bankedActivityPoints,
    totalActivityPoints,
    tier: tierInfo.tier,
    tierName: tierInfo.name,
    hasGradient: tierInfo.hasGradient,
    isSufficient: !isSuspended,
    isSuspended,
    isFrozen: isSuspended,
    inactiveWeeks,
    weeksUntilDeletion: isProtectedBySp ? null : Math.max(0, CLAN_DELETE_WEEKS - inactiveWeeks),
    gracePeriodUntil: null,
    memberCount: clan.members.length,
  };
}

export async function syncAllClans() {
  const clans = await prisma.clan.findMany({ select: { id: true } });
  for (const c of clans) {
    await syncAndGetClanStatus(c.id);
  }
}
