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
}

export default function ProfileStatsChartBox({
  username,
  canEdit,
  defaultMode,
  onDefaultModeSaved,
  chartHistory,
  serverTotals,
  currentStats,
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
    if (rawSeries.length >= 2) return rawSeries;
    if (rawSeries.length === 1) return [rawSeries[0]];
    return [{ date: today, value: stat.value, rank: stat.rank }];
  }, [rawSeries, stat.value, stat.rank]);

  const dateWindow = useMemo(() => {
    const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
    const todayStr = vnNow.toISOString().slice(0, 10);
    const lastStr = series[series.length - 1]?.date || todayStr;
    const endDate = lastStr > todayStr ? lastStr : todayStr;
    const dEnd = new Date(`${endDate}T00:00:00Z`);
    const dStart = new Date(dEnd.getTime() - 90 * 24 * 3600 * 1000);
    const startDate = dStart.toISOString().slice(0, 10);
    return {
      startDate,
      endDate,
      startMs: dStart.getTime(),
      endMs: dEnd.getTime(),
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
  const PAD_L = 44;
  const PAD_R = 14;
  const PAD_T = 16;
  const PAD_B = 28;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const coords = useMemo(() => {
    const spanMs = Math.max(dateWindow.endMs - dateWindow.startMs, 1);
    const spanRank = Math.max(worstRank - scaleTopRank, 1);
    return series.map((p) => {
      const pMs = Date.parse(`${p.date}T00:00:00Z`);
      const xRatio = Number.isFinite(pMs)
        ? Math.max(0, Math.min(1, (pMs - dateWindow.startMs) / spanMs))
        : 1;
      const x = PAD_L + xRatio * plotW;
      const effectiveRank = p.rank != null && p.rank >= 1 ? p.rank : worstRank;
      const yRatio = Math.max(0, Math.min(1, (worstRank - effectiveRank) / spanRank));
      const y = PAD_T + plotH * (1 - yRatio);
      return { ...p, x, y, effectiveRank };
    });
  }, [series, dateWindow, worstRank, plotW, plotH]);

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(PAD_T + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(PAD_T + plotH).toFixed(1)} Z`
      : '';

  const handleSetDefault = async () => {
    if (!canEdit || savingDefault) return;
    setSavingDefault(true);
    try {
      const res = await fetch(`/api/profile/${encodeURIComponent(username)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultProfileMode: activeMode }),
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

  const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (coords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = Math.max(PAD_L, Math.min(W - PAD_R, ((e.clientX - rect.left) / rect.width) * W));
    let nearestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i].x - svgX);
      if (dist < bestDist) {
        bestDist = dist;
        nearestIdx = i;
      }
    }
    setHoveredIdx(nearestIdx);
  };

  return (
    <div className="ui-card p-5 space-y-4">
      {/* Mode Tabs + Set Default Button */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-wrap items-center gap-1.5">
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
                className="px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                  color: active ? 'var(--accent-fg)' : 'var(--text-dim)',
                  borderColor: active ? 'var(--accent)' : 'var(--border-ui)',
                }}
              >
                <ModeIcon mode={m.id} className="w-3.5 h-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>

        {canEdit && activeMode !== defaultMode && (
          <button
            type="button"
            disabled={savingDefault}
            onClick={handleSetDefault}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer hover:opacity-90 flex items-center gap-1.5 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent-bg)',
              color: 'var(--accent-text)',
              borderColor: 'var(--accent)',
            }}
          >
            <Check className="w-3.5 h-3.5" />
            <span>
              Đặt <strong className="font-black">{modeMeta.label}</strong> làm hiển thị mặc định
            </span>
          </button>
        )}
      </div>

      {/* Full-width SVG Rank Chart */}
      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          onMouseMove={handleSvgMouseMove}
          onMouseLeave={() => setHoveredIdx(null)}
          className="w-full h-56 sm:h-64 overflow-visible select-none block cursor-crosshair"
        >
          <defs>
            <linearGradient id={`gdvn-chart-fill-${activeMode}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Y gridlines (bottom = worstRank, mid = midRank, top = #1) */}
          {[
            { frac: 0, label: `#${worstRank}` },
            { frac: 0.5, label: `#${midRank}` },
            { frac: 1, label: `#${scaleTopRank}` },
          ].map((tick) => {
            const y = PAD_T + plotH * (1 - tick.frac);
            return (
              <g key={tick.frac}>
                <line
                  x1={PAD_L}
                  y1={y}
                  x2={W - PAD_R}
                  y2={y}
                  stroke="var(--border-subtle)"
                  strokeDasharray={tick.frac === 0 ? undefined : '4 4'}
                  strokeWidth={1}
                />
                <text
                  x={PAD_L - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fontWeight="700"
                  fill="var(--text-dim)"
                >
                  {tick.label}
                </text>
              </g>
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
            />
          )}

          {/* X-axis labels */}
          <text x={PAD_L} y={H - 5} textAnchor="start" fontSize="11" fontWeight="600" fill="var(--text-dim)">
            {firstDate}
          </text>
          <text x={W - PAD_R} y={H - 5} textAnchor="end" fontSize="11" fontWeight="600" fill="var(--text-dim)">
            {lastDate}
          </text>

          {/* Vertical crosshair cursor */}
          {hoveredPoint && (
            <line
              x1={hoveredPoint.x}
              y1={PAD_T}
              x2={hoveredPoint.x}
              y2={H - PAD_B}
              stroke="var(--accent)"
              strokeOpacity={0.65}
              strokeWidth={1.5}
              strokeDasharray="4 3"
              className="pointer-events-none"
            />
          )}

          {/* Interactive points */}
          {coords.map((c, idx) => (
            <circle
              key={`${c.date}-${idx}`}
              cx={c.x}
              cy={c.y}
              r={hoveredIdx === idx ? 5.5 : 3.5}
              fill="var(--accent)"
              stroke="var(--bg-card)"
              strokeWidth={2}
              className="pointer-events-none"
            />
          ))}
        </svg>

        {hoveredPoint && (
          <div
            className="absolute top-2 right-3 px-3 py-1.5 rounded-xl border text-xs shadow-lg pointer-events-none"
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
