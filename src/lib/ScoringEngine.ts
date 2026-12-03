/**
 * ScoringEngine.ts
 * Ranked list: milder exponential so Top 1 is not a huge cliff above nearby ranks.
 * Off-list Insane Demon+ still scores, but on a separate steep decay so farming
 * national / unranked clears cannot overtake players with hard list levels.
 */

export const MAX_PT = 5000;
export const MIN_PT = 0;
export const LIST_SIZE = 1000;

const RATED_TYPES = new Set([
  'RATE',
  'RATED',
  'FEATURE',
  'FEATURED',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
]);

export function isRatedLevel(ratingType?: string | null): boolean {
  if (!ratingType) return false;
  return RATED_TYPES.has(String(ratingType).trim().toUpperCase());
}

export const RANKED_DECAY = 1;
export const UNRANKED_DECAY = 1;
export const UNRANKED_MAX_COUNT = 10000;
export const MIN_SCORING_DIFFICULTY_FACE = 14;
export const UNRANKED_MIN_PT = 0;
export const UNRANKED_EASY_DEMON_PT = 0;
export const UNRANKED_MEDIUM_DEMON_PT = 0;
export const UNRANKED_HARD_DEMON_PT = 0;
export const UNRANKED_INSANE_PT = 0;
export const UNRANKED_EXTREME_PT = 0;

/** Pointercrate: reaching the requirement awards 10% of the level's points. */
export const MIN_PROGRESS_SCORE_RATIO = 0.1;

export function unrankedBonusPt(difficultyFace: number | null | undefined): number {
  const face = difficultyFace ?? 0;
  if (face >= MIN_SCORING_DIFFICULTY_FACE) return UNRANKED_EXTREME_PT;
  return 0;
}

/**
 * Base Pt stored on a level.
 * Unrated non-challenge levels always receive 0 Pt.
 * Ranked placement always wins (placement 1..listSize gives 20..400 Pt).
 * Unranked rated levels scale by difficulty: Extreme 7, Insane 6, Hard 5, Medium 4, Easy 3.
 */
export function calculateLevelBasePt(
  placement: number | null | undefined,
  difficultyFace?: number | null,
  isChallenge = false,
  ratingType?: string | null,
  listSize: number = LIST_SIZE
): number {
  if (!isChallenge && ratingType !== undefined && !isRatedLevel(ratingType)) {
    return 0;
  }
  if (placement != null && placement >= 1) return calculateBasePt(placement, listSize);
  return unrankedBonusPt(difficultyFace);
}

/**
 * Normalize minPercent to an integer in [1, 100], defaulting to 100 when empty/invalid.
 */
export function normalizeMinPercent(value: unknown, fallback = 100): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1 || n > 100) return fallback;
  return Math.round(n);
}

/**
 * Awards points for a classic record by progress.
 * At minPercent: 10% of basePt. At 100%: full basePt. Linear in between.
 * Levels with basePt <= 0 (e.g. unlinked LDM/stub levels) always award 0 points.
 */
export function awardedPtForProgress(
  progress: number | null | undefined,
  minPercent: number | null | undefined,
  basePt: number
): number {
  if (!Number.isFinite(basePt) || basePt <= 0) return 0;
  const p = progress ?? 0;
  const req = normalizeMinPercent(minPercent, 100);
  if (p < req) return 0;
  const effectiveBasePt = Math.max(UNRANKED_MIN_PT, basePt);
  if (p >= 100 || req >= 100) return Number(effectiveBasePt.toFixed(2));
  const t = (p - req) / (100 - req);
  const ratio = MIN_PROGRESS_SCORE_RATIO + (1 - MIN_PROGRESS_SCORE_RATIO) * t;
  return Number(Math.max(UNRANKED_MIN_PT, effectiveBasePt * ratio).toFixed(2));
}

/**
 * Base Pt for a ranked list level using the official AREDL formula:
 * b = (effectiveSize - 1) * 0.0005832492374192
 * a = 6000 * sqrt(b)
 * Pt(x) = max(0, round(a / sqrt((x - 1) / 50 + b) - 1000))
 */
