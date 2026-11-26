import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { isValidTagName, MAX_TAG_NAME_LENGTH, sanitizeTagName } from '@/lib/levelTagsCatalog';
import { clipText } from '@/lib/validate';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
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
    const body = await req.json();
    const existing = await prisma.levelCategoryTag.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Không tìm thấy tag.' }, { status: 404 });
    }

    let nextName = existing.name;
    if (body.name !== undefined) {
      const clean = sanitizeTagName(body.name);
      if (!isValidTagName(clean)) {
        return NextResponse.json(
          { error: `Tên tag tối đa ${MAX_TAG_NAME_LENGTH} ký tự.` },
          { status: 400 }
        );
      }
      const dup = await prisma.levelCategoryTag.findFirst({
        where: { id: { not: id }, name: { equals: clean, mode: 'insensitive' } },
      });
      if (dup) {
        return NextResponse.json({ error: 'Tên tag đã tồn tại.' }, { status: 409 });
      }
      nextName = clean;
    }

    const tag = await prisma.levelCategoryTag.update({
      where: { id },
      data: {
        name: nextName,
        group: ['GAMEPLAY', 'STYLE', 'THEME', 'META', 'CUSTOM'].includes(String(body.group || '').toUpperCase())
          ? String(body.group).toUpperCase()
          : existing.group,
        description: body.description !== undefined ? (clipText(body.description, 300) || null) : existing.description,
        icon: body.icon !== undefined ? (clipText(body.icon, 40) || 'Tag') : existing.icon,
        color: body.color !== undefined && /^#[0-9a-fA-F]{3,8}$/.test(String(body.color)) ? String(body.color) : existing.color,
        color2: body.color2 !== undefined
          ? (/^#[0-9a-fA-F]{3,8}$/.test(String(body.color2 || '')) ? String(body.color2) : null)
          : existing.color2,
        effect: body.effect !== undefined && ['none', 'glow', 'gradient'].includes(String(body.effect))
          ? String(body.effect)
          : existing.effect,
        sortOrder: body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
          ? Number(body.sortOrder)
          : existing.sortOrder,
      },
    });

    bustPublicCache(CACHE_TAGS.levels);
    return NextResponse.json({ success: true, tag });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi cập nhật tag', 500);
  }
}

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
    await prisma.levelCategoryTag.delete({ where: { id } });
    bustPublicCache(CACHE_TAGS.levels);
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi xóa tag', 500);
  }
}
