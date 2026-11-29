/**
 * ScoringEngine.ts
 * Ranked list: milder exponential so Top 1 is not a huge cliff above nearby ranks.
 * Off-list Insane Demon+ still scores, but on a separate steep decay so farming
 * national / unranked clears cannot overtake players with hard list levels.
 */

export const MAX_PP = 400;
export const MIN_PP = 20;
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

function getExpK(listSize: number): number {
  const effectiveSize = Math.max(LIST_SIZE, Math.round(listSize));
  return Math.log(MAX_PP / MIN_PP) / (effectiveSize - 1);
}

export const RANKED_DECAY = 0.95;
export const UNRANKED_DECAY = 0.7;
export const UNRANKED_MAX_COUNT = 15;
export const MIN_SCORING_DIFFICULTY_FACE = 10;
export const UNRANKED_MIN_PP = 1;
export const UNRANKED_EASY_DEMON_PP = 3;
export const UNRANKED_MEDIUM_DEMON_PP = 4;
export const UNRANKED_HARD_DEMON_PP = 5;
export const UNRANKED_INSANE_PP = 6;
export const UNRANKED_EXTREME_PP = 7;

/** Pointercrate: reaching the requirement awards 10% of the level's points. */
export const MIN_PROGRESS_SCORE_RATIO = 0.1;

export function unrankedBonusPp(difficultyFace: number | null | undefined): number {
  const face = difficultyFace ?? 0;
  if (face >= 14) return UNRANKED_EXTREME_PP; // 7 (Extreme Demon tối thiểu +7)
  if (face === 13) return UNRANKED_INSANE_PP;  // 6 (Insane Demon +6)
  if (face === 12) return UNRANKED_HARD_DEMON_PP; // 5 (Hard Demon +5)
  if (face === 11) return UNRANKED_MEDIUM_DEMON_PP; // 4 (Medium Demon +4)
  if (face === 10) return UNRANKED_EASY_DEMON_PP; // 3 (Easy Demon +3)
  if (face >= 8) return 2; // Insane non-demon (8-9 stars)
  return UNRANKED_MIN_PP; // 1 (các màn khác / unrated)
}

/**
 * Base Pt stored on a level.
 * Unrated non-challenge levels always receive 0 Pt.
 * Ranked placement always wins (placement 1..listSize gives 20..400 Pt).
 * Unranked rated levels scale by difficulty: Extreme 7, Insane 6, Hard 5, Medium 4, Easy 3.
 */
