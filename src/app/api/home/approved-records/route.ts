import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { RecordStatus } from '@prisma/client';
import { publicApiError } from '@/lib/apiError';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawLimit = Number.parseInt(searchParams.get('limit') || '15', 10);
    const rawOffset = Number.parseInt(searchParams.get('offset') || '0', 10);
    const typeParam = searchParams.get('type');
    const limit = Number.isFinite(rawLimit) ? Math.min(20, Math.max(1, rawLimit)) : 15;
    const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;

    const whereClause: any = {
      status: RecordStatus.APPROVED,
      OR: [{ userId: null }, { user: { isBanned: false } }],
    };
    if (typeParam === 'challenge') {
      whereClause.level = { isChallenge: true };
    } else if (typeParam === 'demon') {
      whereClause.level = { isChallenge: false };
    }

    const rows = await prisma.record.findMany({
      where: whereClause,
      orderBy: [
        { reviewedAt: { sort: 'desc', nulls: 'last' } },
        { submittedAt: 'desc' },
        { id: 'desc' },
      ],
      skip: offset,
      take: limit + 1,
      select: {
        id: true,
        videoUrl: true,
        rawProofUrl: true,
        hz: true,
        fps: true,
        device: true,
        legacyPlayerName: true,
        reviewedAt: true,
        submittedAt: true,
        user: {
          select: {
            username: true,
            displayName: true,
            gdUsername: true,
          },
        },
        level: {
          select: {
            gdLevelId: true,
            name: true,
            creatorName: true,
            placement: true,
            vnPlacement: true,
            isVN: true,
            isChallenge: true,
          },
        },
      },
    });

    const hasMore = rows.length > limit;
    const records = hasMore ? rows.slice(0, limit) : rows;

    return NextResponse.json(
      { success: true, records, hasMore },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0' } }
    );
  } catch (error: any) {
    return publicApiError(error, 'Lỗi tải nhật ký kỷ lục.', 500);
  }
}
