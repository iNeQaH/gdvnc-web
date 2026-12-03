import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { RecordStatus } from '@prisma/client';
import { clearLeaderboardCache } from '@/lib/leaderboard';

export async function GET(req: Request) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || '').trim();
    if (!q) {
      return NextResponse.json({ success: true, players: [] });
    }

    const grouped = await prisma.record.groupBy({
      by: ['legacyPlayerName'],
      where: {
        userId: null,
        status: RecordStatus.APPROVED,
        legacyPlayerName: { contains: q, mode: 'insensitive' },
      },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 12,
    });

    const players = grouped
      .filter((g) => Boolean(g.legacyPlayerName))
      .map((g) => ({
        name: g.legacyPlayerName as string,
        count: g._count.id,
      }));

    return NextResponse.json({ success: true, players });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi tìm kiếm người chơi cũ.', 500);
  }
}

export async function DELETE(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { name } = await req.json();
    const player = String(name || '').trim();
    if (!player) {
      return NextResponse.json({ error: 'Thiếu tên người chơi.' }, { status: 400 });
    }

    const result = await prisma.record.deleteMany({
      where: {
        userId: null,
        status: RecordStatus.APPROVED,
        legacyPlayerName: { equals: player, mode: 'insensitive' },
      },
    });

    clearLeaderboardCache();
    return NextResponse.json({ success: true, deleted: result.count });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi xoá người chơi cũ.', 500);
  }
}
