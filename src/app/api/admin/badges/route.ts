import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { requireAdmin, requireSuperAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { seedSystemBadges } from '@/lib/ensureSchema';
import { clearLeaderboardCache } from '@/lib/leaderboard';

export async function GET() {
  try { await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    await seedSystemBadges(prisma);

    let badges = await prisma.badge.findMany({
      include: { badgeCategory: true },
      orderBy: [{ sortOrder: 'desc' }, { createdAt: 'asc' }],
    });

    return NextResponse.json({ success: true, badges });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi server', 500);
  }
}

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try { await requireSuperAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { name, description, imageUrl, color, color2, effect, glow, categoryId, sortOrder } = await req.json();
    if (!name) return NextResponse.json({ error: 'Tên huy hiệu là bắt buộc.' }, { status: 400 });

    const last = await prisma.badge.findFirst({ orderBy: { sortOrder: 'desc' } });
    let parsedSortOrder = (last?.sortOrder || 0) + 10;
    if (sortOrder !== undefined && sortOrder !== null && sortOrder !== '') {
      const val = parseInt(sortOrder, 10);
      if (!isNaN(val)) parsedSortOrder = val;
    }

    const badge = await prisma.badge.create({
      data: {
        name,
        description,
        icon: imageUrl || 'star',
        color: color || '#FFD700',
        color2: color2 || null,
        effect: effect && effect !== 'glow' ? effect : 'none',
        glowColor: null,
        categoryId: categoryId || null,
        sortOrder: parsedSortOrder,
      },
      include: { badgeCategory: true },
    });
    return NextResponse.json({ success: true, badge });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi tạo huy hiệu', 500);
  }
}

export async function PATCH(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try { await requireSuperAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { orderedIds } = await req.json();
    if (!Array.isArray(orderedIds)) return NextResponse.json({ error: 'Mảng ID không hợp lệ' }, { status: 400 });
    const total = orderedIds.length;
    await prisma.$transaction(
      orderedIds.map((id: string, index: number) => 
        prisma.badge.update({ where: { id }, data: { sortOrder: (total - index) * 10 } })
      )
    );
    clearLeaderboardCache();
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi server', 500);
  }
}
