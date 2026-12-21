'use client';

import React from 'react';
import Link from 'next/link';
import {
  Star,
  Moon,
  Wrench,
  Gamepad2,
  User,
  Crosshair,
  Heart,
  Flame,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { levelPath } from '@/lib/levelUrl';
import { formatCp } from '@/lib/creatorPoints';

interface HighlightProps {
  highlights?: any;
  isLavender?: boolean;
  isDark?: boolean;
}

export function HomeTopStats({ highlights }: HighlightProps) {
  const pClassic = highlights?.topPlayer;
  const pPlat = highlights?.topPlatformerPlayer;
  const lvlFeature = highlights?.topFeaturedLevel;
  const lvlClassic = highlights?.topClassicLevel;
  const lvlChallenge = highlights?.topChallengeLevel;
  const pStar = highlights?.topStarPlayer;
  const pMoon = highlights?.topMoonPlayer;
  const pDemon = highlights?.topDemonPlayer;
  const clanActivity = highlights?.topActivityClan;
  const pWeekly = highlights?.topWeeklyPlayer;
  const creator = highlights?.topCreator;
  const supporter = highlights?.topSupporter;

  const cards = [
    // --- ROW 1: TOP COMPETITIVE & CORE LISTS ---
    {
      title: 'Top 1 Player Classic',
      icon: <User className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-amber-400/75 dark:border-amber-500/40 hover:border-amber-500',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
      hoverText: 'group-hover:text-amber-600 dark:group-hover:text-amber-300',
      detailClass: 'text-amber-800 dark:text-amber-200/90',
      name: pClassic?.displayName || pClassic?.username || '—',
      detail: pClassic ? `${Number(pClassic.classicPt || 0).toFixed(2)} Điểm số` : '—',
      href: pClassic?.username ? `/profile/${pClassic.username}` : '#',
    },
    {
      title: 'Top 1 Player Platformer',
      icon: <Gamepad2 className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-sky-400/75 dark:border-sky-500/40 hover:border-sky-500',
      badgeClass: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-500/20 dark:text-sky-300 dark:border-sky-500/40',
      hoverText: 'group-hover:text-sky-600 dark:group-hover:text-sky-300',
      detailClass: 'text-sky-800 dark:text-sky-200/90',
      name: pPlat?.displayName || pPlat?.username || '—',
      detail: pPlat ? `${Number(pPlat.platformerPt || 0).toFixed(2)} Điểm số` : '—',
      href: pPlat?.username ? `/profile/${pPlat.username}` : '#',
    },
    {
      title: 'Top 1 Classic List',
      icon: <Trophy className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-amber-400/75 dark:border-amber-500/40 hover:border-amber-500',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
      hoverText: 'group-hover:text-amber-600 dark:group-hover:text-amber-300',
      detailClass: 'text-amber-800 dark:text-amber-200/90',
      name: lvlClassic?.name || '—',
      detail: lvlClassic?.creatorName ? `by ${lvlClassic.creatorName}` : '#1 Classic',
      href: lvlClassic ? levelPath(lvlClassic) : '/levels/classic',
    },
    {
      title: 'Top 1 Feature List',
      icon: <Sparkles className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-orange-400/75 dark:border-orange-500/40 hover:border-orange-500',
      badgeClass: 'bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/40',
      hoverText: 'group-hover:text-orange-600 dark:group-hover:text-orange-300',
      detailClass: 'text-orange-800 dark:text-orange-200/90',
      name: lvlFeature?.name || '—',
      detail: lvlFeature?.creatorName ? `by ${lvlFeature.creatorName}` : '#1 Featured',
      href: lvlFeature ? levelPath(lvlFeature) : '/levels/featured',
    },

    // --- ROW 2: CHALLENGE & GD STATS ---
    {
      title: 'Top 1 Challenge List',
      icon: <Crosshair className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-purple-400/75 dark:border-purple-500/40 hover:border-purple-500',
      badgeClass: 'bg-purple-100 text-purple-900 border-purple-300 dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/40',
      hoverText: 'group-hover:text-purple-600 dark:group-hover:text-purple-300',
      detailClass: 'text-purple-800 dark:text-purple-200/90',
      name: lvlChallenge?.name || '—',
      detail: lvlChallenge?.creatorName ? `by ${lvlChallenge.creatorName}` : '#1 Challenge',
      href: lvlChallenge ? levelPath(lvlChallenge) : '/levels/challenge',
    },
    {
      title: 'Top 1 Stars Grinder',
      icon: <Star className="w-3.5 h-3.5 shrink-0 fill-current" />,
      borderClass: 'border-yellow-400/75 dark:border-yellow-500/40 hover:border-yellow-500',
      badgeClass: 'bg-yellow-100 text-yellow-950 border-yellow-300 dark:bg-yellow-500/20 dark:text-yellow-300 dark:border-yellow-500/40',
      hoverText: 'group-hover:text-yellow-600 dark:group-hover:text-yellow-300',
      detailClass: 'text-yellow-900 dark:text-yellow-200/90',
      name: pStar?.displayName || pStar?.username || '—',
      detail: pStar?.gdStars ? `${Number(pStar.gdStars).toLocaleString()} Stars` : '—',
      href: pStar?.username ? `/profile/${pStar.username}` : '#',
    },
    {
      title: 'Top 1 Moons Grinder',
      icon: <Moon className="w-3.5 h-3.5 shrink-0 fill-current" />,
      borderClass: 'border-cyan-400/75 dark:border-cyan-500/40 hover:border-cyan-500',
      badgeClass: 'bg-cyan-100 text-cyan-900 border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/40',
      hoverText: 'group-hover:text-cyan-600 dark:group-hover:text-cyan-300',
      detailClass: 'text-cyan-800 dark:text-cyan-200/90',
      name: pMoon?.displayName || pMoon?.username || '—',
      detail: pMoon?.gdMoons ? `${Number(pMoon.gdMoons).toLocaleString()} Moons` : '—',
      href: pMoon?.username ? `/profile/${pMoon.username}` : '#',
    },
    {
      title: 'Top 1 Demons Grinder',
      icon: <Flame className="w-3.5 h-3.5 shrink-0 fill-current" />,
      borderClass: 'border-rose-400/75 dark:border-rose-500/40 hover:border-rose-500',
      badgeClass: 'bg-rose-100 text-rose-900 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
      hoverText: 'group-hover:text-rose-600 dark:group-hover:text-rose-300',
      detailClass: 'text-rose-800 dark:text-rose-200/90',
      name: pDemon?.displayName || pDemon?.username || '—',
      detail: pDemon?.gdDemons ? `${Number(pDemon.gdDemons).toLocaleString()} Demons` : '—',
      href: pDemon?.username ? `/profile/${pDemon.username}` : '#',
    },

    // --- ROW 3: CLANS & COMMUNITY ---
    {
      title: 'Clan Hoạt Động cao nhất',
      icon: <Flame className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-emerald-400/75 dark:border-emerald-500/40 hover:border-emerald-500',
      badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40',
      hoverText: 'group-hover:text-emerald-600 dark:group-hover:text-emerald-300',
      detailClass: 'text-emerald-800 dark:text-emerald-200/90',
      name: clanActivity ? `[${clanActivity.tag}] ${clanActivity.name}` : '—',
      detail: clanActivity ? `${clanActivity.totalActivityPoints || 0} Điểm tuần này` : '—',
      href: clanActivity?.slug ? `/clan/${clanActivity.slug}` : '#',
    },
    {
      title: 'TOP 1 WEEKLY',
      icon: <Flame className="w-3.5 h-3.5 shrink-0 fill-current" />,
      borderClass: 'border-amber-400/75 dark:border-amber-500/40 hover:border-amber-500',
      badgeClass: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40',
      hoverText: 'group-hover:text-amber-600 dark:group-hover:text-amber-300',
      detailClass: 'text-amber-800 dark:text-amber-200/90',
      name: pWeekly ? (pWeekly.clanTag ? `[${pWeekly.clanTag}] ${pWeekly.displayName || pWeekly.username}` : (pWeekly.displayName || pWeekly.username)) : '—',
      detail: pWeekly?.activityPoints ? `${Number(pWeekly.activityPoints).toLocaleString()} Điểm hoạt động` : '—',
      href: pWeekly?.username ? `/profile/${pWeekly.username}` : '#',
    },
    {
      title: 'Top 1 Creator',
      icon: <Wrench className="w-3.5 h-3.5 shrink-0" />,
      borderClass: 'border-fuchsia-400/75 dark:border-fuchsia-500/40 hover:border-fuchsia-500',
      badgeClass: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-300 dark:bg-fuchsia-500/20 dark:text-fuchsia-300 dark:border-fuchsia-500/40',
      hoverText: 'group-hover:text-fuchsia-600 dark:group-hover:text-fuchsia-300',
      detailClass: 'text-fuchsia-800 dark:text-fuchsia-200/90',
      name: creator ? (creator.displayName || creator.username) : '—',
      detail: creator ? formatCp(creator.creatorPoints || 0) : '—',
      href: creator?.username ? `/profile/${creator.username}` : '#',
    },
    {
      title: 'Top Supporter',
      icon: <Heart className="w-3.5 h-3.5 shrink-0 fill-current" />,
      borderClass: 'border-pink-400/75 dark:border-pink-500/40 hover:border-pink-500',
      badgeClass: 'bg-pink-100 text-pink-900 border-pink-300 dark:bg-pink-500/20 dark:text-pink-300 dark:border-pink-500/40',
      hoverText: 'group-hover:text-pink-600 dark:group-hover:text-pink-300',
      detailClass: 'text-pink-800 dark:text-pink-200/90',
      name: supporter ? (supporter.displayName || supporter.username) : '—',
      detail: supporter?.supporterTotalMonths ? `${supporter.supporterTotalMonths} tháng support` : 'Hỗ trợ server',
      href: supporter?.username ? `/profile/${supporter.username}` : '#',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {cards.map((c, idx) => {
        const hasLink = c.href && c.href !== '#';
        const CardWrapper = hasLink ? Link : 'div';
        const wrapperProps = hasLink ? { href: c.href } : {};

        return (
          <CardWrapper
            key={idx}
            {...(wrapperProps as any)}
            className={`group relative rounded-2xl border ${c.borderClass} p-3.5 sm:p-4 min-h-[96px] sm:min-h-[102px] flex flex-col justify-between select-none transition-all hover:shadow-md`}
            style={{ backgroundColor: 'var(--bg-card)' }}
          >
            <div className="flex flex-col justify-between h-full space-y-2 relative z-10">
              {/* Category chip */}
              <div className="flex items-center">
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider border shadow-xs truncate transition-all ${c.badgeClass}`}
                >
                  {c.icon}
                  <span className="truncate">{c.title}</span>
                </span>
              </div>

              {/* Title & Detail */}
              <div className="space-y-0.5">
                <div className={`text-sm sm:text-base font-black truncate text-slate-900 dark:text-white transition-colors ${c.hoverText}`}>
                  {c.name}
                </div>
                <div className={`text-[11px] truncate font-bold transition-colors ${c.detailClass}`}>
                  {c.detail}
                </div>
              </div>
            </div>
          </CardWrapper>
        );
      })}
    </div>
  );
}

export default HomeTopStats;
