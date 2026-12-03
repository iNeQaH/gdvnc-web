'use client';

import React, { useMemo, useState } from 'react';
import { Star, Gamepad2, Crosshair, Wrench, Moon, Check, Flame } from 'lucide-react';
import type { ChartPoint, ProfileChartMode } from '@/lib/statSnapshots';

const MODES: Array<{
  id: ProfileChartMode;
  label: string;
  isPt: boolean;
}> = [
  { id: 'CLASSIC', label: 'Classic', isPt: true },
  { id: 'PLATFORMER', label: 'Platformer', isPt: true },
  { id: 'CHALLENGE', label: 'Challenge', isPt: true },
  { id: 'CREATOR', label: 'Creator', isPt: false },
  { id: 'STARS', label: 'Star', isPt: false },
  { id: 'MOONS', label: 'Moon', isPt: false },
  { id: 'DEMONS', label: 'Demon', isPt: false },
  { id: 'ACTIVITY', label: 'Hoạt động', isPt: false },
];

function ModeIcon({ mode, className = 'w-3.5 h-3.5' }: { mode: ProfileChartMode; className?: string }) {
  switch (mode) {
    case 'CLASSIC':
      return <Star className={`${className} fill-current`} />;
    case 'PLATFORMER':
      return <Gamepad2 className={className} />;
    case 'CHALLENGE':
      return <Crosshair className={className} />;
    case 'CREATOR':
      return <Wrench className={className} />;
    case 'STARS':
      return <Star className={`${className} text-amber-400 fill-amber-400`} />;
    case 'MOONS':
      return <Moon className={`${className} text-sky-400 fill-sky-400`} />;
    case 'DEMONS':
      return <img src="/difficulties/EXTREME DEMON.png" alt="Demon" className={`${className} object-contain shrink-0 inline-block`} />;
    case 'ACTIVITY':
      return <Flame className={`${className} text-fuchsia-500`} />;
  }
}

interface ProfileStatsChartBoxProps {
  username: string;
  canEdit: boolean;
  defaultMode: ProfileChartMode;
  onDefaultModeSaved: (mode: ProfileChartMode) => void;
  chartHistory: Partial<Record<ProfileChartMode, ChartPoint[]>>;
  serverTotals?: Partial<Record<ProfileChartMode, number>>;
  currentStats: Record<ProfileChartMode, { value: number; rank: number | null }>;
  saveDefaultUrl?: string;
  saveDefaultPayloadKey?: string;
}

