import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const existing = await prisma.levelVariant.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Không tìm thấy liên kết bản phụ.' }, { status: 404 });
    }

    await prisma.levelVariant.delete({ where: { id } });
    bustPublicCache(CACHE_TAGS.levels);
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi xóa liên kết bản phụ', 500);
  }
}
