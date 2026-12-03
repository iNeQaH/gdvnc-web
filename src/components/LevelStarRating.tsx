'use client';

import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { useToast } from '@/components/GlobalToast';

interface LevelStarRatingProps {
  levelId: string;
}

export default function LevelStarRating({ levelId }: LevelStarRatingProps) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [hoverScore, setHoverScore] = useState<number>(0);
  const [userScore, setUserScore] = useState<number | null>(null);
  const [average, setAverage] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/levels/${encodeURIComponent(levelId)}/rating`)
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.success) {
          setUserScore(data.userScore ?? null);
          setAverage(data.average ?? null);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [levelId]);

  const handleRate = async (score: number) => {
    if (submitting || userScore !== null) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/levels/${encodeURIComponent(levelId)}/rating`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ score }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        showToast(data?.error || 'Không thể gửi đánh giá.', 'error');
        return;
      }
      setUserScore(data.userScore ?? score);
      setAverage(data.average ?? score);
      showToast(`Đã đánh giá ${score}/10 sao!`, 'success');
    } catch {
      showToast('Lỗi kết nối khi gửi đánh giá.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const hasRated = userScore !== null;

  return (
    <div className="ui-card px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
      {hasRated ? (
        <>
          <span
            className="text-lg sm:text-xl font-black tabular-nums"
            style={{ color: 'var(--accent)' }}
          >
            {average != null ? Number(average.toFixed(1)) : userScore}
          </span>
          <div className="flex items-center gap-1.5 ml-auto" aria-label={`Điểm trung bình ${average ?? userScore}/10`}>
            {Array.from({ length: 10 }, (_, idx) => {
              const starIndex = idx + 1;
              const avgVal = average ?? userScore ?? 0;
              const fillRatio = Math.max(0, Math.min(1, avgVal - idx));
              return (
                <div key={starIndex} className="relative w-5 h-5 sm:w-6 sm:h-6 shrink-0">
                  <Star
                    className="w-full h-full"
                    style={{ color: 'var(--border-ui)' }}
                    strokeWidth={1.75}
                  />
                  {fillRatio > 0 && (
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ width: `${Math.round(fillRatio * 100)}%` }}
                    >
                      <Star
                        className="w-5 h-5 sm:w-6 sm:h-6 fill-current"
                        style={{ color: 'var(--accent)' }}
                        strokeWidth={1.75}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        <div
          className="flex items-center gap-1.5 ml-auto"
          onMouseLeave={() => setHoverScore(0)}
        >
          {Array.from({ length: 10 }, (_, idx) => {
            const starIndex = idx + 1;
            const active = starIndex <= hoverScore;
            return (
              <button
                key={starIndex}
                type="button"
                disabled={loading || submitting}
                onMouseEnter={() => setHoverScore(starIndex)}
                onClick={() => handleRate(starIndex)}
                title={`${starIndex}/10`}
                className="p-0.5 transition-transform hover:scale-115 active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <Star
                  className={`w-5 h-5 sm:w-6 sm:h-6 transition-colors ${active ? 'fill-current' : ''}`}
                  style={{ color: active ? 'var(--accent)' : 'var(--text-dim)' }}
                  strokeWidth={1.75}
                />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