export default function ProfileStatsChartBox({
  username,
  canEdit,
  defaultMode,
  onDefaultModeSaved,
  chartHistory,
  serverTotals,
  currentStats,
  saveDefaultUrl,
  saveDefaultPayloadKey,
}: ProfileStatsChartBoxProps) {
  const [activeMode, setActiveMode] = useState<ProfileChartMode>(defaultMode || 'CLASSIC');
  const [savingDefault, setSavingDefault] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const modeMeta = MODES.find((m) => m.id === activeMode) || MODES[0];
  const stat = currentStats[activeMode] || { value: 0, rank: null };
  const rawSeries = chartHistory[activeMode] || [];

  const series = useMemo(() => {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const today = vnNow.toISOString().slice(0, 10);
    const base =
      rawSeries.length > 0
        ? [...rawSeries].sort((a, b) => a.date.localeCompare(b.date))
        : [{ date: today, value: stat.value, rank: stat.rank }];

    // Always prepend 1 baseline day (value: 0, rank: null) before the first recorded day
    const dToday = new Date(`${today}T00:00:00Z`);
    const minStartStr = new Date(dToday.getTime() - 90 * 24 * 3600 * 1000).toISOString().slice(0, 10);
    const firstDate = base[0].date;
    if (firstDate > minStartStr) {
      const dFirst = new Date(`${firstDate}T00:00:00Z`);
      const prevDayStr = new Date(dFirst.getTime() - 24 * 3600 * 1000).toISOString().slice(0, 10);
      return [{ date: prevDayStr, value: 0, rank: null }, ...base];
    }
    return base;
  }, [rawSeries, stat.value, stat.rank]);

  // Growing X-axis window: starts from earliest available date (at most 90 days ago) up to today
  const dateWindow = useMemo(() => {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayStr = vnNow.toISOString().slice(0, 10);
    const firstStr = series[0]?.date || todayStr;
    const lastStr = series[series.length - 1]?.date || todayStr;
    const endDate = lastStr > todayStr ? lastStr : todayStr;
    const dEnd = new Date(`${endDate}T00:00:00Z`);
    const minStart = new Date(dEnd.getTime() - 90 * 24 * 3600 * 1000);
    const minStartStr = minStart.toISOString().slice(0, 10);
    const startDate = firstStr > minStartStr ? (firstStr <= endDate ? firstStr : endDate) : minStartStr;
    const dStart = new Date(`${startDate}T00:00:00Z`);
    return {
      startDate,
      endDate,
      startMs: dStart.getTime(),
      endMs: dEnd.getTime(),
      isSingleDay: startDate === endDate,
    };
  }, [series]);

  // Y-axis: lowest rank of the server at bottom (0%), Top #1 at top (100%)
  const worstRank = useMemo(() => {
    const serverTotal = Math.max(serverTotals?.[activeMode] || 100, 2);
    const maxPointRank = Math.max(
      ...series.map((p) => (p.rank != null && p.rank > 0 ? p.rank : serverTotal)),
      stat.rank != null && stat.rank > 0 ? stat.rank : serverTotal
    );
    return Math.max(serverTotal, maxPointRank, 2);
  }, [series, stat.rank, serverTotals, activeMode]);

  const hasValidRank = useMemo(() => {
    if (stat.rank != null && stat.rank >= 1) return true;
    return series.some((p) => p.rank != null && p.rank >= 1);
  }, [series, stat.rank]);

  const personalBestRank = useMemo(() => {
    const validRanks = [
      ...series.map((p) => p.rank),
      stat.rank,
    ].filter((r): r is number => r != null && r >= 1);
    if (validRanks.length === 0) return 1;
    const minR = Math.min(...validRanks);
    return Math.min(minR, worstRank);
  }, [series, stat.rank, worstRank]);

  const scaleTopRank = 1;

  const W = 1000;
  const H = 220;
  const PAD_Y = 10;
  const plotH = H - PAD_Y * 2;

  const coords = useMemo(() => {
    const spanMs = Math.max(dateWindow.endMs - dateWindow.startMs, 1);
    const spanRank = Math.max(worstRank - scaleTopRank, 1);
    return series.map((p) => {
      const pMs = Date.parse(`${p.date}T00:00:00Z`);
      const xRatio = dateWindow.isSingleDay
        ? 0.5
        : Number.isFinite(pMs)
        ? Math.max(0, Math.min(1, (pMs - dateWindow.startMs) / spanMs))
        : 1;
      const x = xRatio * W;
      const effectiveRank = p.rank != null && p.rank >= 1 ? p.rank : worstRank;
      const yRatio = Math.max(0, Math.min(1, (worstRank - effectiveRank) / spanRank));
      const y = PAD_Y + plotH * (1 - yRatio);
      return {
        ...p,
        x,
        y,
        xPct: xRatio * 100,
        yPct: (y / H) * 100,
        effectiveRank,
      };
    });
  }, [series, dateWindow, worstRank, plotH]);

  const linePath = coords.length >= 2
    ? coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ')
    : '';
  const areaPath =
    coords.length >= 2
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(PAD_Y + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(PAD_Y + plotH).toFixed(1)} Z`
      : '';

  const handleSetDefault = async () => {
    if (!canEdit || savingDefault) return;
    setSavingDefault(true);
    try {
      const targetUrl = saveDefaultUrl || `/api/profile/${encodeURIComponent(username)}`;
      const payloadKey = saveDefaultPayloadKey || 'defaultProfileMode';
      const res = await fetch(targetUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [payloadKey]: activeMode }),
      });
      if (res.ok) {
        onDefaultModeSaved(activeMode);
      }
    } finally {
      setSavingDefault(false);
    }
  };

  const formattedVal = modeMeta.isPt
    ? `${Number(stat.value || 0).toFixed(2)} Pt`
    : Math.round(stat.value || 0).toLocaleString('en-US');

  const firstDate = dateWindow.startDate;
  const lastDate = dateWindow.endDate;
  const hoveredPoint = hoveredIdx != null ? coords[hoveredIdx] : null;
  const midRank = Math.max(scaleTopRank, Math.round((scaleTopRank + worstRank) / 2));

  const pickNearestByClientX = (el: HTMLDivElement, clientX: number) => {
    if (coords.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i].xPct - pct);
      if (dist < bestDist) {
        bestDist = dist;
        nearestIdx = i;
      }
    }
    setHoveredIdx(nearestIdx);
  };

  return (
    <div className="ui-card p-4 sm:p-5 space-y-4">
      {/* Mode Tabs (4+4 grid on mobile, flex-wrap on sm+) + Set Default Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5">
          {MODES.map((m) => {
            const active = m.id === activeMode;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setActiveMode(m.id);
                  setHoveredIdx(null);
                }}
                className="px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center justify-center sm:justify-start gap-1 sm:gap-1.5 border transition-all cursor-pointer truncate"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                  color: active ? 'var(--accent-fg)' : 'var(--text-dim)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-ui)',
                }}
              >
                <ModeIcon mode={m.id} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>

        {canEdit && activeMode !== defaultMode && (
          <button
            type="button"
            disabled={savingDefault}
            onClick={handleSetDefault}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer hover:opacity-90 flex items-center justify-center gap-1.5 disabled:opacity-50 shrink-0"
            style={{
              backgroundColor: 'var(--accent-bg)',
              color: 'var(--accent-text)',
              borderColor: 'var(--accent)',
            }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              Đặt <strong className="font-black">{modeMeta.label}</strong> làm mặc định
            </span>
          </button>
        )}
      </div>

      {/* Rank Chart with crisp HTML Y-axis & X-axis labels */}
      <div className="space-y-1.5">
        <div className="flex items-stretch gap-2 sm:gap-3">
          {/* HTML Y-axis labels (never stretched on mobile) */}
          <div className="w-11 sm:w-14 shrink-0 flex flex-col justify-between py-1 text-right text-[11px] sm:text-xs font-bold tabular-nums ui-dim select-none">
            <span>#{scaleTopRank}</span>
            <span>#{midRank}</span>
            <span>#{worstRank}</span>
          </div>

          {/* Plot Area */}
          <div
            className="relative flex-1 h-48 sm:h-60 cursor-crosshair select-none touch-pan-y"
            onMouseMove={(e) => pickNearestByClientX(e.currentTarget, e.clientX)}
            onMouseLeave={() => setHoveredIdx(null)}
            onTouchStart={(e) => {
              if (e.touches[0]) pickNearestByClientX(e.currentTarget, e.touches[0].clientX);
            }}
            onTouchMove={(e) => {
              if (e.touches[0]) pickNearestByClientX(e.currentTarget, e.touches[0].clientX);
            }}
          >
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              className="w-full h-full block overflow-visible"
            >
              <defs>
                <linearGradient id={`gdvn-chart-fill-${activeMode}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
                </linearGradient>
              </defs>

              {/* Horizontal gridlines */}
              {[0, 0.5, 1].map((frac) => {
                const y = PAD_Y + plotH * (1 - frac);
                return (
                  <line
                    key={frac}
                    x1={0}
                    y1={y}
                    x2={W}
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray={frac === 0 ? undefined : '4 4'}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}

              {/* Area & Line */}
              {areaPath && <path d={areaPath} fill={`url(#gdvn-chart-fill-${activeMode})`} />}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}

              {/* Vertical crosshair cursor */}
              {hoveredPoint && (
                <line
                  x1={hoveredPoint.x}
                  y1={PAD_Y}
                  x2={hoveredPoint.x}
                  y2={H - PAD_Y}
                  stroke="var(--accent)"
                  strokeOpacity={0.65}
                  strokeWidth={1.5}
                  strokeDasharray="4 3"
                  vectorEffect="non-scaling-stroke"
                  className="pointer-events-none"
                />
              )}
            </svg>

            {/* HTML circular dots (always round on all aspect ratios) */}
            {coords.map((c, idx) => {
              const isHovered = hoveredIdx === idx;
              return (
                <span
                  key={`${c.date}-${idx}`}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-100"
                  style={{
                    left: `${c.xPct}%`,
                    top: `${c.yPct}%`,
                    width: isHovered ? 11 : 7,
                    height: isHovered ? 11 : 7,
                    backgroundColor: 'var(--accent)',
                    border: '2px solid var(--bg-card)',
                  }}
                />
              );
            })}

            {hoveredPoint && (
              <div
                className="absolute top-1.5 right-2 px-3 py-1.5 rounded-xl border text-xs shadow-lg pointer-events-none z-10"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
              >
                <div className="font-bold ui-title">{hoveredPoint.date}</div>
                <div className="ui-dim font-semibold">
                  {hoveredPoint.rank != null ? `#${hoveredPoint.rank}` : 'Unranked'} •{' '}
                  {modeMeta.isPt ? `${hoveredPoint.value.toFixed(2)} Pt` : Math.round(hoveredPoint.value).toLocaleString('en-US')}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* HTML X-axis date labels */}
        <div className="pl-13 sm:pl-17 flex items-center justify-between text-[11px] sm:text-xs font-semibold tabular-nums ui-dim select-none">
          {dateWindow.isSingleDay ? (
            <span className="mx-auto">{lastDate}</span>
          ) : (
            <>
              <span>{firstDate}</span>
              <span>{lastDate}</span>
            </>
          )}
        </div>
      </div>

      {/* Bottom Summary Stats */}
      <div className="flex flex-wrap items-center gap-6 pt-3 border-t text-sm" style={{ borderColor: 'var(--border-subtle)' }}>
        <div
          className="relative group flex items-center gap-2 cursor-default"
          title={hasValidRank ? `Cao nhất: #${personalBestRank}` : undefined}
        >
          <span className="ui-dim font-bold text-xs uppercase tracking-wider">Thứ hạng:</span>
          <span className="font-black text-base" style={{ color: 'var(--accent)' }}>
            {stat.rank != null ? `#${stat.rank}` : '—'}
          </span>
          {hasValidRank && (
            <div
              className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150 absolute bottom-full left-0 mb-2 px-2.5 py-1 rounded-lg border text-xs font-bold whitespace-nowrap shadow-lg z-20"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
            >
              Cao nhất: <span style={{ color: 'var(--accent)' }}>#{personalBestRank}</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="ui-dim font-bold text-xs uppercase tracking-wider">Điểm:</span>
          <span className="font-black text-base ui-title inline-flex items-center gap-1.5">
            <span>{formattedVal}</span>
            {!modeMeta.isPt && <ModeIcon mode={activeMode} className="w-4 h-4" />}
          </span>
        </div>
      </div>
    </div>
  );
}
