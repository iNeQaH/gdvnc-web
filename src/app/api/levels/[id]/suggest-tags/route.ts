import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { MAX_LEVEL_CATEGORY_TAGS, normalizeTagList } from '@/lib/levelTagsCatalog';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let auth;
  try {
    auth = await requireAuth();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const limited = rateLimit(`suggest-tags:${auth.userId}`, 10, 60_000);
  if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

  try {
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { id: true, gdVerified: true, role: true },
    });
    const isStaff = user?.role === 'ADMIN' || user?.role === 'MODERATOR';
    if (!user || (!user.gdVerified && !isStaff)) {
      return NextResponse.json(
        { error: 'Bạn cần xác minh tài khoản Geometry Dash để gợi ý tag.' },
        { status: 403 }
      );
    }

    const { id: levelId } = await params;
    const level = await prisma.level.findUnique({
      where: { id: levelId },
      include: {
        tagAssignments: { include: { tag: { select: { name: true } } } },
      },
    });
    if (!level) {
      return NextResponse.json({ error: 'Không tìm thấy level.' }, { status: 404 });
    }

    const body = await req.json();
    const incoming = normalizeTagList(body.tagNames);
    if (incoming.length === 0) {
      return NextResponse.json({ error: 'Vui lòng chọn hoặc nhập ít nhất 1 tag hợp lệ (tối đa 15 ký tự).' }, { status: 400 });
    }

    const existingNames = new Set(
      level.tagAssignments.map((a) => a.tag.name.toLowerCase())
    );
    const filtered = incoming.filter((t) => !existingNames.has(t.toLowerCase()));
    if (filtered.length === 0) {
      return NextResponse.json({ error: 'Các tag này đã có trên level.' }, { status: 400 });
    }

    if (level.tagAssignments.length + filtered.length > MAX_LEVEL_CATEGORY_TAGS) {
      return NextResponse.json(
        { error: `Mỗi level chỉ có tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag category.` },
        { status: 400 }
      );
    }

    const rawGroups = body.tagGroups && typeof body.tagGroups === 'object' ? body.tagGroups : {};
    const cleanTagGroups: Record<string, 'GAMEPLAY' | 'STYLE'> = {};
    for (const tagName of filtered) {
      const candidate = rawGroups[tagName] ?? rawGroups[tagName.toLowerCase()];
      if (candidate === 'STYLE' || candidate === 'GAMEPLAY') {
        cleanTagGroups[tagName] = candidate;
      }
    }

    const suggestion = await prisma.levelTagSuggestion.create({
      data: {
        levelId: level.id,
        userId: user.id,
        tagNames: filtered,
        tagGroups: Object.keys(cleanTagGroups).length > 0 ? cleanTagGroups : undefined,
      },
    });

    return NextResponse.json({ success: true, suggestion });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi gửi gợi ý tag', 500);
  }
}
