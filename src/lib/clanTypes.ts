export const DEFAULT_CLAN_MAX_MEMBERS = 100;
export const CLAN_FREEZE_WEEKS = 3;
export const CLAN_DELETE_WEEKS = 6;

export const CLAN_TIER_CONFIG = {
  TIER_1: { minActivity: 0, maxMembers: DEFAULT_CLAN_MAX_MEMBERS, hasGradient: false, name: 'Tier 1' },
  TIER_2: { minActivity: 500, maxMembers: DEFAULT_CLAN_MAX_MEMBERS, hasGradient: true, name: 'Tier 2' },
  TIER_3: { minActivity: 2000, maxMembers: DEFAULT_CLAN_MAX_MEMBERS, hasGradient: true, name: 'Tier 3' },
  TIER_4: { minActivity: 5000, maxMembers: DEFAULT_CLAN_MAX_MEMBERS, hasGradient: true, name: 'Tier 4' },
} as const;

/**
 * Xác định cấp bậc Tier và giới hạn của Clan theo tổng điểm hoạt động tích lũy.
 * Mọi Clan mặc định có sức chứa tối đa 100 thành viên, không phụ thuộc Tier.
 */
export function getClanTier(activityPoints: number) {
  const pts = Math.max(0, Number(activityPoints) || 0);
  if (pts >= CLAN_TIER_CONFIG.TIER_4.minActivity) {
    return {
      tier: 4,
      name: CLAN_TIER_CONFIG.TIER_4.name,
      maxMembers: DEFAULT_CLAN_MAX_MEMBERS,
      hasGradient: CLAN_TIER_CONFIG.TIER_4.hasGradient,
      isSufficient: true,
    };
  }
  if (pts >= CLAN_TIER_CONFIG.TIER_3.minActivity) {
    return {
      tier: 3,
      name: CLAN_TIER_CONFIG.TIER_3.name,
      maxMembers: DEFAULT_CLAN_MAX_MEMBERS,
      hasGradient: CLAN_TIER_CONFIG.TIER_3.hasGradient,
      isSufficient: true,
    };
  }
  if (pts >= CLAN_TIER_CONFIG.TIER_2.minActivity) {
    return {
      tier: 2,
      name: CLAN_TIER_CONFIG.TIER_2.name,
      maxMembers: DEFAULT_CLAN_MAX_MEMBERS,
      hasGradient: CLAN_TIER_CONFIG.TIER_2.hasGradient,
      isSufficient: true,
    };
  }
  return {
    tier: 1,
    name: CLAN_TIER_CONFIG.TIER_1.name,
    maxMembers: DEFAULT_CLAN_MAX_MEMBERS,
    hasGradient: CLAN_TIER_CONFIG.TIER_1.hasGradient,
    isSufficient: true,
  };
}
