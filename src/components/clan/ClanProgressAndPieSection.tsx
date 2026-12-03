'use client';

import React, { useMemo, useState } from 'react';
import { Star, Gamepad2, Crosshair, Wrench, Moon, Goal, Flame, ArrowLeftRight } from 'lucide-react';
import type { ProfileChartMode } from '@/lib/statSnapshots';
import type { ClanModeStat, CompareClanItem } from '@/lib/clanStatSnapshots';

const PROGRESS_MODES: Array<{
  id: ProfileChartMode;
  label: string;
  color: string;
  isPt?: boolean;
}> = [
  { id: 'CLASSIC', label: 'Classic', color: '#22c55e', isPt: true },
  { id: 'PLATFORMER', label: 'Platformer', color: '#1d4ed8', isPt: true },
  { id: 'CHALLENGE', label: 'Challenge', color: '#f97316', isPt: true },
  { id: 'CREATOR', label: 'Creator', color: '#ffffff' },
  { id: 'STARS', label: 'Star', color: '#eab308' },
  { id: 'MOONS', label: 'Moon', color: '#38bdf8' },
  { id: 'DEMONS', label: 'Demon', color: '#ef4444' },
  { id: 'ACTIVITY', label: 'Hoạt động', color: '#d946ef' },
];

function ModeIcon({ mode, className = 'w-4 h-4' }: { mode: ProfileChartMode; className?: string }) {
  switch (mode) {
    case 'CLASSIC':
      return <Star className={`${className} fill-current text-green-500`} />;
    case 'PLATFORMER':
      return <Gamepad2 className={`${className} text-blue-700 dark:text-blue-500`} />;
    case 'CHALLENGE':
      return <Crosshair className={`${className} text-orange-500`} />;
    case 'CREATOR':
      return <Wrench className={`${className} text-zinc-400 dark:text-white`} />;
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

interface ClanProgressAndPieSectionProps {
  clanId: string;
  clanTag: string;
  currentStats: Record<ProfileChartMode, ClanModeStat>;
  top1Values: Partial<Record<ProfileChartMode, number>>;
  compareClans: CompareClanItem[];
  isEn?: boolean;
}

export default function ClanProgressAndPieSection({
  clanId,
  clanTag,
  currentStats,
  top1Values,
  compareClans,
  isEn = false,
}: ClanProgressAndPieSectionProps) {
  const [compareTargetId, setCompareTargetId] = useState<string>('TOP1');

  const otherClans = useMemo(
    () => (compareClans || []).filter((c) => c.id !== clanId),
    [compareClans, clanId]
  );

  const selectedClan = useMemo(
    () => (compareTargetId === 'TOP1' ? null : otherClans.find((c) => c.id === compareTargetId) || null),
    [compareTargetId, otherClans]
  );

  const items = PROGRESS_MODES.map((m) => {
    const val = Number(currentStats[m.id]?.value || 0);
    const rank = currentStats[m.id]?.rank ?? null;
    const targetVal = selectedClan
      ? Number(selectedClan.stats?.[m.id]?.value || 0)
      : Number(top1Values?.[m.id] || 0);
    const targetRank = selectedClan ? (selectedClan.stats?.[m.id]?.rank ?? null) : 1;

    let pct = 0;
    if (targetVal > 0 && val > 0) {
      pct = Math.min(100, (val / targetVal) * 100);
    } else if (selectedClan && val > 0 && targetVal <= 0) {
      pct = 100;
    }

    const isAhead = selectedClan ? val > targetVal : false;

    return {
      ...m,
      val,
      rank,
      targetVal,
      targetRank,
      pct,
      isAhead,
    };
  });

  // Pie slices always reflect Clan's own standing vs Top 1
  const pieItems = PROGRESS_MODES.map((m) => {
    const val = Number(currentStats[m.id]?.value || 0);
    const top1 = Number(top1Values?.[m.id] || 0);
    const pct = top1 > 0 && val > 0 ? Math.min(100, (val / top1) * 100) : 0;
    return { ...m, pct };
  });
  const sumPiePct = pieItems.reduce((acc, it) => acc + it.pct, 0);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let cumulativeRatio = 0;

  const slices = pieItems.map((it) => {
    const share = sumPiePct > 0 ? it.pct / sumPiePct : 0;
    const sharePct = share * 100;
    const dashLen = share * circumference;
    const dashOffset = -cumulativeRatio * circumference;
    cumulativeRatio += share;
    return {
      ...it,
      sharePct,
      dashLen,
      dashOffset,
    };
  });

  const formatVal = (v: number, isPt?: boolean) =>
    isPt ? `${Number(v || 0).toFixed(1)}` : Math.round(v || 0).toLocaleString('en-US');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-10 gap-5">
      {/* Box (70%): Tiến độ leo top & So sánh Clan */}
      <div className="lg:col-span-7 ui-card p-5 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="font-black text-sm sm:text-base ui-title flex items-center gap-2">
            <Goal className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{isEn ? 'Clan Top Progress' : 'Tiến độ leo top'}</span>
          </h3>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold ui-dim flex items-center gap-1">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isEn ? 'Compare:' : 'So sánh:'}</span>
            </span>
            <select
              value={compareTargetId}
              onChange={(e) => setCompareTargetId(e.target.value)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer max-w-[200px]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-ui)',
                color: 'var(--text-title)',
              }}
            >
              <option value="TOP1">{isEn ? 'Top #1 Clan (Default)' : 'Top #1 Clan (Mặc định)'}</option>
              {otherClans.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.tag}] {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 flex flex-col justify-center gap-3">
          {items.map((item) => (
            <div key={item.id} className="space-y-1">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <div className="w-6 flex items-center justify-center shrink-0" title={item.label}>
                  <ModeIcon mode={item.id} className="w-4 h-4" />
                </div>
                <div
                  className="flex-1 h-3.5 rounded-full overflow-hidden border"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${item.pct > 0 ? Math.max(item.pct, 1.5) : 0}%`,
                      backgroundColor: item.color,
                    }}
                  />
                </div>
                <span
                  className={`w-14 text-right text-xs font-black tabular-nums shrink-0 ${
                    item.isAhead ? 'text-emerald-500' : 'ui-title'
                  }`}
                >
                  {item.pct.toFixed(1)}%
                </span>
              </div>

              {selectedClan && (
                <div className="pl-8 sm:pl-9 pr-14 flex items-center justify-between text-[10px] sm:text-[11px] ui-dim font-semibold tabular-nums">
                  <span>
                    [{clanTag}] {item.rank ? `#${item.rank}` : '—'} ({formatVal(item.val, item.isPt)})
                  </span>
                  <span>
                    vs [{selectedClan.tag}] {item.targetRank ? `#${item.targetRank}` : '—'} ({formatVal(item.targetVal, item.isPt)})
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Box (30%): Biểu đồ tròn Clan */}
      <div className="lg:col-span-3 ui-card p-5 flex flex-col items-center justify-center gap-4">
        <div className="relative w-36 h-36 flex items-center justify-center">
          <svg viewBox="0 0 140 140" className="w-full h-full -rotate-90">
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="transparent"
              stroke="var(--bg-subtle)"
              strokeWidth="22"
            />
            {sumPiePct > 0 &&
              slices.map((s) =>
                s.dashLen > 0 ? (
                  <circle
                    key={s.id}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="transparent"
                    stroke={s.color}
                    strokeWidth="22"
                    strokeDasharray={`${s.dashLen} ${circumference}`}
                    strokeDashoffset={s.dashOffset}
                  />
                ) : null
              )}
          </svg>
          {sumPiePct <= 0 && (
            <span className="absolute text-[11px] font-bold ui-dim">0%</span>
          )}
        </div>

        <div className="w-full grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
          {slices.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0 border border-black/20"
                  style={{ backgroundColor: s.color }}
                />
                <span className="font-semibold ui-title truncate">{s.label}</span>
              </div>
              <span className="font-bold ui-dim tabular-nums shrink-0">{s.sharePct.toFixed(1)}%</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
