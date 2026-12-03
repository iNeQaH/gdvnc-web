import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { RecordStatus } from '@prisma/client';
import { MAX_LEVEL_CATEGORY_TAGS, normalizeTagList } from '@/lib/levelTagsCatalog';
import { bustPublicCache, CACHE_TAGS } from '@/lib/publicCache';
import { clipReviewNote } from '@/lib/reviewNote';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let admin;
  try {
    admin = await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const body = await req.json();
    const { action, rejectReason, tagColors } = body;
    if (!['APPROVE', 'REJECT'].includes(action)) {
      return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
    }

    const suggestion = await prisma.levelTagSuggestion.findUnique({
      where: { id },
      include: { level: { select: { id: true, name: true, gdLevelId: true } } },
    });
    if (!suggestion) {
      return NextResponse.json({ error: 'Không tìm thấy gợi ý tag.' }, { status: 404 });
    }
    if (suggestion.status !== RecordStatus.PENDING) {
      return NextResponse.json({ error: 'Gợi ý này đã được xử lý.' }, { status: 400 });
    }

    const note = clipReviewNote(rejectReason);

    if (action === 'REJECT') {
      const updated = await prisma.levelTagSuggestion.update({
        where: { id },
        data: {
          status: RecordStatus.REJECTED,
          rejectReason: note || 'Không phù hợp.',
          reviewerId: admin.userId,
          reviewedAt: new Date(),
        },
      });
      await prisma.notification.create({
        data: {
          userId: suggestion.userId,
          title: 'Gợi ý Tag bị từ chối',
          message: `Gợi ý tag cho "${suggestion.level.name}" đã bị từ chối.${note ? ` Lý do: ${note}` : ''}`,
        },
      });
      return NextResponse.json({ success: true, suggestion: updated });
    }

    const approvedNames = normalizeTagList(body.tagNames ?? suggestion.tagNames);
    const colorMap: Record<string, string> = tagColors && typeof tagColors === 'object' ? tagColors : {};
    const savedGroups =
      suggestion.tagGroups && typeof suggestion.tagGroups === 'object' && !Array.isArray(suggestion.tagGroups)
        ? (suggestion.tagGroups as Record<string, string>)
        : {};
    const bodyGroups =
      body.tagGroups && typeof body.tagGroups === 'object' && !Array.isArray(body.tagGroups)
        ? (body.tagGroups as Record<string, string>)
        : {};
    const groupMap: Record<string, string> = { ...savedGroups, ...bodyGroups };

    const existingAssignments = await prisma.levelTagAssignment.findMany({
      where: { levelId: suggestion.levelId },
      select: { tagId: true },
    });
    let remainingSlots = Math.max(0, MAX_LEVEL_CATEGORY_TAGS - existingAssignments.length);

    for (const rawName of approvedNames) {
      if (remainingSlots <= 0) break;
      let tag = await prisma.levelCategoryTag.findFirst({
        where: { name: { equals: rawName, mode: 'insensitive' } },
      });
      if (!tag) {
        const pickedColor = colorMap[rawName] && /^#[0-9a-fA-F]{3,8}$/.test(colorMap[rawName])
          ? colorMap[rawName]
          : '#3b82f6';
        const rawGroup = groupMap[rawName] ?? groupMap[rawName.toLowerCase()];
        const pickedGroup = rawGroup === 'STYLE' || rawGroup === 'GAMEPLAY' ? rawGroup : 'GAMEPLAY';
        tag = await prisma.levelCategoryTag.create({
          data: {
            name: rawName,
            group: pickedGroup,
            color: pickedColor,
            icon: 'Tag',
          },
        });
      }
      const already = existingAssignments.some((a) => a.tagId === tag!.id);
      if (!already) {
        await prisma.levelTagAssignment.createMany({
          data: [{ levelId: suggestion.levelId, tagId: tag.id }],
          skipDuplicates: true,
        });
        existingAssignments.push({ tagId: tag.id });
        remainingSlots--;
      }
    }

    const updated = await prisma.levelTagSuggestion.update({
      where: { id },
      data: {
        status: RecordStatus.APPROVED,
        rejectReason: note || null,
        reviewerId: admin.userId,
        reviewedAt: new Date(),
      },
    });

    await prisma.notification.create({
      data: {
        userId: suggestion.userId,
        title: 'Gợi ý Tag đã được duyệt',
        message: `Các tag (${approvedNames.join(', ')}) cho "${suggestion.level.name}" đã được thêm.`,
      },
    });

    bustPublicCache(CACHE_TAGS.levels);
    return NextResponse.json({ success: true, suggestion: updated });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi xử lý gợi ý tag', 500);
  }
}
