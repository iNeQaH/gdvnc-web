import { isBrowserSameOriginFetch } from '@/lib/origin';
import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ADMIN_LIST_LIMIT, parsePageParam } from '@/lib/adminQueue';
import { clipReviewNote, notifyWithNote } from '@/lib/reviewNote';
import { publicApiError } from '@/lib/apiError';

const VALID_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const;
type HelpFilterStatus = (typeof VALID_STATUSES)[number];

function parseHelpStatus(raw: string | null): HelpFilterStatus {
  const upper = (raw || 'PENDING').toUpperCase();
  return (VALID_STATUSES as readonly string[]).includes(upper) ? (upper as HelpFilterStatus) : 'PENDING';
}

export async function GET(req: Request) {
  try { await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { searchParams } = new URL(req.url);
    const page = parsePageParam(searchParams.get('page'));
    const status = parseHelpStatus(searchParams.get('status'));
    const skip = (page - 1) * ADMIN_LIST_LIMIT;
    const where = status === 'ALL' ? {} : { status };
    const orderBy =
      status === 'PENDING'
        ? [{ createdAt: 'desc' as const }]
        : [{ reviewedAt: { sort: 'desc' as const, nulls: 'last' as const } }, { createdAt: 'desc' as const }];

    const [helps, total, pendingCount, approvedCount, rejectedCount] = await Promise.all([
      prisma.helpRequest.findMany({
        where,
        orderBy,
        skip,
        take: ADMIN_LIST_LIMIT,
        include: {
          user: { select: { id: true, username: true, avatarUrl: true, gdUsername: true, gdVerified: true, supporterUntil: true } },
          reviewer: { select: { id: true, username: true, gdUsername: true } },
        },
      }),
      prisma.helpRequest.count({ where }),
      prisma.helpRequest.count({ where: { status: 'PENDING' } }),
      prisma.helpRequest.count({ where: { status: 'APPROVED' } }),
      prisma.helpRequest.count({ where: { status: 'REJECTED' } }),
    ]);

    return NextResponse.json({
      success: true,
      helps,
      counts: { pending: pendingCount, approved: approvedCount, rejected: rejectedCount },
      page,
      limit: ADMIN_LIST_LIMIT,
      total,
    });
  } catch (error: unknown) {
    return publicApiError(error, 'Không thể tải yêu cầu hỗ trợ.', 500);
  }
}

export async function PATCH(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let auth: { userId: string };
  try { auth = await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { id, action, reason } = await req.json();
    if (!id || !['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    const reviewNote = clipReviewNote(reason);
    if (action === 'REJECT' && !reviewNote) {
      return NextResponse.json({ error: 'NEED_REASON' }, { status: 400 });
    }

    const help = await prisma.helpRequest.findUnique({ where: { id } });
    if (!help) return NextResponse.json({ error: 'Not found' }, { status: 404 });

    const status = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    try {
      await prisma.helpRequest.update({
        where: { id },
        data: {
          status,
          reviewNote: reviewNote || null,
          reviewerId: auth.userId,
          reviewedAt: new Date(),
        },
      });
    } catch {
      await prisma.helpRequest.update({ where: { id }, data: { status, reviewNote: reviewNote || null } }).catch(() =>
        prisma.helpRequest.update({ where: { id }, data: { status } })
      );
    }

    if (help.userId) {
      await prisma.notification.create({
        data: {
          userId: help.userId,
          title: action === 'APPROVE' ? 'Yêu cầu hỗ trợ đã được duyệt' : 'Yêu cầu hỗ trợ bị từ chối',
          message:
            action === 'APPROVE'
              ? notifyWithNote(`Yêu cầu "${help.title}" đã được admin duyệt.`, reviewNote)
              : reviewNote || 'Yêu cầu hỗ trợ bị từ chối.',
        },
      });
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return publicApiError(error, 'Không thể cập nhật yêu cầu hỗ trợ.', 500);
  }
}
