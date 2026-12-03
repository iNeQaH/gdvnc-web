import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { RecordStatus } from '@prisma/client';
import { claimLegacyRecords } from '@/lib/claimLegacyRecords';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { logAudit } from '@/lib/audit';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let auth: { userId: string };
  try {
    auth = await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const legacyName = String(body?.legacyName || '').trim();
    if (!legacyName) {
      return NextResponse.json({ error: 'Vui lòng nhập tên tài khoản cũ.' }, { status: 400 });
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { id: true, username: true, gdUsername: true },
    });
    if (!target) {
      return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
    }

    const orphanCount = await prisma.record.count({
      where: {
        userId: null,
        status: RecordStatus.APPROVED,
        legacyPlayerName: { equals: legacyName, mode: 'insensitive' },
      },
    });
    if (orphanCount === 0) {
      return NextResponse.json(
        { error: `Không tìm thấy kỷ lục cũ chưa liên kết nào cho tên "${legacyName}".` },
        { status: 404 }
      );
    }

    const { claimed } = await claimLegacyRecords(id, legacyName);
    clearLeaderboardCache();

    await prisma.notification.create({
      data: {
        userId: id,
        title: 'Đã liên kết kỷ lục cũ',
        message: `Admin đã liên kết ${claimed} kỷ lục cũ từ tài khoản "${legacyName}" vào hồ sơ của bạn.`,
      },
    });

    await logAudit(
      auth.userId,
      'CLAIM_LEGACY_RECORDS',
      {
        targetUserId: id,
        targetUsername: target.username,
        legacyName,
        claimed,
        matchedOrphans: orphanCount,
      },
      req.headers.get('x-forwarded-for') || null
    );

    return NextResponse.json({
      success: true,
      claimed,
      matchedOrphans: orphanCount,
      legacyName,
      userId: id,
      username: target.username,
    });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi liên kết kỷ lục cũ.', 500);
  }
}
