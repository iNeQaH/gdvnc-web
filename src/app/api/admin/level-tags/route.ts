import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import {
  ensureDefaultLevelTagsSeeded,
  isValidTagName,
  MAX_TAG_NAME_LENGTH,
  sanitizeTagName,
} from '@/lib/levelTagsCatalog';
import { clipText } from '@/lib/validate';

export async function GET() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await ensureDefaultLevelTagsSeeded(prisma);
    const tags = await prisma.levelCategoryTag.findMany({
      orderBy: [{ sortOrder: 'desc' }, { name: 'asc' }],
      include: { _count: { select: { levels: true } } },
    });
    return NextResponse.json({ success: true, tags });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi tải tag category', 500);
  }
}

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const name = sanitizeTagName(body.name);
    if (!isValidTagName(name)) {
      return NextResponse.json(
        { error: `Tên tag tối đa ${MAX_TAG_NAME_LENGTH} ký tự (chữ, số, khoảng trắng và - + . / & ' ! ?).` },
        { status: 400 }
      );
    }

    const existing = await prisma.levelCategoryTag.findFirst({
      where: { name: { equals: name, mode: 'insensitive' } },
    });
    if (existing) {
      return NextResponse.json({ error: 'Tag này đã tồn tại.' }, { status: 409 });
    }

    const group = ['GAMEPLAY', 'STYLE', 'THEME', 'META', 'CUSTOM'].includes(String(body.group || '').toUpperCase())
      ? String(body.group).toUpperCase()
      : 'CUSTOM';

    const tag = await prisma.levelCategoryTag.create({
      data: {
        name,
        group,
        description: clipText(body.description, 300) || null,
        icon: clipText(body.icon, 40) || 'Tag',
        color: /^#[0-9a-fA-F]{3,8}$/.test(String(body.color || '')) ? String(body.color) : '#3b82f6',
        color2: /^#[0-9a-fA-F]{3,8}$/.test(String(body.color2 || '')) ? String(body.color2) : null,
        effect: ['none', 'glow', 'gradient'].includes(String(body.effect || '')) ? String(body.effect) : 'none',
        sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 0,
      },
    });

    return NextResponse.json({ success: true, tag });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi tạo tag category', 500);
  }
}