export function calculateLevelBasePp(
  placement: number | null | undefined,
  difficultyFace?: number | null,
  isChallenge = false,
  ratingType?: string | null,
  listSize: number = LIST_SIZE
): number {
  if (!isChallenge && ratingType !== undefined && !isRatedLevel(ratingType)) {
    return 0;
  }
  if (placement != null && placement >= 1) return calculateBasePp(placement, listSize);
  return unrankedBonusPp(difficultyFace);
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
 * At minPercent: 10% of basePp. At 100%: full basePp. Linear in between.
 * Levels with basePp <= 0 (e.g. unlinked LDM/stub levels) always award 0 points.
 */
export function awardedPpForProgress(
  progress: number | null | undefined,
  minPercent: number | null | undefined,
  basePp: number
): number {
  if (!Number.isFinite(basePp) || basePp <= 0) return 0;
  const p = progress ?? 0;
  const req = normalizeMinPercent(minPercent, 100);
  if (p < req) return 0;
  const effectiveBasePp = Math.max(UNRANKED_MIN_PP, basePp);
  if (p >= 100 || req >= 100) return Number(effectiveBasePp.toFixed(2));
  const t = (p - req) / (100 - req);
  const ratio = MIN_PROGRESS_SCORE_RATIO + (1 - MIN_PROGRESS_SCORE_RATIO) * t;
  return Number(Math.max(UNRANKED_MIN_PP, effectiveBasePp * ratio).toFixed(2));
}

/**
 * Base Pt for a ranked list level.
 * P(x) = MIN_PP * exp(k * (effectiveSize - x))
 */
export function calculateBasePp(
  placement: number | null | undefined,
  listSize: number = LIST_SIZE
): number {
  if (placement == null || placement < 1) return 0;
  const effectiveSize = Math.max(LIST_SIZE, Math.round(listSize));
  if (placement > effectiveSize) return MIN_PP;

  const pp = MIN_PP * Math.exp(getExpK(effectiveSize) * (effectiveSize - placement));
  return Number(pp.toFixed(2));
}

export function calculateTotalPp(basePps: number[], decay = RANKED_DECAY): number {
  if (!basePps || basePps.length === 0) return 0;

  const sorted = [...basePps].sort((a, b) => b - a);
  let total = 0;
  for (let i = 0; i < sorted.length; i++) {
    total += sorted[i] * Math.pow(decay, i);
  }
  return Number(total.toFixed(2));
}

export function calculatePlayerPp(rankedPps: number[], unrankedPps: number[] = []): number {
  const ranked = calculateTotalPp(rankedPps, RANKED_DECAY);
  const unranked = calculateTotalPp(unrankedPps.slice(0, UNRANKED_MAX_COUNT), UNRANKED_DECAY);
  return Number((ranked + unranked).toFixed(2));
}

export interface PpBreakdownItem {
  placement: number;
  levelName: string;
  basePp: number;
  weightPercent: number;
  weightedPp: number;
  rankInProfile: number;
}

type BreakdownLevel = {
  awardedPp?: number;
  basePp?: number;
  placement?: number | null;
  name?: string;
  recordId?: string;
};

function awardedOf(lvl: BreakdownLevel): number {
  return typeof lvl.awardedPp === 'number' ? lvl.awardedPp : Number(lvl.basePp || 0);
}

function weighPool(levels: BreakdownLevel[], decay: number, cap: number, rankOffset: number) {
  const sorted = [...levels].sort((a, b) => awardedOf(b) - awardedOf(a));
  const counted = sorted.slice(0, cap);
  const overflow = sorted.slice(cap);
  const items = counted.map((lvl, index) => {
    const weight = Math.pow(decay, index);
    const awardedPp = awardedOf(lvl);
    const weightedPp = Number((awardedPp * weight).toFixed(2));
    return {
      ...lvl,
      awardedPp,
      levelName: lvl.name,
      weightPercent: Number((weight * 100).toFixed(1)),
      weightedPp,
      rankInProfile: rankOffset + index + 1,
    };
  });
  const unused = overflow.map((lvl, index) => ({
    ...lvl,
    awardedPp: awardedOf(lvl),
    levelName: lvl.name,
    weightPercent: 0,
    weightedPp: 0,
    rankInProfile: rankOffset + counted.length + index + 1,
  }));
  const totalPp = items.reduce((sum, item) => sum + item.weightedPp, 0);
  return { items: [...items, ...unused], totalPp };
}

export function getWeightedPpBreakdown(levels: BreakdownLevel[]): {
  totalPp: number;
  items: Array<BreakdownLevel & {
    awardedPp: number;
    levelName: string | undefined;
    weightPercent: number;
    weightedPp: number;
    rankInProfile: number;
  }>;
} {
  const scoring = levels.filter((lvl) => awardedOf(lvl) > 0);
  const ranked = scoring.filter((lvl) => lvl.placement != null);
  const unranked = scoring.filter((lvl) => lvl.placement == null);

  const rankedWeigh = weighPool(ranked, RANKED_DECAY, ranked.length, 0);
  const unrankedWeigh = weighPool(unranked, UNRANKED_DECAY, UNRANKED_MAX_COUNT, rankedWeigh.items.length);
  const totalPp = Number((rankedWeigh.totalPp + unrankedWeigh.totalPp).toFixed(2));

  return {
    totalPp,
    items: [...rankedWeigh.items, ...unrankedWeigh.items],
  };
}
