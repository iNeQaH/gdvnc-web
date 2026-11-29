/**
 * ScoringEngine.ts
 * Ranked list: milder exponential so Top 1 is not a huge cliff above nearby ranks.
 * Off-list Insane Demon+ still scores, but on a separate steep decay so farming
 * national / unranked clears cannot overtake players with hard list levels.
 */

export const MAX_PT = 400;
export const MIN_PT = 1;
export const LIST_SIZE = 1000;
export const MAIN_LIST_END = 75;
export const EXTENDED_LIST_END = 150;
export const MAIN_LIST_END_PT = 180;
export const EXTENDED_LIST_END_PT = 115;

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

export const RANKED_DECAY = 0.95;
export const UNRANKED_DECAY = 0.7;
export const UNRANKED_MAX_COUNT = 15;
export const MIN_SCORING_DIFFICULTY_FACE = 14;
export const UNRANKED_MIN_PT = 0;
export const UNRANKED_EASY_DEMON_PT = 0;
export const UNRANKED_MEDIUM_DEMON_PT = 0;
export const UNRANKED_HARD_DEMON_PT = 0;
export const UNRANKED_INSANE_PT = 0;
export const UNRANKED_EXTREME_PT = 1;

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
 * Base Pt for a ranked list level (Mẫu B):
 * - Top 1..75: concave quadratic from 400 down to 180 Pt
 * - Top 75..150: linear bridge from 180 down to 115 Pt
 * - Top 151..effectiveSize: steep concave decay (p=8) from 115 down to 1 Pt
 */
export function calculateBasePt(
  placement: number | null | undefined,
  listSize: number = LIST_SIZE
): number {
  if (placement == null || placement < 1) return 0;
  const effectiveSize = Math.max(LIST_SIZE, Math.round(listSize));
  if (placement >= effectiveSize) return MIN_PT;

  if (placement <= MAIN_LIST_END) {
    const s = (placement - 1) / (MAIN_LIST_END - 1);
    const pt = MAIN_LIST_END_PT + (MAX_PT - MAIN_LIST_END_PT) * Math.pow(1 - s, 2);
    return Number(pt.toFixed(2));
  }

  if (placement <= EXTENDED_LIST_END) {
    const s = (placement - MAIN_LIST_END) / (EXTENDED_LIST_END - MAIN_LIST_END);
    const pt = MAIN_LIST_END_PT + (EXTENDED_LIST_END_PT - MAIN_LIST_END_PT) * s;
    return Number(pt.toFixed(2));
  }

  const s = (placement - EXTENDED_LIST_END) / (effectiveSize - EXTENDED_LIST_END);
  const pt = MIN_PT + (EXTENDED_LIST_END_PT - MIN_PT) * Math.pow(1 - s, 8);
  return Number(pt.toFixed(2));
}

export function calculateTotalPt(basePts: number[], decay = RANKED_DECAY): number {
  if (!basePts || basePts.length === 0) return 0;

  const sorted = [...basePts].sort((a, b) => b - a);
  let total = 0;
  for (let i = 0; i < sorted.length; i++) {
    total += sorted[i] * Math.pow(decay, i);
  }
  return Number(total.toFixed(2));
}

export function calculatePlayerPt(rankedPts: number[], unrankedPts: number[] = []): number {
  const ranked = calculateTotalPt(rankedPts, RANKED_DECAY);
  const unranked = calculateTotalPt(unrankedPts.slice(0, UNRANKED_MAX_COUNT), UNRANKED_DECAY);
  return Number((ranked + unranked).toFixed(2));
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

function weighPool(levels: BreakdownLevel[], decay: number, cap: number, rankOffset: number) {
  const sorted = [...levels].sort((a, b) => awardedOf(b) - awardedOf(a));
  const counted = sorted.slice(0, cap);
  const overflow = sorted.slice(cap);
  const items = counted.map((lvl, index) => {
    const weight = Math.pow(decay, index);
    const awardedPt = awardedOf(lvl);
    const weightedPt = Number((awardedPt * weight).toFixed(2));
    return {
      ...lvl,
      awardedPt,
      levelName: lvl.name,
      weightPercent: Number((weight * 100).toFixed(1)),
      weightedPt,
      rankInProfile: rankOffset + index + 1,
    };
  });
  const unused = overflow.map((lvl, index) => ({
    ...lvl,
    awardedPt: awardedOf(lvl),
    levelName: lvl.name,
    weightPercent: 0,
    weightedPt: 0,
    rankInProfile: rankOffset + counted.length + index + 1,
  }));
  const totalPt = items.reduce((sum, item) => sum + item.weightedPt, 0);
  return { items: [...items, ...unused], totalPt };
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
  const ranked = scoring.filter((lvl) => lvl.placement != null);
  const unranked = scoring.filter((lvl) => lvl.placement == null);

  const rankedWeigh = weighPool(ranked, RANKED_DECAY, ranked.length, 0);
  const unrankedWeigh = weighPool(unranked, UNRANKED_DECAY, UNRANKED_MAX_COUNT, rankedWeigh.items.length);
  const totalPt = Number((rankedWeigh.totalPt + unrankedWeigh.totalPt).toFixed(2));

  return {
    totalPt,
    items: [...rankedWeigh.items, ...unrankedWeigh.items],
  };
}
