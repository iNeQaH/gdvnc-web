import prisma from '@/lib/prisma';
import { getVnWeekString } from '@/lib/activityPoints';
import {
  CLAN_DELETE_WEEKS,
  CLAN_FREEZE_WEEKS,
  CLAN_TIER_CONFIG,
  DEFAULT_CLAN_MAX_MEMBERS,
  getClanTier,
} from '@/lib/clanTypes';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export {
  CLAN_DELETE_WEEKS,
  CLAN_FREEZE_WEEKS,
  CLAN_TIER_CONFIG,
  DEFAULT_CLAN_MAX_MEMBERS,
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
 * Trả về cấp bậc Tier (1, 2, 3, 4) từ dữ liệu Clan.
 */
export function getClanTierFromClan(clan: any): number {
  if (!clan) return 1;
  if (typeof clan.tier === 'number') return clan.tier;
  const currentWeekPoints = Array.isArray(clan.members)
    ? computeClanCurrentWeekActivity(clan.members)
    : 0;
  const totalActivity = (Number(clan.totalActivityPoints) || 0) + currentWeekPoints;
  if (totalActivity > 0) {
    return getClanTier(totalActivity).tier;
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
 * Đồng bộ trạng thái hoạt động, đóng băng (3 tuần 0 điểm) / tự động mở băng khi có điểm hoạt động trở lại,
 * tính Tier từ tổng điểm hoạt động tích lũy và làm sạch đặc quyền giao diện theo Tier.
 */
export async function syncAndGetClanStatus(clanId: string) {
  const clan = await prisma.clan.findUnique({
    where: { id: clanId },
    include: {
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

  const currentWeekVn = getVnWeekString();
  const currentWeekActivity = computeClanCurrentWeekActivity(clan.members, currentWeekVn);
  const bankedActivityPoints = clan.totalActivityPoints || 0;
  const totalActivityPoints = bankedActivityPoints + currentWeekActivity;

  let isSuspended = Boolean(clan.isSuspended);
  let inactiveWeeks = clan.inactiveWeeks || 0;

  // Nếu Clan đang bị đóng băng nhưng có điểm hoạt động > 0 trở lại -> tự động mở băng và reset bộ đếm tuần
  if (isSuspended && currentWeekActivity > 0) {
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
  }

  const tierInfo = getClanTier(totalActivityPoints);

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
    activityPoints: currentWeekActivity,
    bankedActivityPoints,
    totalActivityPoints,
    tier: tierInfo.tier,
    tierName: tierInfo.name,
    maxMembers: DEFAULT_CLAN_MAX_MEMBERS,
    hasGradient: tierInfo.hasGradient,
    isSufficient: !isSuspended,
    isSuspended,
    isFrozen: isSuspended,
    inactiveWeeks,
    weeksUntilDeletion: Math.max(0, CLAN_DELETE_WEEKS - inactiveWeeks),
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
