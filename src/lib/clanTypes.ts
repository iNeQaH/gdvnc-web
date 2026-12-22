export const CLAN_FREEZE_WEEKS = 3;
export const CLAN_DELETE_WEEKS = 6;
export const SP_COIN_ACTIVITY_VALUE = 100;

export const CLAN_TIER_CONFIG = {
  TIER_1: { minActivity: 0, minSpEquivalent: 0, hasGradient: false, name: 'Tier 1' },
  TIER_2: { minActivity: 500, minSpEquivalent: 5, hasGradient: true, name: 'Tier 2' },
  TIER_3: { minActivity: 2000, minSpEquivalent: 20, hasGradient: true, name: 'Tier 3' },
  TIER_4: { minActivity: 5000, minSpEquivalent: 50, hasGradient: true, name: 'Tier 4' },
} as const;

/**
 * Tính số điểm SP Coin của người dùng dựa trên thời hạn Supporter còn lại và các gói SP Coin đang có hiệu lực.
 * Mỗi chu kỳ 30 ngày Supporter tương đương 1 điểm SP. Kèm theo số SP Coin thưởng/đổi mã (UserSpGrant).
 * Toàn bộ SP Coin tồn tại đồng thời với thời hạn Supporter của người dùng, duy trì cố định cho tới khi hết hạn Supporter.
 */
export function calculateUserSp(
  user?: {
    supporterUntil?: Date | string | null;
    spGrants?: Array<{ amount: number; expiresAt?: Date | string }> | null;
  } | null
): number {
  if (!user?.supporterUntil) return 0;
  const target = new Date(user.supporterUntil).getTime();
  const now = Date.now();
  const diff = target - now;
  if (diff <= 0) {
    return 0;
  }

  const baseSp = Math.max(1, Math.ceil(diff / (30 * 24 * 60 * 60 * 1000)));

  let bonusSp = 0;
  if (user?.spGrants && Array.isArray(user.spGrants)) {
    for (const grant of user.spGrants) {
      bonusSp += Number(grant.amount) || 0;
    }
  }

  return Math.max(0, baseSp + bonusSp);
}

/**
 * Quy đổi tổng điểm xét Tier của Clan: Điểm hoạt động tích lũy + (SP Coin đóng góp * 100).
 * 1 SP Coin = 100 Điểm hoạt động (5 SP = Tier 2, 20 SP = Tier 3, 50 SP = Tier 4).
 */
export function computeClanEffectivePoints(totalActivityPoints: number, totalSp: number = 0): number {
  const act = Math.max(0, Number(totalActivityPoints) || 0);
  const sp = Math.max(0, Number(totalSp) || 0);
  return act + sp * SP_COIN_ACTIVITY_VALUE;
}

/**
 * Xác định cấp bậc Tier của Clan theo tổng điểm xét Tier (Điểm hoạt động tích lũy + SP * 100).
 * Clan không bị giới hạn số lượng thành viên.
 */
export function getClanTier(effectivePoints: number) {
  const pts = Math.max(0, Number(effectivePoints) || 0);
  if (pts >= CLAN_TIER_CONFIG.TIER_4.minActivity) {
    return {
      tier: 4,
      name: CLAN_TIER_CONFIG.TIER_4.name,
      hasGradient: CLAN_TIER_CONFIG.TIER_4.hasGradient,
      isSufficient: true,
    };
  }
  if (pts >= CLAN_TIER_CONFIG.TIER_3.minActivity) {
    return {
      tier: 3,
      name: CLAN_TIER_CONFIG.TIER_3.name,
      hasGradient: CLAN_TIER_CONFIG.TIER_3.hasGradient,
      isSufficient: true,
    };
  }
  if (pts >= CLAN_TIER_CONFIG.TIER_2.minActivity) {
    return {
      tier: 2,
      name: CLAN_TIER_CONFIG.TIER_2.name,
      hasGradient: CLAN_TIER_CONFIG.TIER_2.hasGradient,
      isSufficient: true,
    };
  }
  return {
    tier: 1,
    name: CLAN_TIER_CONFIG.TIER_1.name,
    hasGradient: CLAN_TIER_CONFIG.TIER_1.hasGradient,
    isSufficient: true,
  };
}
