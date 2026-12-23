import { computeActivityPoints, getVnWeekString } from '@/lib/activityPoints';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { calculateUserSp, sanitizeUserClan } from '@/lib/clan';
import { RecordStatus, LevelMode, Prisma } from '@prisma/client';
import { awardedPtForProgress, getWeightedPtBreakdown, isRatedLevel, UNRANKED_MIN_PT } from '@/lib/ScoringEngine';
import {
  dedupeRecordsByLevel,
  isQualifyingClassicRecord,
  isQualifyingPlatformerRecord,
} from '@/lib/recordUtils';
import { requireAuth } from '@/lib/auth';
import { clipText } from '@/lib/validate';
import {
  deleteUploadthingKeys,
  isAllowedImageRef,
  localUploadRefAllowedForProfile,
  uploadKeyBelongsToUser,
  uploadthingKeysFromRef,
} from '@/lib/uploadthing';
import { deleteUserAccount } from '@/lib/deleteUser';
import { isSuperAdminUser, isStaffRole } from '@/lib/roles';
import { clearLeaderboardCache, getPlayerLeaderboard, getCreatorLeaderboard, getStatLeaderboard, getActivityLeaderboard } from '@/lib/leaderboard';
import { getUserChartHistory, recordUserStatSnapshot } from '@/lib/statSnapshots';
import { validateBioContent } from '@/lib/contentFilter';
import { validateLocation } from '@/lib/location';
import { getSessionUser } from '@/lib/auth';
import { syncUserGdBrowserStats } from '@/lib/gdBrowserSync';
import { recalculateCreatorPoints } from '@/lib/recalculateCreatorPoints';
import { autoLinkUserCreatedLevels } from '@/lib/creatorLevelsSync';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, { params }: { params: Promise<{ username: string }> }) {
  try {
    const { username: rawUsername } = await params;
    const username = decodeURIComponent(rawUsername);

    const userSelect = {
      id: true,
      username: true,
      usernameChangedAt: true,
      displayName: true,
      role: true,
      bio: true,
      avatarUrl: true,
      coverUrl: true,
      supporterUntil: true,
      supporterTotalMonths: true,
      gdIconSet: true,
      spGrants: {
        select: {
          id: true,
          amount: true,
          expiresAt: true,
          reason: true,
        },
      },
      spPoints: true,
      gdStars: true,
      gdMoons: true,
      gdDemons: true,
      gdHasGlobalRank: true,
      gdStatsUpdatedAt: true,
      activityPoints: true,
      activityDate: true,
      activityPrevStars: true,
      activityPrevMoons: true,
      activityPrevDemons: true,
      likedUserIds: true,
      displayedBadgeIds: true,
      hideAllBadges: true,
      isBanned: true,
      bannedUntil: true,
      profileTheme: true,
      profileConfig: true,
      banReason: true,
      isHardBanned: true,
      hardBanReason: true,
      hardBannedAt: true,
      createdAt: true,
      inputDevice: true,
      defaultProfileMode: true,
      featuredCreatedLevelIds: true,
      discordId: true,
      discordOAuthUsername: true,
      discordTag: true,
      gdUsername: true,
      gdVerified: true,
      country: true,
      classicPt: true,
      platformerPt: true,
      challengePt: true,
      creatorPoints: true,
      totpEnabled: true,
      nameColor: true,
      nameGradient: true,
      nameGlow: true,
      nameFont: true,
      hasGlitchTheme: true,
      ownedThemes: true,
      hideSupporterPublic: true,
      easterEggCompleted: true,
      clanMember: {
        include: {
          clan: {
            select: {
              id: true,
              name: true,
              tag: true,
              slug: true,
              color: true,
              colorGradient: true,
              isSuspended: true,
              contributions: {
                select: {
                  userId: true,
                  spPledged: true,
                  user: {
                    select: {
                      supporterUntil: true,
                      spGrants: {
                        select: { amount: true, expiresAt: true },
                      },
                    },
                  },
                },
              },
              members: {
                select: { userId: true },
              },
            },
          },
        },
      },
      records: {
        where: { status: RecordStatus.APPROVED },
        include: {
          level: true,
        },
        orderBy: {
          submittedAt: 'desc',
        },
      },
      createdLevels: {
        select: {
          id: true,
          gdLevelId: true,
          name: true,
          mode: true,
          placement: true,
          basePt: true,
          difficulty: true,
          ratingType: true,
          youtubeId: true,
          difficultyFace: true,
          isVN: true,
          isChallenge: true,
          creatorName: true,
        },
      },
      creatorWorks: {
        where: { status: RecordStatus.APPROVED },
        orderBy: { submittedAt: 'desc' },
        select: {
          id: true,
          levelName: true,
          gdLevelId: true,
          submittedAt: true,
          badgeGranted: true,
          cpGranted: true,
        },
      },
      userBadges: {
        include: {
          badge: { include: { badgeCategory: true } },
        },
      },
    } as const;

    let user = await prisma.user.findUnique({
      where: { username },
      select: userSelect,
    });

    if (!user) {
      user = await prisma.user.findFirst({
        where: { username: { equals: username, mode: 'insensitive' } },
        select: userSelect,
      });
    }

    if (!user) {
      return NextResponse.json({ error: 'Không tìm thấy người chơi.' }, { status: 404 });
    }

    const viewer = await getSessionUser();
    const isSelf = Boolean(viewer?.userId && viewer.userId === user.id);
    const shouldSync = !user.isBanned && Boolean(user.gdVerified) && (isSelf || Boolean(user.gdUsername));
    if (shouldSync) {
      // Lưu lại snapshot cũ TRƯỚC KHI sync để tính Điểm Hoạt Động Clan chính xác
      const prevStars = user.gdStars || 0;
      const prevMoons = user.gdMoons || 0;
      const prevDemons = user.gdDemons || 0;
      const prevActivityDate = user.activityDate;
      const prevActivityPoints = user.activityPoints || 0;
      const prevActivityStars = user.activityPrevStars;
      const prevActivityMoons = user.activityPrevMoons;
      const prevActivityDemons = user.activityPrevDemons;

      // 1. Cập nhật star, moon, demon từ Geometry Dash (Boomlings)
      const syncViewer = viewer || { userId: user.id };
      const synced = await syncUserGdBrowserStats(user, syncViewer);
      if (synced) {
        const statsChanged =
          user.gdStars !== synced.stars ||
          user.gdMoons !== synced.moons ||
          user.gdDemons !== synced.demons ||
          user.creatorPoints !== synced.cp;

        user.gdStars = synced.stars;
        user.gdMoons = synced.moons;
        user.gdDemons = synced.demons;
        user.creatorPoints = synced.cp;
        user.gdHasGlobalRank = synced.hasGlobalRank;
        user.gdStatsUpdatedAt = new Date();
        if (synced.iconSet) {
          (user as any).gdIconSet = synced.iconSet;
        }

        if (statsChanged) {
          clearLeaderboardCache();
        }
      }

      // Cập nhật Điểm Hoạt Động Clan (so sánh ngày hôm nay với baseline ngày hôm trước: star +1, moon +1, demon +10)
      const currentStats = {
        stars: user.gdStars || 0,
        moons: user.gdMoons || 0,
        demons: user.gdDemons || 0,
      };
      const actResult = computeActivityPoints(currentStats, {
        activityDate: prevActivityDate,
        activityPoints: prevActivityPoints,
        activityPrevStars: prevActivityStars,
        activityPrevMoons: prevActivityMoons,
        activityPrevDemons: prevActivityDemons,
        gdStars: prevStars,
        gdMoons: prevMoons,
        gdDemons: prevDemons,
      });
      await prisma.user.update({
        where: { id: user.id },
        data: {
          activityPoints: actResult.activityPoints,
          activityDate: actResult.activityDate,
          activityPrevStars: actResult.activityPrevStars,
          activityPrevMoons: actResult.activityPrevMoons,
          activityPrevDemons: actResult.activityPrevDemons,
        },
      });
      user.activityPoints = actResult.activityPoints;
      user.activityDate = actResult.activityDate;
      user.activityPrevStars = actResult.activityPrevStars;
      user.activityPrevMoons = actResult.activityPrevMoons;
      user.activityPrevDemons = actResult.activityPrevDemons;

      if (actResult.activityPoints !== prevActivityPoints) {
        clearLeaderboardCache();
      }
      // 2. Tự động liên kết các level đã có trong database của người đó vào creatorId
      await autoLinkUserCreatedLevels(user.id, user.gdUsername, user.username);
      // 3. Tự động xét Role Creator theo phẩm chất level cao nhất mà user sở hữu (không ghi đè creatorPoints)
      await recalculateCreatorPoints(user.id);

      // Refresh badges and createdLevels so latest auto-linked levels and auto-awarded badges are reflected in response
      const [refreshedBadges, refreshedLevels] = await Promise.all([
        prisma.userBadge.findMany({
          where: { userId: user.id },
          include: { badge: { include: { badgeCategory: true } } },
        }),
        prisma.level.findMany({
          where: { creatorId: user.id },
          select: {
            id: true,
            gdLevelId: true,
            name: true,
            mode: true,
            placement: true,
            basePt: true,
            difficulty: true,
            ratingType: true,
            youtubeId: true,
            difficultyFace: true,
            isVN: true,
            isChallenge: true,
          },
        }),
      ]);
      (user as any).userBadges = refreshedBadges;
      (user as any).createdLevels = refreshedLevels;
    }

    if (user.isHardBanned) {
      return NextResponse.json({
        success: true,
        user: {
          id: user.id,
          username: user.username,
          role: user.role,
          isHardBanned: true,
          hardBanReason: user.hardBanReason,
          hardBannedAt: user.hardBannedAt,
          isBanned: true,
          banReason: user.hardBanReason || user.banReason,
          bannedUntil: null,
          avatarUrl: null,
          coverUrl: null,
          bio: null,
          country: null,
          discordTag: null,
          gdUsername: null,
          classicPt: 0,
          platformerPt: 0,
          challengePt: 0,
          creatorPoints: 0,
          records: [],
          createdLevels: [],
          badges: [],
          clan: null,
        },
        isHardBanned: true,
        hardBanReason: user.hardBanReason,
        isBanned: true,
      });
    }

    if (user.isBanned && user.bannedUntil && user.bannedUntil <= new Date()) {
      await prisma.user.update({
        where: { id: user.id },
        data: { isBanned: false, banReason: null, bannedUntil: null },
      });
      user.isBanned = false;
      user.banReason = null;
      user.bannedUntil = null;
    }

    const dedupedRecords = dedupeRecordsByLevel(user.records);

    const classicRecords = dedupedRecords
      .filter((r) => r.level.mode === LevelMode.CLASSIC)
      .map((r) => ({
        name: r.level.name,
        gdLevelId: r.level.gdLevelId,
        placement: r.level.placement,
        basePt: r.level.basePt,
        minPercent: r.level.minPercent,
        progress: r.progress,
        awardedPt: awardedPtForProgress(r.progress, r.level.minPercent, r.level.basePt),
        qualifiesForPt: isQualifyingClassicRecord(r, r.level),
        isChallenge: Boolean(r.level.isChallenge),
        ratingType: r.level.ratingType,
        difficultyFace: r.level.difficultyFace,
        recordId: r.id,
        videoUrl: r.videoUrl,
        hz: r.hz,
        device: r.device,
        submittedAt: r.submittedAt,
      }));

    const classicForPt = classicRecords.filter(
      (r) =>
        r.qualifiesForPt &&
        !r.isChallenge &&
        isRatedLevel(r.ratingType) &&
        (r.placement != null || (r.difficultyFace ?? 0) >= 14)
    );
    const classicBreakdown = getWeightedPtBreakdown(classicForPt);

    const weightedPtByRecordId = new Map<string, number>();
    for (const item of classicBreakdown.items) {
      if (item.recordId) weightedPtByRecordId.set(item.recordId, item.weightedPt);
    }

    classicRecords.sort((a, b) => {
      const wA = weightedPtByRecordId.get(a.recordId) ?? 0;
      const wB = weightedPtByRecordId.get(b.recordId) ?? 0;
      if (wB !== wA) return wB - wA;
      const awA = a.qualifiesForPt ? (a.awardedPt ?? 0) : 0;
      const awB = b.qualifiesForPt ? (b.awardedPt ?? 0) : 0;
      if (awB !== awA) return awB - awA;
      const progA = a.progress ?? 0;
      const progB = b.progress ?? 0;
      if (progB !== progA) return progB - progA;
      const pa = a.placement ?? Number.POSITIVE_INFINITY;
      const pb = b.placement ?? Number.POSITIVE_INFINITY;
      return pa - pb;
    });

    const platformerCompletions = dedupedRecords
      .filter((r) => r.level.mode === LevelMode.PLATFORMER && isQualifyingPlatformerRecord(r))
      .map((r) => ({
        name: r.level.name,
        gdLevelId: r.level.gdLevelId,
        placement: r.level.placement,
        basePt: r.level.basePt,
        timeMs: r.timeMs,
        recordId: r.id,
        videoUrl: r.videoUrl,
        hz: r.hz,
        device: r.device,
        submittedAt: r.submittedAt,
      }))
      .sort((a, b) => {
        const pa = a.placement ?? Number.POSITIVE_INFINITY;
        const pb = b.placement ?? Number.POSITIVE_INFINITY;
        return pa - pb || b.basePt - a.basePt;
      });

    let hardestClassic = null;
    let hardestPlatformer = null;
    if (classicForPt.length > 0) {
      hardestClassic = [...classicForPt].sort(
        (a, b) => (a.placement ?? Number.POSITIVE_INFINITY) - (b.placement ?? Number.POSITIVE_INFINITY)
      )[0];
    }
    if (platformerCompletions.length > 0) {
      hardestPlatformer = [...platformerCompletions].sort(
        (a, b) => (a.placement ?? Number.POSITIVE_INFINITY) - (b.placement ?? Number.POSITIVE_INFINITY)
      )[0];
    }

    // Tự động tìm và bổ sung các level đã có trong DB của người này
    const autoLevels = await autoLinkUserCreatedLevels(user.id, user.gdUsername, user.username);
    const combinedLevels = autoLevels.length > 0 ? autoLevels : user.createdLevels;

    const createdById = new Map(combinedLevels.map((l) => [l.id, { ...l, workId: null as string | null }]));
    for (const l of user.createdLevels) {
      if (!createdById.has(l.id)) {
        createdById.set(l.id, { ...l, workId: null });
      }
    }
    const workByGd = new Map(
      user.creatorWorks
        .filter((w) => w.gdLevelId)
        .map((w) => [w.gdLevelId as number, w])
    );
    for (const lvl of createdById.values()) {
      const work = workByGd.get(lvl.gdLevelId);
      if (work) lvl.workId = work.id;
    }
    for (const work of user.creatorWorks) {
      if (!work.gdLevelId) continue;
      const exists = [...createdById.values()].some((l) => l.gdLevelId === work.gdLevelId);
      if (exists) continue;
      createdById.set(`work:${work.id}`, {
        id: `work:${work.id}`,
        gdLevelId: work.gdLevelId,
        name: work.levelName || `ID ${work.gdLevelId}`,
        mode: 'CLASSIC',
        placement: null,
        basePt: 0,
        difficulty: 'Demon',
        ratingType: 'NONE',
        youtubeId: null,
        difficultyFace: 0,
        isVN: false,
        isChallenge: false,
        workId: work.id,
      });
    }
    const createdLevels = Array.from(createdById.values()).sort((a, b) =>
      String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' })
    );

    const hasGdUsername = Boolean(user.gdUsername && user.gdUsername.trim());
    const isGdVerified = Boolean(user.gdVerified && hasGdUsername);

    // Exact 100% Leaderboard rank matching
    const [classicLb, platformerLb, challengeLb, creatorLb, starsLb, moonsLb, demonsLb, activityLb] = await Promise.all([
      getPlayerLeaderboard('CLASSIC', 'ALL'),
      getPlayerLeaderboard('PLATFORMER', 'ALL'),
      getPlayerLeaderboard('CHALLENGE', 'ALL'),
      getCreatorLeaderboard(),
      getStatLeaderboard('stars'),
      getStatLeaderboard('moons'),
      getStatLeaderboard('demons'),
      getActivityLeaderboard('this'),
    ]);

    const rankOf = (list: Array<{ id: string }>) => {
      const idx = list.findIndex((e) => e.id === user.id);
      return idx >= 0 ? idx + 1 : null;
    };

    const classicRank = rankOf(classicLb);
    const platformerRank = rankOf(platformerLb);
    const challengeRank = rankOf(challengeLb);
    const creatorRank = rankOf(creatorLb);
    let starsRank = isGdVerified ? rankOf(starsLb) : null;
    let moonsRank = isGdVerified ? rankOf(moonsLb) : null;
    let demonsRank = isGdVerified ? rankOf(demonsLb) : null;

    const canHaveStatRank = isGdVerified && !user.isBanned && !user.isHardBanned;
    const [exactStarsRank, exactMoonsRank, exactDemonsRank, totalStarsCount, totalMoonsCount, totalDemonsCount] = await Promise.all([
      canHaveStatRank && starsRank === null && (user.gdStars || 0) > 0
        ? prisma.user.count({ where: { isBanned: false, isHardBanned: false, gdStars: { gt: user.gdStars || 0 } } }).then((c) => c + 1)
        : Promise.resolve(starsRank),
      canHaveStatRank && moonsRank === null && (user.gdMoons || 0) > 0
        ? prisma.user.count({ where: { isBanned: false, isHardBanned: false, gdMoons: { gt: user.gdMoons || 0 } } }).then((c) => c + 1)
        : Promise.resolve(moonsRank),
      canHaveStatRank && demonsRank === null && (user.gdDemons || 0) > 0
        ? prisma.user.count({ where: { isBanned: false, isHardBanned: false, gdDemons: { gt: user.gdDemons || 0 } } }).then((c) => c + 1)
        : Promise.resolve(demonsRank),
      prisma.user.count({ where: { isBanned: false, isHardBanned: false, gdStars: { gt: 0 } } }),
      prisma.user.count({ where: { isBanned: false, isHardBanned: false, gdMoons: { gt: 0 } } }),
      prisma.user.count({ where: { isBanned: false, isHardBanned: false, gdDemons: { gt: 0 } } }),
    ]);

    starsRank = exactStarsRank;
    moonsRank = exactMoonsRank;
    demonsRank = exactDemonsRank;

    const currentWeekVn = getVnWeekString();
    const weeklyActivityPoints =
      !user.isBanned && !user.isHardBanned && user.activityDate === currentWeekVn
        ? (user.activityPoints || 0)
        : 0;
    const activityRank = weeklyActivityPoints > 0 ? rankOf(activityLb) : null;

    const serverTotals = {
      CLASSIC: Math.max(classicLb.length, 1),
      PLATFORMER: Math.max(platformerLb.length, 1),
      CHALLENGE: Math.max(challengeLb.length, 1),
      CREATOR: Math.max(creatorLb.length, 1),
      STARS: Math.max(totalStarsCount, starsLb.length, 1),
      MOONS: Math.max(totalMoonsCount, moonsLb.length, 1),
      DEMONS: Math.max(totalDemonsCount, demonsLb.length, 1),
      ACTIVITY: Math.max(activityLb.length, 1),
    };

    const top1Values = {
      CLASSIC: Number((classicLb[0] as any)?.classicPt ?? (classicLb[0] as any)?.pt ?? 0),
      PLATFORMER: Number((platformerLb[0] as any)?.platformerPt ?? (platformerLb[0] as any)?.pt ?? 0),
      CHALLENGE: Number((challengeLb[0] as any)?.challengePt ?? (challengeLb[0] as any)?.pt ?? 0),
      CREATOR: Number((creatorLb[0] as any)?.creatorPoints || 0),
      STARS: Number((starsLb[0] as any)?.gdStars || 0),
      MOONS: Number((moonsLb[0] as any)?.gdMoons || 0),
      DEMONS: Number((demonsLb[0] as any)?.gdDemons || 0),
      ACTIVITY: Number((activityLb[0] as any)?.activityPoints || 0),
    };

    const challengeRecords = dedupedRecords
      .filter((r) => r.level.isChallenge && (r.level.mode === LevelMode.PLATFORMER ? isQualifyingPlatformerRecord(r) : isQualifyingClassicRecord(r, r.level)))
      .map((r) => ({
        name: r.level.name,
        gdLevelId: r.level.gdLevelId,
        placement: r.level.placement,
        basePt: r.level.basePt,
        minPercent: r.level.minPercent,
        progress: r.progress,
        timeMs: r.timeMs,
        mode: r.level.mode,
        recordId: r.id,
        videoUrl: r.videoUrl,
        hz: r.hz,
        device: r.device,
        submittedAt: r.submittedAt,
      }))
      .sort((a, b) => (a.placement ?? Number.POSITIVE_INFINITY) - (b.placement ?? Number.POSITIVE_INFINITY) || b.basePt - a.basePt);

    const hardestLevels = dedupedRecords
      .filter((r) =>
        r.level.mode === LevelMode.PLATFORMER
          ? isQualifyingPlatformerRecord(r)
          : isQualifyingClassicRecord(r, r.level)
      )
      .sort((a, b) => {
        const pa = a.level.placement ?? Number.POSITIVE_INFINITY;
        const pb = b.level.placement ?? Number.POSITIVE_INFINITY;
        if (pa !== pb) return pa - pb;
        return (b.level.basePt || 0) - (a.level.basePt || 0);
      })
      .slice(0, 3)
      .map((r) => ({
        id: r.level.id,
        gdLevelId: r.level.gdLevelId,
        name: r.level.name,
        creatorName: r.level.creatorName,
        mode: r.level.mode,
        placement: r.level.placement,
        difficultyFace: r.level.difficultyFace,
        ratingType: r.level.ratingType,
        youtubeId: r.level.youtubeId,
        minPercent: r.level.minPercent,
        isVN: r.level.isVN,
        isChallenge: r.level.isChallenge,
      }));

    const snapCurrent = {
      classicPt: user.classicPt || 0,
      classicRank,
      platformerPt: user.platformerPt || 0,
      platformerRank,
      challengePt: user.challengePt || 0,
      challengeRank,
      creatorPoints: Math.round(user.creatorPoints || 0),
      creatorRank,
      gdStars: isGdVerified ? (user.gdStars || 0) : 0,
      starsRank,
      gdMoons: isGdVerified ? (user.gdMoons || 0) : 0,
      moonsRank,
      gdDemons: isGdVerified ? (user.gdDemons || 0) : 0,
      demonsRank,
      activityPoints: weeklyActivityPoints,
      activityRank,
    };

    if (!user.isBanned) {
      void recordUserStatSnapshot(user.id, snapCurrent);
    }
    const qualifyingBeatenLevelIds = dedupedRecords
      .filter((r) =>
        r.level.mode === LevelMode.PLATFORMER
          ? isQualifyingPlatformerRecord(r)
          : isQualifyingClassicRecord(r, r.level)
      )
      .map((r) => r.level.id);

    const createdLevelIds = createdLevels
      .map((l: any) => l.id)
      .filter((id: string) => typeof id === 'string' && !id.startsWith('work:'));

    const allTagLevelIds = Array.from(new Set([...qualifyingBeatenLevelIds, ...createdLevelIds]));
    const tagAssignments = allTagLevelIds.length > 0
      ? await prisma.levelTagAssignment.findMany({
          where: { levelId: { in: allTagLevelIds } },
          include: { tag: true },
        })
      : [];

    const summarizeTopTags = (levelIdList: string[], allowedGroups?: string[]) => {
      const idSet = new Set(levelIdList);
      const counts = new Map<string, { tag: any; count: number }>();
      for (const a of tagAssignments) {
        if (!idSet.has(a.levelId) || !a.tag) continue;
        if (allowedGroups && !allowedGroups.includes(String(a.tag.group || '').toUpperCase())) continue;
        const prev = counts.get(a.tag.id);
        if (prev) prev.count += 1;
        else counts.set(a.tag.id, { tag: a.tag, count: 1 });
      }
      return Array.from(counts.values())
        .sort((a, b) => b.count - a.count || (a.tag.sortOrder ?? 0) - (b.tag.sortOrder ?? 0) || String(a.tag.name).localeCompare(String(b.tag.name)))
        .slice(0, 5)
        .map((entry) => ({
          id: entry.tag.id,
          name: entry.tag.name,
          group: entry.tag.group,
          color: entry.tag.color,
          color2: entry.tag.color2,
          effect: entry.tag.effect,
          count: entry.count,
        }));
    };

    const hardestTags = summarizeTopTags(qualifyingBeatenLevelIds, ['GAMEPLAY']);
    const createdTagsBase = summarizeTopTags(createdLevelIds, ['STYLE']);

    // Also include CreatorWork.categoryTags for created levels that only exist as CreatorWork (or alongside Level)
    let createdTags = createdTagsBase;
    const workCategoryTagNames = Array.from(
      new Set(
        user.creatorWorks
          .flatMap((w: any) => (Array.isArray(w.categoryTags) ? w.categoryTags : []))
          .map((t: any) => String(t || '').trim())
          .filter(Boolean)
      )
    );
    if (workCategoryTagNames.length > 0) {
      const styleCatalogTags = await prisma.levelCategoryTag.findMany({
        where: { group: 'STYLE' },
      });
      const styleByName = new Map(styleCatalogTags.map((t) => [t.name.toLowerCase(), t]));
      const merged = new Map<string, any>(createdTagsBase.map((t) => [t.id, { ...t }]));
      for (const work of user.creatorWorks as any[]) {
        if (!Array.isArray(work.categoryTags)) continue;
        for (const rawName of work.categoryTags) {
          const matched = styleByName.get(String(rawName || '').trim().toLowerCase());
          if (!matched) continue;
          const prev = merged.get(matched.id);
          if (prev) prev.count += 1;
          else {
            merged.set(matched.id, {
              id: matched.id,
              name: matched.name,
              group: matched.group,
              color: matched.color,
              color2: matched.color2,
              effect: matched.effect,
              count: 1,
            });
          }
        }
      }
      createdTags = Array.from(merged.values())
        .sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name)))
        .slice(0, 5);
    }

    const chartHistory = await getUserChartHistory(user.id, user.records, snapCurrent);

    const userSp = calculateUserSp({ supporterUntil: user.supporterUntil, spGrants: user.spGrants });

    const isActiveSupporter = Boolean(user.supporterUntil && new Date(user.supporterUntil) > new Date());
    let activeSupporterMonths = 0;
    if (isActiveSupporter) {
      const remainingMs = new Date(user.supporterUntil!).getTime() - Date.now();
      if (remainingMs > 0) {
        activeSupporterMonths = Math.max(1, Math.ceil(remainingMs / (30 * 24 * 60 * 60 * 1000)));
      }
    }
    const supporterMonths = isActiveSupporter ? Math.max(user.supporterTotalMonths || 0, activeSupporterMonths) : 0;

    return NextResponse.json(
      {
      success: true,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        isSuperAdmin: isSuperAdminUser(user),
        bio: user.bio,
        avatarUrl: user.avatarUrl,
        coverUrl: user.coverUrl,
        supporterUntil: user.supporterUntil,
        supporterTotalMonths: user.supporterTotalMonths || 0,
        supporterMonths,
        gdIconSet: isGdVerified ? ((user as any).gdIconSet || null) : null,
        spGrants: user.spGrants || [],
        spPoints: user.spPoints || 0,
        gdStars: isGdVerified ? (user.gdStars || 0) : 0,
        gdMoons: isGdVerified ? (user.gdMoons || 0) : 0,
        gdDemons: isGdVerified ? (user.gdDemons || 0) : 0,
        gdStatsUpdatedAt: isGdVerified ? user.gdStatsUpdatedAt : null,
        activityPoints: weeklyActivityPoints,
        activityDate: user.activityDate,
        activityPrevStars: user.activityPrevStars || 0,
        activityPrevMoons: user.activityPrevMoons || 0,
        activityPrevDemons: user.activityPrevDemons || 0,
        displayedBadgeIds: user.displayedBadgeIds || [],
        hideAllBadges: user.hideAllBadges || false,
        userSp,
        likesCount: Array.isArray(user.likedUserIds) ? user.likedUserIds.length : 0,
        hasLiked: Boolean(viewer?.userId && Array.isArray(user.likedUserIds) && user.likedUserIds.includes(viewer.userId)),
        profileTheme: ['futurism', 'floral-cat', 'miku-teto', 'cute-cat', 'owo'].includes(user.profileTheme || '') ? 'sky' : user.profileTheme,
        profileConfig: user.profileConfig && typeof user.profileConfig === 'object' && !Array.isArray(user.profileConfig)
          ? (() => { const { gdVerifySession: _hidden, ...safeCfg } = user.profileConfig as Record<string, any>; return safeCfg; })()
          : user.profileConfig,
        isBanned: user.isBanned,
        bannedUntil: user.bannedUntil,
        banReason: user.banReason,
        discordTag: user.discordTag,
        gdUsername: hasGdUsername ? user.gdUsername : null,
        gdVerified: isGdVerified,
        country: user.country,
        classicPt: user.classicPt,
        platformerPt: user.platformerPt,
        challengePt: user.challengePt,
        creatorPoints: user.creatorPoints,
        createdAt: user.createdAt,
        inputDevice: user.inputDevice,
        defaultProfileMode: user.defaultProfileMode || 'CLASSIC',
        featuredCreatedLevelIds: user.featuredCreatedLevelIds || [],
        discordOAuthUsername: user.discordOAuthUsername,
        discordVerified: Boolean(user.discordId || user.discordOAuthUsername),
        usernameChangedAt: isSelf ? user.usernameChangedAt : undefined,
        totpEnabled: user.totpEnabled,
        nameColor: user.nameColor,
        nameGradient: user.nameGradient,
        nameGlow: user.nameGlow,
        nameFont: user.nameFont,
        hasGlitchTheme: user.hasGlitchTheme,
        easterEggCompleted: user.easterEggCompleted,
        clanMember: user.clanMember
          ? {
              ...user.clanMember,
              clan: sanitizeUserClan(user.clanMember.clan),
            }
          : null,
        classicRank,
        platformerRank,
        challengeRank,
        creatorRank,
        starsRank,
        moonsRank,
        demonsRank,
        activityRank,
        hardestClassic,
        hardestPlatformer,
        hardestLevels,
        hardestTags,
        createdTags,
        chartHistory,
        serverTotals,
        top1Values,
        classicBreakdown,
        classicRecords,
        platformerCompletions,
        challengeRecords,
        createdLevels,
        creatorWorks: user.creatorWorks,
        totalRecordsCount: dedupedRecords.length,
        systemRoleBadges: Object.fromEntries(
          (
            await prisma.badge.findMany({
              where: { systemKey: { in: ['ROLE_ADMIN', 'ROLE_MODERATOR', 'ROLE_SUPPORTER'] } },
            })
          ).map((b) => [b.systemKey!, b])
        ),
        badges: user.userBadges
          .slice()
          .sort((a: any, b: any) => (b.badge.sortOrder ?? 0) - (a.badge.sortOrder ?? 0))
          .map((ub: any) => ub.badge),
      },
    },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error: any) {
    return publicApiError(error, 'Lỗi truy vấn thông tin người chơi.', 500);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ username: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    const auth = await requireAuth();
    const { username } = await params;
    const body = await req.json();

    const isSelf = auth.username.toLowerCase() === username.toLowerCase();
    const isOwner = isSuperAdminUser(auth);
    const isStaff = isStaffRole(auth.role);
    if (!isSelf && !isOwner) {
      return NextResponse.json({ error: 'Không có quyền sửa profile này' }, { status: 403 });
    }

    const current = await prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      select: {
        id: true,
        role: true,
        username: true,
        gdVerified: true,
        gdUsername: true,
        avatarUrl: true,
        coverUrl: true,
        supporterUntil: true,
        profileConfig: true,
        hasGlitchTheme: true,
        ownedThemes: true,
        hideSupporterPublic: true,
      },
    });
    if (!current) {
      return NextResponse.json({ error: 'Không tìm thấy người chơi.' }, { status: 404 });
    }

    const isSupporterOrOwner =
      isSuperAdminUser(auth) ||
      Boolean(current.supporterUntil && new Date(current.supporterUntil) > new Date());

    const DEPRECATED_THEMES = ['futurism', 'floral-cat', 'miku-teto', 'cute-cat', 'owo'];
    if (body.profileTheme !== undefined && DEPRECATED_THEMES.includes(body.profileTheme)) {
      return NextResponse.json(
        { error: 'Giao diện này không còn khả dụng.' },
        { status: 400 }
      );
    }

    const SPECIAL_THEME_IDS = ['glitch'];
    if (body.profileTheme !== undefined && SPECIAL_THEME_IDS.includes(body.profileTheme)) {
      const ownsTheme =
        (current.ownedThemes || []).includes(body.profileTheme) ||
        (body.profileTheme === 'glitch' && current.hasGlitchTheme) ||
        isSuperAdminUser(auth);
      if (!ownsTheme) {
        return NextResponse.json(
          { error: 'Giao diện đặc biệt này chưa được mở khóa.' },
          { status: 403 }
        );
      }
    }

    if (
      body.profileTheme !== undefined &&
      ['sakura', 'mint', 'custom', 'lavender'].includes(body.profileTheme) &&
      !isSupporterOrOwner
    ) {
      return NextResponse.json(
        { error: 'Giao diện này yêu cầu đặc quyền Supporter.' },
        { status: 403 }
      );
    }

    if (body.profileConfig !== undefined && !isSupporterOrOwner) {
      const currentCfg = (current.profileConfig as Record<string, any>) || {};
      const newCfg = (body.profileConfig as Record<string, any>) || {};

      const supporterKeys = [
        'backgroundUrl',
        'customThemeColor',
        'customThemeColors',
        'customThemeAngle',
        'customBorderColors',
        'customBorderAnimation',
        'customBorderGlowEnabled',
        'customBorderGlowColor',
        'customBorderGlowColors',
        'customBorderGlowAngle',
        'customBorderGlowOpacity',
        'customBorderGlowSync',
      ];

      const hasUnauthorizedPerk = supporterKeys.some((k) => {
        const val = newCfg[k];
        const oldVal = currentCfg[k];
        if (val !== undefined && val !== null && val !== false) {
          return JSON.stringify(val) !== JSON.stringify(oldVal);
        }
        return false;
      });

      if (hasUnauthorizedPerk) {
        return NextResponse.json(
          { error: 'Tùy biến giao diện này yêu cầu đặc quyền Supporter.' },
          { status: 403 }
        );
      }
    }

    const hasNameCustomization =
      body.nameColor !== undefined ||
      body.nameGradient !== undefined ||
      body.nameGlow !== undefined ||
      body.nameFont !== undefined;

    const isClearingName =
      (body.nameColor === null || body.nameColor === undefined || body.nameColor === '') &&
      (body.nameGradient === null || body.nameGradient === undefined || body.nameGradient === '') &&
      (body.nameGlow === null || body.nameGlow === undefined || body.nameGlow === '') &&
      (body.nameFont === null || body.nameFont === undefined || body.nameFont === 'default' || body.nameFont === '');

    if (hasNameCustomization && !isClearingName && !isSupporterOrOwner) {
      return NextResponse.json(
        { error: 'Tùy biến phong cách tên yêu cầu đặc quyền Supporter.' },
        { status: 403 }
      );
    }

    if (!isSelf) {
      if (isSuperAdminUser(current) && !isSuperAdminUser(auth)) {
        return NextResponse.json({ error: 'Không thể sửa profile của Super Admin' }, { status: 403 });
      }
      if (current.role === 'ADMIN' && auth.role !== 'ADMIN' && !isSuperAdminUser(auth)) {
        return NextResponse.json({ error: 'Moderator không thể sửa profile của Admin' }, { status: 403 });
      }
    }

    let nextGdUsername: string | null | undefined =
      body.gdUsername !== undefined ? (clipText(body.gdUsername, 80) || null) : undefined;
    let nextGdVerified: boolean | undefined;
    let gdUsernameChanged = false;
    if (nextGdUsername !== undefined) {
      const prev = (current.gdUsername || '').trim().toLowerCase();
      const next = (nextGdUsername || '').trim().toLowerCase();
      if (next !== prev) {
        nextGdVerified = false;
        gdUsernameChanged = true;
      }
    }

    if (body.avatarUrl !== undefined && !isAllowedImageRef(body.avatarUrl)) {
      return NextResponse.json({ error: 'Avatar URL không hợp lệ.' }, { status: 400 });
    }
    if (body.coverUrl !== undefined && !isAllowedImageRef(body.coverUrl)) {
      return NextResponse.json({ error: 'Cover URL không hợp lệ.' }, { status: 400 });
    }
    if (
      body.avatarUrl !== undefined &&
      !localUploadRefAllowedForProfile(body.avatarUrl, current.id, auth.userId, isStaff)
    ) {
      return NextResponse.json({ error: 'Avatar URL không thuộc tài khoản này.' }, { status: 403 });
    }
    if (
      body.coverUrl !== undefined &&
      !localUploadRefAllowedForProfile(body.coverUrl, current.id, auth.userId, isStaff)
    ) {
      return NextResponse.json({ error: 'Cover URL không thuộc tài khoản này.' }, { status: 403 });
    }

    const nextAvatar =
      body.avatarUrl !== undefined ? clipText(body.avatarUrl, 500) : undefined;
    const nextCover =
      body.coverUrl !== undefined ? clipText(body.coverUrl, 500) : undefined;
    const staleRefs: string[] = [];
    if (nextAvatar !== undefined && nextAvatar !== (current.avatarUrl || '') && current.avatarUrl) {
      staleRefs.push(current.avatarUrl);
    }
    if (nextCover !== undefined && nextCover !== (current.coverUrl || '') && current.coverUrl) {
      staleRefs.push(current.coverUrl);
    }

    let nextProfileConfig = body.profileConfig !== undefined ? body.profileConfig : undefined;
    if (nextProfileConfig !== undefined) {
      if (typeof nextProfileConfig !== 'object' || nextProfileConfig === null || Array.isArray(nextProfileConfig)) {
        return NextResponse.json({ error: 'Cấu hình profile không hợp lệ.' }, { status: 400 });
      }
      const serialized = JSON.stringify(nextProfileConfig);
      if (serialized.length > 16_384) {
        return NextResponse.json({ error: 'Dung lượng cấu hình profile quá lớn (tối đa 16KB).' }, { status: 400 });
      }
      const currentCfgObj = (current.profileConfig as Record<string, any>) || {};
      const { gdVerifySession: _clientInjected, ...cleanNextCfg } = nextProfileConfig as Record<string, any>;
      nextProfileConfig = (!gdUsernameChanged && currentCfgObj.gdVerifySession)
        ? { ...cleanNextCfg, gdVerifySession: currentCfgObj.gdVerifySession }
        : cleanNextCfg;
    }

    if (gdUsernameChanged && nextProfileConfig === undefined && current.profileConfig && typeof current.profileConfig === "object" && !Array.isArray(current.profileConfig)) {
      const { gdVerifySession: _cleared, ...restCfg } = current.profileConfig as Record<string, any>;
      nextProfileConfig = restCfg;
    }

    if (body.profileMode !== undefined) {
      const baseCfg = (nextProfileConfig !== undefined ? nextProfileConfig : ((current.profileConfig as Record<string, any>) || {})) || {};
      nextProfileConfig = {
        ...baseCfg,
        profileMode: body.profileMode === 'light' ? 'light' : 'dark',
      };
    }

    if (body.bio !== undefined && body.bio !== null) {
      const bioText = String(body.bio).trim();
      if (bioText.length > 0) {
        const bioCheck = validateBioContent(bioText);
        if (!bioCheck.ok) {
          return NextResponse.json({ error: bioCheck.errorVi }, { status: 400 });
        }
      }
    }

    let nextCountry: string | null | undefined = undefined;
    if (body.country !== undefined) {
      if (body.country === null || !String(body.country).trim()) {
        nextCountry = null;
      } else {
        const locCheck = validateLocation(String(body.country));
        if (!locCheck.ok) {
          return NextResponse.json({ error: locCheck.error || 'Vị trí không hợp lệ' }, { status: 400 });
        }
        nextCountry = locCheck.normalized;
      }
    }

    const updated = await prisma.user.update({
      where: { id: current.id },
      data: {
        displayName: body.displayName !== undefined ? (clipText(body.displayName, 32)?.trim() || null) : undefined,
        bio: body.bio !== undefined ? clipText(body.bio, 2000) : undefined,
        avatarUrl: nextAvatar,
        coverUrl: nextCover,
        country: nextCountry !== undefined ? nextCountry : undefined,
        gdUsername: nextGdUsername,
        gdVerified: nextGdVerified,
        ...(gdUsernameChanged ? {
          gdStatsUpdatedAt: null,
          gdHasGlobalRank: true,
          gdStars: 0,
          gdMoons: 0,
          gdDemons: 0,
          gdIconSet: Prisma.DbNull,
          activityPoints: 0,
          activityPrevStars: 0,
          activityPrevMoons: 0,
          activityPrevDemons: 0,
        } : {}),
        discordTag: undefined,
        profileConfig: nextProfileConfig !== undefined ? nextProfileConfig : undefined,
        profileTheme: body.profileTheme !== undefined ? body.profileTheme : undefined,
        displayedBadgeIds: Array.isArray(body.displayedBadgeIds) ? body.displayedBadgeIds.filter((x: any) => typeof x === 'string').slice(0, 3) : undefined,
        hideAllBadges: body.hideAllBadges !== undefined ? Boolean(body.hideAllBadges) : undefined,
        nameColor: body.nameColor !== undefined ? (clipText(body.nameColor, 30)?.trim() || null) : undefined,
        nameGradient: body.nameGradient !== undefined ? (clipText(body.nameGradient, 120)?.trim() || null) : undefined,
        nameGlow: body.nameGlow !== undefined ? (clipText(body.nameGlow, 160)?.trim() || null) : undefined,
        hideSupporterPublic: body.hideSupporterPublic !== undefined ? Boolean(body.hideSupporterPublic) : undefined,
        nameFont: body.nameFont !== undefined ? (clipText(body.nameFont, 50)?.trim() || null) : undefined,
        inputDevice:
          body.inputDevice !== undefined
            ? (() => {
                const allowed = new Set(['MOUSE', 'KEYBOARD', 'SAYO', 'TOUCH', 'PSYCHIC']);
                const parts = String(body.inputDevice || '')
                  .split(',')
                  .map((s) => s.trim().toUpperCase())
                  .filter((s) => allowed.has(s));
                const unique = Array.from(new Set(parts));
                return unique.length > 0 ? unique.join(',') : null;
              })()
            : undefined,
        defaultProfileMode:
          body.defaultProfileMode !== undefined &&
          ['CLASSIC', 'PLATFORMER', 'CHALLENGE', 'CREATOR', 'STARS', 'MOONS', 'DEMONS', 'ACTIVITY'].includes(String(body.defaultProfileMode))
            ? String(body.defaultProfileMode)
            : undefined,
        featuredCreatedLevelIds: Array.isArray(body.featuredCreatedLevelIds)
          ? body.featuredCreatedLevelIds.filter((x: any) => typeof x === 'string').slice(0, 50)
          : undefined,
      },
      select: {
        displayName: true,
        bio: true,
        avatarUrl: true,
        coverUrl: true,
        country: true,
        gdUsername: true,
        gdVerified: true,
        discordTag: true,
        profileConfig: true,
        profileTheme: true,
        displayedBadgeIds: true,
        hideAllBadges: true,
        nameColor: true,
        nameGradient: true,
        nameGlow: true,
        nameFont: true,
        inputDevice: true,
        defaultProfileMode: true,
        featuredCreatedLevelIds: true,
      }
    });

    if (nextGdUsername !== undefined) {
      void autoLinkUserCreatedLevels(current.id, nextGdUsername, current.username).catch(() => {});
      void recalculateCreatorPoints(current.id).catch(() => {});
    }

    if (staleRefs.length > 0) {
      const stillUsed = await prisma.user.findMany({
        where: {
          id: { not: current.id },
          OR: [{ avatarUrl: { in: staleRefs } }, { coverUrl: { in: staleRefs } }],
        },
        select: { avatarUrl: true, coverUrl: true },
      });
      const used = new Set(
        stillUsed.flatMap((row) => [row.avatarUrl, row.coverUrl]).filter((url): url is string => Boolean(url))
      );
      const ownedKeys = staleRefs
        .filter((url) => !used.has(url))
        .flatMap((url) => uploadthingKeysFromRef(url))
        .filter((key) => uploadKeyBelongsToUser(key, current.id));
      if (ownedKeys.length > 0) {
        void deleteUploadthingKeys(ownedKeys).catch(() => {});
      }
    }

    clearLeaderboardCache();
    if (updated.profileConfig && typeof updated.profileConfig === "object" && !Array.isArray(updated.profileConfig)) {
      const { gdVerifySession: _hidden, ...safeCfg } = updated.profileConfig as Record<string, any>;
      (updated as any).profileConfig = safeCfg;
    }
    return NextResponse.json({ success: true, updated });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return publicApiError(error, 'Lỗi cập nhật profile.', 500);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ username: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    const auth = await requireAuth();
    const { username } = await params;
    const targetUser = await prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      select: { id: true, username: true, role: true },
    });
    if (!targetUser) {
      return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
    }

    const isSelf = auth.username.toLowerCase() === username.toLowerCase();
    const isAdmin = auth.role === 'ADMIN';
    if (!isSelf && !isAdmin) {
      return NextResponse.json({ error: 'Không có quyền xoá tài khoản này.' }, { status: 403 });
    }

    const body = await req.json();
    const reason = body?.reason || '';
    if (!reason || !reason.trim()) {
      return NextResponse.json({ error: 'Vui lòng nhập lý do xoá tài khoản.' }, { status: 400 });
    }

    const password = typeof body?.password === 'string' ? body.password : undefined;
    const result = await deleteUserAccount(auth.userId, targetUser.id, reason, { password });
    if ('error' in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json({ success: true, message: 'Đã xoá tài khoản thành công.' });
  } catch (error: any) {
    if (error?.message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return publicApiError(error, 'Lỗi xoá tài khoản.', 500);
  }
}




