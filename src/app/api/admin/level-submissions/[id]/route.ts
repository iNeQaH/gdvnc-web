import { isBrowserSameOriginFetch } from '@/lib/origin';
import { publicApiError } from '@/lib/apiError';
import { requireAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { RecordStatus, LevelMode } from '@prisma/client';
import { upsertLevelFromForm } from '@/lib/upsertLevel';
import { clipReviewNote, notifyWithNote } from '@/lib/reviewNote';
import { resolveStaffReviewerId } from '@/lib/reviewerDisplay';
import { normalizeMinPercent } from '@/lib/ScoringEngine';
import { clipText, isHttpsUrl } from '@/lib/validate';
import { assignCategoryTagsToLevel, linkLdmVariantOnApprove } from '@/lib/levelTagSync';
import { normalizeTagList } from '@/lib/levelTagsCatalog';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let admin;
  try { admin = await requireAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { id } = await params;
    const body = await req.json();
    const { action, rejectReason, reviewerId: bodyReviewerId } = body;
    const note = clipReviewNote(rejectReason);

    if (!['APPROVE', 'REJECT', 'EDIT'].includes(action)) {
      return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
    }

    const submission = await prisma.levelSubmission.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, username: true, gdUsername: true } },
      },
    });
    if (!submission) {
      return NextResponse.json({ error: 'Không tìm thấy yêu cầu thêm level.' }, { status: 404 });
    }

    if (submission.status !== RecordStatus.PENDING) {
      return NextResponse.json({ error: 'Submit này đã được xử lý.' }, { status: 400 });
    }

    if (action === 'EDIT') {
      const parseOptionalInt = (v: unknown) => {
        if (v === '' || v === null || v === undefined) return null;
        const n = Number.parseInt(String(v), 10);
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      const rawGdId = body.gdLevelId !== undefined ? Number.parseInt(String(body.gdLevelId), 10) : submission.gdLevelId;
      if (!Number.isFinite(rawGdId) || rawGdId <= 0) {
        return NextResponse.json({ error: 'GD Level ID không hợp lệ.' }, { status: 400 });
      }
      const nextFace = body.difficultyFace !== undefined ? Number.parseInt(String(body.difficultyFace), 10) : submission.difficultyFace;

      const updated = await prisma.levelSubmission.update({
        where: { id },
        data: {
          gdLevelId: rawGdId,
          videoUrl: body.videoUrl !== undefined ? (isHttpsUrl(body.videoUrl) ? clipText(body.videoUrl, 500) : null) : submission.videoUrl,
          minPercent: body.minPercent !== undefined ? normalizeMinPercent(body.minPercent, 100) : submission.minPercent,
          placement: body.placement !== undefined ? parseOptionalInt(body.placement) : submission.placement,
          vnPlacement: body.vnPlacement !== undefined ? parseOptionalInt(body.vnPlacement) : submission.vnPlacement,
          mode: body.mode === 'PLATFORMER' ? LevelMode.PLATFORMER : body.mode === 'CLASSIC' ? LevelMode.CLASSIC : submission.mode,
          isVN: body.isVN !== undefined ? Boolean(body.isVN) : submission.isVN,
          isChallenge: body.isChallenge !== undefined ? Boolean(body.isChallenge) : submission.isChallenge,
          isDemonList: body.isDemonList !== undefined ? Boolean(body.isDemonList) : submission.isDemonList,
          isSlop: body.isSlop !== undefined ? Boolean(body.isSlop) : submission.isSlop,
          isLdm: body.isLdm !== undefined ? Boolean(body.isLdm) : submission.isLdm,
          ldmParentGdId: body.ldmParentGdId !== undefined ? parseOptionalInt(body.ldmParentGdId) : submission.ldmParentGdId,
          categoryTags: body.categoryTags !== undefined ? normalizeTagList(body.categoryTags) : submission.categoryTags,
          difficultyFace: Number.isFinite(nextFace) ? Math.max(0, Math.min(14, nextFace)) : submission.difficultyFace,
          ratingType: body.ratingType !== undefined ? (clipText(body.ratingType, 20) || 'NONE') : submission.ratingType,
        },
      });

      return NextResponse.json({ success: true, submission: updated });
    }

    const reviewerId = await resolveStaffReviewerId(admin, bodyReviewerId);

    if (action === 'REJECT') {
      const updated = await prisma.levelSubmission.update({
        where: { id },
        data: {
          status: RecordStatus.REJECTED,
          rejectReason: note || 'Không đạt quy chuẩn.',
          reviewerId,
          reviewedAt: new Date(),
        },
      });
      await prisma.notification.create({
        data: {
          userId: submission.userId,
          title: 'Submit Level Bị Từ Chối',
          message: note || 'Không đạt quy chuẩn.',
        },
      });
      return NextResponse.json({ success: true, submission: updated });
    }

    let resultName = `ID ${submission.gdLevelId}`;
    if (submission.isLdm && submission.ldmParentGdId) {
      const linked = await linkLdmVariantOnApprove({
        parentGdLevelId: submission.ldmParentGdId,
        ldmGdLevelId: submission.gdLevelId,
        adminId: admin.userId,
      });
      resultName = `${linked.parentName} (LDM)`;
    } else {
      const result = await upsertLevelFromForm({
        gdLevelId: submission.gdLevelId,
        creatorName: submission.user?.gdUsername || submission.user?.username || undefined,
        videoUrl: submission.videoUrl || '',
        minPercent: submission.minPercent,
        placement: submission.placement,
        vnPlacement: submission.vnPlacement,
        mode: submission.mode,
        isVN: submission.isVN,
        isChallenge: submission.isChallenge,
        difficultyFace: submission.difficultyFace,
        ratingType: submission.ratingType,
      });
      resultName = result.name;

      const lvl = await prisma.level.update({
        where: { gdLevelId: submission.gdLevelId },
        data: { creatorId: submission.userId },
        select: { id: true },
      });
      if (submission.categoryTags?.length) {
        await assignCategoryTagsToLevel(lvl.id, submission.categoryTags, body.tagColors);
      }
    }

    const updated = await prisma.levelSubmission.update({
      where: { id },
      data: {
        status: RecordStatus.APPROVED,
        rejectReason: note || null,
        reviewerId,
        reviewedAt: new Date(),
      },
    });

    await prisma.notification.create({
      data: {
        userId: submission.userId,
        title: 'Submit Level đã được duyệt',
        message: notifyWithNote(
          `Level "${resultName}" (ID ${submission.gdLevelId}) đã được thêm vào danh sách.`,
          note
        ),
      },
    });

    return NextResponse.json({ success: true, submission: updated });
  } catch (error: any) {
    return publicApiError(error, 'Lỗi xử lý submit level', 500);
  }
}
