import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { ensureDefaultLevelTagsSeeded } from '@/lib/levelTagsCatalog';
import { publicApiError } from '@/lib/apiError';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureDefaultLevelTagsSeeded(prisma);
    const tags = await prisma.levelCategoryTag.findMany({
      orderBy: [{ sortOrder: 'desc' }, { name: 'asc' }],
    });
    return NextResponse.json({ success: true, tags });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi tải danh sách tag', 500);
  }
}