export function calculateBasePt(
  placement: number | null | undefined,
  listSize: number = LIST_SIZE
): number {
  if (placement == null || placement < 1) return 0;
  const effectiveSize = Math.max(LIST_SIZE, Math.round(listSize));
  if (placement > effectiveSize) return 0;
  if (effectiveSize <= 1) return 500;

  const b = (effectiveSize - 1) * 0.0005832492374192;
  const a = 6000 * Math.sqrt(b);
  return Math.max(0, Math.round(a / Math.sqrt((placement - 1) / 50 + b) - 1000));
}

export const PROFILE_RANK_WEIGHT_TIERS = [
  { maxRank: 1, weight: 1.0 },
  { maxRank: 2, weight: 0.9 },
  { maxRank: 3, weight: 0.8 },
  { maxRank: 4, weight: 0.65 },
  { maxRank: 5, weight: 0.55 },
  { maxRank: 10, weight: 0.3 },
  { maxRank: 50, weight: 0.18 },
  { maxRank: 100, weight: 0.06 },
  { maxRank: 200, weight: 0.03 },
  { maxRank: 500, weight: 0.01 },
  { maxRank: Number.POSITIVE_INFINITY, weight: 0.005 },
] as const;

/**
 * Tiered weight multiplier for the z-th hardest level (1-based) on a player's profile.
 */
export function getProfileRankWeight(rank1Based: number): number {
  if (!Number.isFinite(rank1Based) || rank1Based < 1) return 0;
  for (const tier of PROFILE_RANK_WEIGHT_TIERS) {
    if (rank1Based <= tier.maxRank) return tier.weight;
  }
  return 0.005;
}

export function calculateTotalPt(basePts: number[], _decay = RANKED_DECAY): number {
  if (!basePts || basePts.length === 0) return 0;
  const sorted = basePts.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => b - a);
  let total = 0;
  for (let i = 0; i < sorted.length; i++) {
    total += sorted[i] * getProfileRankWeight(i + 1);
  }
  return Number(total.toFixed(2));
}

export function calculatePlayerPt(rankedPts: number[], unrankedPts: number[] = []): number {
  return calculateTotalPt([...(rankedPts || []), ...(unrankedPts || [])]);
}

export interface PtBreakdownItem {
  placement: number;
  levelName: string;
  basePt: number;
  weightPercent: number;
  weightedPt: number;
  rankInProfile: number;
}

type BreakdownLevel = {
  awardedPt?: number;
  basePt?: number;
  placement?: number | null;
  name?: string;
  recordId?: string;
};

function awardedOf(lvl: BreakdownLevel): number {
  return typeof lvl.awardedPt === 'number' ? lvl.awardedPt : Number(lvl.basePt || 0);
}

function weighPool(levels: BreakdownLevel[], rankOffset: number) {
  const sorted = [...levels].sort((a, b) => {
    const diff = awardedOf(b) - awardedOf(a);
    if (diff !== 0) return diff;
    return (a.placement ?? Number.POSITIVE_INFINITY) - (b.placement ?? Number.POSITIVE_INFINITY);
  });
  let rawTotal = 0;
  const items = sorted.map((lvl, index) => {
    const rankInProfile = rankOffset + index + 1;
    const weight = getProfileRankWeight(rankInProfile);
    const awardedPt = awardedOf(lvl);
    const rawWeighted = awardedPt * weight;
    rawTotal += rawWeighted;
    return {
      ...lvl,
      awardedPt,
      levelName: lvl.name,
      weightPercent: Number((weight * 100).toFixed(1)),
      weightedPt: Number(rawWeighted.toFixed(2)),
      rankInProfile,
    };
  });
  return { items, rawTotal };
}

export function getWeightedPtBreakdown(levels: BreakdownLevel[]): {
  totalPt: number;
  items: Array<BreakdownLevel & {
    awardedPt: number;
    levelName: string | undefined;
    weightPercent: number;
    weightedPt: number;
    rankInProfile: number;
  }>;
} {
  const scoring = levels.filter((lvl) => awardedOf(lvl) > 0);
  const { items, rawTotal } = weighPool(scoring, 0);

  return {
    totalPt: Number(rawTotal.toFixed(2)),
    items,
  };
}
