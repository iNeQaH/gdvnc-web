import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSessionUser, requireActiveUser } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';

export const dynamic = 'force-dynamic';

async function resolveLevelId(rawId: string): Promise<string | null> {
  const num = Number(rawId);
  const level = await prisma.level.findFirst({
    where: Number.isInteger(num) && num > 0
      ? { OR: [{ id: rawId }, { gdLevelId: num }] }
      : { id: rawId },
    select: { id: true },
  });
  return level?.id ?? null;
}

async function buildRatingSummary(levelId: string, viewerId?: string | null) {
  const [agg, mine] = await Promise.all([
    prisma.levelRating.aggregate({
      where: { levelId },
      _avg: { score: true },
      _count: { score: true },
    }),
    viewerId
      ? prisma.levelRating.findUnique({
          where: { levelId_userId: { levelId, userId: viewerId } },
          select: { score: true },
        })
      : Promise.resolve(null),
  ]);

  const count = agg._count.score || 0;
  const average = count > 0 && agg._avg.score != null
    ? Number(agg._avg.score.toFixed(1))
    : null;

  return {
    average,
    count,
    userScore: mine?.score ?? null,
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const levelId = await resolveLevelId(id);
    if (!levelId) {
      return NextResponse.json({ error: 'Không tìm thấy màn chơi.' }, { status: 404 });
    }
    const session = await getSessionUser();
    const summary = await buildRatingSummary(levelId, session?.userId);
    return NextResponse.json({ success: true, ...summary }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return publicApiError(error, 'Không thể tải đánh giá màn chơi.');
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let auth;
  try {
    auth = await requireActiveUser();
  } catch (e: any) {
    if (e?.message === 'BANNED') {
      return NextResponse.json({ error: 'Tài khoản đang bị đình chỉ, không thể đánh giá.' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Vui lòng đăng nhập để đánh giá.' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const levelId = await resolveLevelId(id);
    if (!levelId) {
      return NextResponse.json({ error: 'Không tìm thấy màn chơi.' }, { status: 404 });
    }

    const body = await req.json();
    const score = Number(body?.score);
    if (!Number.isInteger(score) || score < 1 || score > 10) {
      return NextResponse.json({ error: 'Điểm đánh giá phải từ 1 đến 10.' }, { status: 400 });
    }

    const existing = await prisma.levelRating.findUnique({
      where: { levelId_userId: { levelId, userId: auth.userId } },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json({ error: 'Bạn đã đánh giá level này rồi và không thể sửa.' }, { status: 409 });
    }

    await prisma.levelRating.create({
      data: {
        levelId,
        userId: auth.userId,
        score,
      },
    });

    const summary = await buildRatingSummary(levelId, auth.userId);
    return NextResponse.json({ success: true, ...summary });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json({ error: 'Bạn đã đánh giá level này rồi và không thể sửa.' }, { status: 409 });
    }
    return publicApiError(error, 'Không thể lưu đánh giá.');
  }
}
