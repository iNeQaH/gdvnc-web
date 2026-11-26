import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { publicApiError } from '@/lib/apiError';
import { RecordStatus } from '@prisma/client';
import { parseQueueStatusParam, parsePageParam, ADMIN_LIST_LIMIT } from '@/lib/adminQueue';

export async function GET(req: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const status = parseQueueStatusParam(searchParams.get('status'));
    const page = parsePageParam(searchParams.get('page'));
    const skip = (page - 1) * ADMIN_LIST_LIMIT;

    const where = status ? { status } : {};
    const [suggestions, grouped] = await Promise.all([
      prisma.levelTagSuggestion.findMany({
        where,
        include: {
          level: { select: { id: true, gdLevelId: true, name: true, placement: true } },
          user: { select: { id: true, username: true, gdUsername: true, avatarUrl: true } },
        },
        orderBy: status === RecordStatus.PENDING ? { createdAt: 'asc' } : { reviewedAt: 'desc' },
        skip,
        take: ADMIN_LIST_LIMIT,
      }),
      prisma.levelTagSuggestion.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
    ]);

    const countMap = Object.fromEntries(grouped.map((r) => [r.status, r._count._all]));
    return NextResponse.json({
      success: true,
      suggestions,
      counts: {
        pending: countMap[RecordStatus.PENDING] || 0,
        approved: countMap[RecordStatus.APPROVED] || 0,
        rejected: countMap[RecordStatus.REJECTED] || 0,
      },
    });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi tải gợi ý tag', 500);
  }
}
