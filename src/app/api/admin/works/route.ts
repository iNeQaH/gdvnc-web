import { publicApiError } from '@/lib/apiError';
import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { RecordStatus } from '@prisma/client';
import {
  ADMIN_LIST_LIMIT,
  parsePageParam,
  parseQueueStatusParam,
  queueFilterTotal,
} from '@/lib/adminQueue';
import { REVIEWER_SELECT, reviewerNameFrom } from '@/lib/reviewerDisplay';

export async function GET(req: Request) {
  try { await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { searchParams } = new URL(req.url);
    const status = parseQueueStatusParam(searchParams.get('status'));
    const page = parsePageParam(searchParams.get('page'));
    const skip = (page - 1) * ADMIN_LIST_LIMIT;
    const q = searchParams.get('q') || '';
    const sort = searchParams.get('sort') || 'newest';
    const isChallengeParam = searchParams.get('isChallenge');

    const whereClause: any = status ? { status } : {};
    if (isChallengeParam === 'true') {
      whereClause.isChallenge = true;
    } else if (isChallengeParam === 'false') {
      whereClause.isChallenge = false;
    }

    if (q) {
      whereClause.OR = [
        { levelName: { contains: q, mode: 'insensitive' } },
        { user: { username: { contains: q, mode: 'insensitive' } } },
        { user: { gdUsername: { contains: q, mode: 'insensitive' } } }
      ];
    }

    const [works, grouped] = await Promise.all([
      prisma.creatorWork.findMany({
        where: whereClause,
        include: {
          user: {
            select: { username: true, id: true, avatarUrl: true, gdUsername: true, supporterUntil: true },
          },
          reviewer: { select: REVIEWER_SELECT },
        },
        orderBy: sort === 'oldest'
          ? (status === RecordStatus.PENDING ? { submittedAt: 'asc' } : { reviewedAt: 'asc' })
          : (status === RecordStatus.PENDING ? { submittedAt: 'desc' } : { reviewedAt: 'desc' }),
        skip,
        take: ADMIN_LIST_LIMIT,
      }),
      prisma.creatorWork.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    const countMap = Object.fromEntries(grouped.map((row) => [row.status, row._count._all]));
    const counts = {
      pending: countMap[RecordStatus.PENDING] || 0,
      approved: countMap[RecordStatus.APPROVED] || 0,
      rejected: countMap[RecordStatus.REJECTED] || 0,
    };

    const gdIds = [...new Set(works.map((w) => w.gdLevelId).filter((id): id is number => typeof id === 'number' && id > 0))];
    const linkedLevels = gdIds.length
      ? await prisma.level.findMany({
          where: { gdLevelId: { in: gdIds } },
          select: {
            gdLevelId: true,
            name: true,
            creatorName: true,
            difficulty: true,
            difficultyFace: true,
            ratingType: true,
            mode: true,
            isVN: true,
            isChallenge: true,
            placement: true,
            vnPlacement: true,
            tagAssignments: {
              select: { tag: { select: { id: true, name: true, color: true } } },
            },
          },
        })
      : [];
    const linkedByGd = new Map(linkedLevels.map((lvl) => [lvl.gdLevelId, lvl]));

    return NextResponse.json({
      success: true,
      works: works.map((work) => {
        const linkedLevel = work.gdLevelId ? linkedByGd.get(work.gdLevelId) || null : null;
        const base = work.status === RecordStatus.PENDING ? work : { ...work, imageUrl: null };
        return { ...base, linkedLevel, reviewerName: reviewerNameFrom(work.reviewer) };
      }),
      counts,
      page,
      limit: ADMIN_LIST_LIMIT,
      total: queueFilterTotal(counts, status),
    });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi server', 500);
  }
}
