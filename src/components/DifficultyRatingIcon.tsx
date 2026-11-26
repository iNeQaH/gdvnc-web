import { getDifficultyFaceUrl, getRatingIconUrl } from '@/lib/gdDifficulty';

export function DifficultyRatingIcon({
  difficultyFace,
  ratingType,
  className = 'w-6 h-6',
}: {
  difficultyFace?: number | null;
  ratingType?: string | null;
  className?: string;
}) {
  const normalized = String(ratingType || 'NONE').trim().toUpperCase();
  const isUnrated = normalized === 'NONE' || normalized === 'UNRATED' || !normalized;
  const face = getDifficultyFaceUrl(difficultyFace ?? 0);
  const rating = getRatingIconUrl(ratingType);

  return (
    <span className={`relative inline-block shrink-0 ${className}`}>
      {isUnrated && (
        <svg
          viewBox="0 0 32 32"
          aria-hidden="true"
          className="absolute inset-0 z-0 size-full pointer-events-none opacity-95"
        >
          <circle
            cx="16"
            cy="17.8"
            r="10.4"
            fill="rgba(239, 68, 68, 0.14)"
            stroke="#ef4444"
            strokeWidth="2.0"
          />
          <line
            x1="9"
            y1="24.8"
            x2="23"
            y2="10.8"
            stroke="#ef4444"
            strokeWidth="2.0"
            strokeLinecap="round"
          />
        </svg>
      )}
      {rating ? (
        <img src={rating} alt="" className="absolute inset-0 size-full object-contain" />
      ) : null}
      <img src={face} alt="" className="relative z-[1] size-full object-contain" />
    </span>
  );
}
