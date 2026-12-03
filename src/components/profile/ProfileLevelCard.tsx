'use client';

import React from 'react';
import Link from 'next/link';
import { CheckCircle } from 'lucide-react';
import { DifficultyRatingIcon } from '@/components/DifficultyRatingIcon';
import { levelPath } from '@/lib/levelUrl';

export interface ProfileCardLevel {
  id: string;
  gdLevelId: number;
  name: string;
  creatorName?: string | null;
  mode: string;
  placement?: number | null;
  difficultyFace?: number | null;
  ratingType?: string | null;
  youtubeId?: string | null;
  minPercent?: number | null;
  isVN?: boolean;
  isChallenge?: boolean;
  hasLdm?: boolean;
  victorCount?: number;
}

export default function ProfileLevelCard({
  lvl,
  titlePrefix,
}: {
  lvl: ProfileCardLevel;
  titlePrefix?: string;
}) {
  const thumb = lvl.youtubeId
    ? `https://img.youtube.com/vi/${lvl.youtubeId}/hqdefault.jpg`
    : '/difficulties/EXTREME DEMON.png';

  const heading = titlePrefix
    ? `${titlePrefix}${lvl.name}${lvl.placement != null ? ` #${lvl.placement}` : ''}`
    : lvl.name;

  return (
    <div
      className="group relative rounded-2xl overflow-hidden shadow-xs hover:shadow-xl transition-all border ui-card flex flex-col h-48 justify-between"
      style={{ borderColor: 'var(--border-ui)' }}
    >
      <div
        className="absolute inset-0 bg-cover bg-center transition-transform duration-500 group-hover:scale-105"
        style={{ backgroundImage: `url(${thumb})`, filter: 'brightness(0.55)' }}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/40 to-transparent" />

      <Link href={levelPath(lvl)} className="relative p-4 flex flex-col h-full justify-between text-white z-10">
        <div className="flex justify-between items-start gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {lvl.placement != null && (
              <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-black/60 backdrop-blur-sm border border-white/20">
                #{lvl.placement}
              </span>
            )}
            {lvl.isVN && (
              <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-red-600/90 text-white backdrop-blur-sm border border-red-400/30">
                🇻🇳 VN
              </span>
            )}
            {lvl.hasLdm && (
              <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-sky-600/90 text-white backdrop-blur-sm border border-sky-400/30">
                LDM
              </span>
            )}
            {lvl.isChallenge && (
              <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-500/90 text-black backdrop-blur-sm border border-amber-300/40">
                Challenge
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <DifficultyRatingIcon
              difficultyFace={lvl.difficultyFace}
              ratingType={lvl.ratingType}
              className="w-6 h-6 drop-shadow-md"
            />
            {typeof lvl.victorCount === 'number' && (
              <span className="text-xs font-bold flex items-center gap-1 opacity-90 bg-black/50 backdrop-blur-sm px-2 py-0.5 rounded-md border border-white/10">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
                {lvl.victorCount}
              </span>
            )}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-black drop-shadow-lg truncate">{heading}</h2>
            <span className="text-[10px] uppercase font-bold tracking-wider opacity-75 shrink-0">{lvl.mode}</span>
          </div>
          <p className="text-xs opacity-80 truncate">
            by <span className="font-semibold">{lvl.creatorName || 'Unknown'}</span>
          </p>
        </div>
      </Link>
    </div>
  );
}
