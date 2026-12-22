import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { LevelMode } from '@prisma/client';
import { playerDisplayName } from '@/lib/leaderboard';
import { publicApiError } from '@/lib/apiError';
import { isSuperAdminUser } from '@/lib/roles';
import { calculateUserSp, computeClanEffectivePoints, getClanTier } from '@/lib/clanTypes';
import {
  getLeaderboardMemoryCache,
  setLeaderboardMemoryCache,
  getLeaderboardVersion,
  coalesceLeaderboardQuery,
} from '@/lib/leaderboardMemoryCache';

const highlightSelect = {
  id: true,
  gdLevelId: true,
  name: true,
  creatorName: true,
  placement: true,
  vnPlacement: true,
  basePt: true,
  mode: true,
} as const;

const userHighlightSelect = {
  id: true,
  username: true,
  gdUsername: true,
  avatarUrl: true,
  classicPt: true,
  platformerPt: true,
  creatorPoints: true,
  role: true,
} as const;

export async function GET(req: Request) {
  try {
    const version = getLeaderboardVersion();
    const etag = `W/"lb-highlights-${version}"`;
    const clientEtag = req.headers.get('if-none-match');
    if (clientEtag && clientEtag === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: etag,
          'Cache-Control': 'public, max-age=0, must-revalidate',
          'CDN-Cache-Control': 'no-cache',
        },
      });
    }

    const cacheKey = 'lb:highlights';
    let payload = getLeaderboardMemoryCache(cacheKey);

    if (!payload) {
      payload = await coalesceLeaderboardQuery(cacheKey, async () => {
        const [
          dbClassic,
          dbPlatformer,
          topPlayerRow,
          topPlatformerPlayerRow,
          topCreatorRow,
          topSupporterUser,
          clans,
        ] = await Promise.all([
          prisma.level.findFirst({
            where: { isVN: true, isChallenge: false, mode: LevelMode.CLASSIC, vnPlacement: { not: null } },
            orderBy: { vnPlacement: 'asc' },
            select: highlightSelect,
          }),
          prisma.level.findFirst({
            where: { isVN: true, isChallenge: false, mode: LevelMode.PLATFORMER, vnPlacement: { not: null } },
            orderBy: [{ vnPlacement: 'asc' }, { placement: 'asc' }, { name: 'asc' }],
            select: highlightSelect,
          }),
          prisma.user.findFirst({
            where: { isBanned: false, classicPt: { gt: 0 } },
            orderBy: { classicPt: 'desc' },
            select: userHighlightSelect,
          }),
          prisma.user.findFirst({
            where: { isBanned: false, platformerPt: { gt: 0 } },
            orderBy: { platformerPt: 'desc' },
            select: userHighlightSelect,
          }),
          prisma.user.findFirst({
            where: { isBanned: false, creatorPoints: { gt: 0 } },
            orderBy: { creatorPoints: 'desc' },
            select: userHighlightSelect,
          }),
          prisma.user.findFirst({
            where: {
              OR: [
                { supporterTotalMonths: { gt: 0 } },
                { supporterUntil: { gt: new Date() } },
              ],
              hideSupporterPublic: false,
              isBanned: false,
            },
            orderBy: [
              { supporterTotalMonths: 'desc' },
              { supporterUntil: 'desc' },
              { lastSupportedAt: 'desc' },
            ],
            select: {
              id: true,
              username: true,
              displayName: true,
              gdUsername: true,
              avatarUrl: true,
              supporterTotalMonths: true,
              supporterUntil: true,
              role: true,
            },
          }),
          prisma.clan.findMany({
            where: { isSuspended: false },
            include: {
              members: {
                where: { user: { isBanned: false } },
                include: {
                  user: {
                    select: {
                      id: true,
                      classicPt: true,
                      platformerPt: true,
                      creatorPoints: true,
                    },
                  },
                },
              },
              contributions: {
                include: {
                  user: {
                    select: {
                      id: true,
                      supporterUntil: true,
                      spGrants: {
                        select: { amount: true, expiresAt: true },
                      },
                    },
                  },
                },
              },
            },
          }),
        ]);

        // 1. Tính toán Top Supporter (lấy từ supporterTotalMonths / supporterUntil chính xác, loại trừ Owner)
        let topSupporter = null;
        if (topSupporterUser && !isSuperAdminUser(topSupporterUser)) {
          const nowMs = Date.now();
          const activeMonths = topSupporterUser.supporterUntil && new Date(topSupporterUser.supporterUntil).getTime() > nowMs
            ? Math.ceil((new Date(topSupporterUser.supporterUntil).getTime() - nowMs) / (30 * 24 * 3600 * 1000))
            : 0;
          const totalMonths = Math.max(topSupporterUser.supporterTotalMonths || 0, activeMonths);

          topSupporter = {
            id: topSupporterUser.id,
            username: topSupporterUser.username,
            gdUsername: topSupporterUser.gdUsername,
            displayName: playerDisplayName(topSupporterUser),
            avatarUrl: topSupporterUser.avatarUrl,
            totalMonths,
          };
        }

        // 2. Tính toán Clan Stats cho từng hạng mục
        const clanStats = clans.map((c) => {
          const memberIds = new Set(c.members.map((m) => m.userId));
          let totalSp = 0;
          for (const contrib of c.contributions) {
            if (!memberIds.has(contrib.userId)) continue;
            const userMax = calculateUserSp(contrib.user);
            totalSp += Math.min(contrib.spPledged, userMax);
          }
          const tierInfo = getClanTier(computeClanEffectivePoints(c.totalActivityPoints || 0, totalSp));
          const totalClassicPt = c.members.reduce((sum, m) => sum + (m.user?.classicPt || 0), 0);
          const totalPlatformerPt = c.members.reduce((sum, m) => sum + (m.user?.platformerPt || 0), 0);
          const totalCreatorPoints = c.members.reduce((sum, m) => sum + (m.user?.creatorPoints || 0), 0);
          const memberCount = c.members.length;

          const clanInfo = {
            id: c.id,
            name: c.name,
            tag: c.tag,
            slug: c.slug,
            color: c.color,
            colorGradient: tierInfo.tier >= 2 ? c.colorGradient : null,
            tier: tierInfo.tier,
          };

          return {
            clan: clanInfo,
            classicPt: totalClassicPt,
            platformerPt: totalPlatformerPt,
            creatorPoints: totalCreatorPoints,
            totalSp,
            memberCount,
          };
        });

        const topClanClassic = [...clanStats].sort((a, b) => b.classicPt - a.classicPt)[0] || null;
        const topClanPlatformer = [...clanStats].sort((a, b) => b.platformerPt - a.platformerPt)[0] || null;
        const topClanCreator = [...clanStats].sort((a, b) => b.creatorPoints - a.creatorPoints)[0] || null;
        const topClanSp = [...clanStats].sort((a, b) => b.totalSp - a.totalSp)[0] || null;
        const topClanMembers = [...clanStats].sort((a, b) => b.memberCount - a.memberCount)[0] || null;

        return {
          success: true,
          highlights: {
            topClassicLevel: dbClassic,
            topPlatformerLevel: dbPlatformer,
            topPlayer: topPlayerRow
              ? {
                  id: topPlayerRow.id,
                  username: topPlayerRow.username,
                  gdUsername: topPlayerRow.gdUsername,
                  displayName: playerDisplayName(topPlayerRow),
                  avatarUrl: topPlayerRow.avatarUrl,
                  classicPt: topPlayerRow.classicPt,
                  isLegacy: false,
                }
              : null,
            topPlatformerPlayer: topPlatformerPlayerRow
              ? {
                  id: topPlatformerPlayerRow.id,
                  username: topPlatformerPlayerRow.username,
                  gdUsername: topPlatformerPlayerRow.gdUsername,
                  displayName: playerDisplayName(topPlatformerPlayerRow),
                  avatarUrl: topPlatformerPlayerRow.avatarUrl,
                  platformerPt: topPlatformerPlayerRow.platformerPt,
                  isLegacy: false,
                }
              : null,
            topCreator: topCreatorRow
              ? {
                  id: topCreatorRow.id,
                  username: topCreatorRow.username,
                  gdUsername: topCreatorRow.gdUsername,
                  avatarUrl: topCreatorRow.avatarUrl,
                  creatorPoints: topCreatorRow.creatorPoints,
                  displayName: playerDisplayName(topCreatorRow),
                  isLegacy: false,
                }
              : null,
            topSupporter,
            topClans: {
              classic: topClanClassic ? { clan: topClanClassic.clan, value: topClanClassic.classicPt } : null,
              platformer: topClanPlatformer ? { clan: topClanPlatformer.clan, value: topClanPlatformer.platformerPt } : null,
              creator: topClanCreator ? { clan: topClanCreator.clan, value: topClanCreator.creatorPoints } : null,
              sp: topClanSp ? { clan: topClanSp.clan, value: topClanSp.totalSp } : null,
              members: topClanMembers ? { clan: topClanMembers.clan, value: topClanMembers.memberCount } : null,
            },
          },
        };
      });

      setLeaderboardMemoryCache(cacheKey, payload);
    }

    return NextResponse.json(payload, {
      headers: {
        ETag: etag,
        'Cache-Control': 'public, max-age=0, must-revalidate',
        'CDN-Cache-Control': 'no-cache',
        'Surrogate-Control': 'no-store',
      },
    });
  } catch (error) {
    return publicApiError(error, 'Lỗi tải Top 1.');
  }
}

