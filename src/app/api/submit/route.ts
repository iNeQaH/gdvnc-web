import { requireAuth } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { RecordStatus } from '@prisma/client';
import { getClientIp } from '@/lib/requestIp';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { clipText, isHttpsUrl } from '@/lib/validate';
import { estimateDataUrlBytes } from '@/lib/profileEmbed';
import { storeDataUrlAsImage } from '@/lib/workImages';
import { isAllowedImageRef } from '@/lib/uploadthing';
import { getOrCreateStubLevel } from '@/lib/upsertLevel';
import { normalizeMinPercent } from '@/lib/ScoringEngine';
import { normalizeTagList } from '@/lib/levelTagsCatalog';
import {
  parseSubmitFps,
  parseSubmitGdLevelId,
  parseSubmitHz,
  parseSubmitProgress,
  parseSubmitTimeMs,
} from '@/lib/submitValidation';
import { publicApiError } from '@/lib/apiError';
import { isBrowserSameOriginFetch } from '@/lib/origin';

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 403 });
  }

  let auth;
  try {
    auth = await requireAuth();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const limited = rateLimit(`submit:${auth.userId}`, 12, 60_000);
  if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

  try {
    const body = await req.json();
    const { type, ...data } = body;
    const userId = auth.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, gdUsername: true, role: true, supporterUntil: true, gdVerified: true },
    });
    if (!user) return NextResponse.json({ error: 'Không tìm thấy tài khoản người dùng.' }, { status: 404 });

    if (type === 'PLAYER') {
      const { gdLevelId, levelName, creatorName, isPlatformer, progress, timeMs, videoUrl, rawProofUrl, hz, fps, device, comment } = data;

      const parsedGdId = parseSubmitGdLevelId(gdLevelId);
      if (!parsedGdId || !isHttpsUrl(videoUrl)) {
        return NextResponse.json({ error: 'Vui lòng điền ID màn chơi và link video HTTPS.' }, { status: 400 });
      }
      const parsedProgress = parseSubmitProgress(progress);
      if (progress != null && progress !== '' && parsedProgress === null) {
        return NextResponse.json({ error: 'Progress phải từ 0 đến 100.' }, { status: 400 });
      }
      const parsedTimeMs = parseSubmitTimeMs(timeMs);
      if (timeMs != null && timeMs !== '' && parsedTimeMs === null) {
        return NextResponse.json({ error: 'Thời gian không hợp lệ.' }, { status: 400 });
      }
      const parsedFps = parseSubmitFps(fps);
      if (fps != null && fps !== '' && parsedFps === null) {
        return NextResponse.json({ error: 'FPS không hợp lệ.' }, { status: 400 });
      }

      const variant = await prisma.levelVariant.findUnique({
        where: { gdLevelId: parsedGdId },
        include: { level: true },
      });

      const level = variant?.level
        ? variant.level
        : await getOrCreateStubLevel({
            gdLevelId: parsedGdId,
            name: clipText(levelName, 120) || 'Unknown Level',
            creatorName: clipText(creatorName, 80) || 'Unknown',
            isPlatformer: !!isPlatformer,
          });

      const duplicate = await prisma.record.findFirst({
        where: { userId, levelId: level.id, status: RecordStatus.PENDING },
        select: { id: true },
      });
      if (duplicate) {
        return NextResponse.json(
          { error: 'Bạn đã có kỷ lục đang chờ duyệt cho màn chơi này.' },
          { status: 409 }
        );
      }

      const record = await prisma.record.create({
        data: {
          userId,
          levelId: level.id,
          progress: parsedProgress,
          timeMs: parsedTimeMs,
          videoUrl: clipText(videoUrl, 500),
          rawProofUrl: isHttpsUrl(rawProofUrl) ? clipText(rawProofUrl, 500) : null,
          hz: parseSubmitHz(hz),
          fps: parsedFps,
          device: clipText(device, 40) || 'PC',
          comment: clipText(comment, 1000) || null,
          status: RecordStatus.PENDING,
          prioritySp: 0,
        },
      });

      return NextResponse.json({ success: true, record });
    } else if (type === 'CREATOR') {
      const isStaff = user.role === 'ADMIN' || user.role === 'MODERATOR';
      if (!user.gdVerified && !isStaff) {
        return NextResponse.json(
          { error: 'Vui lòng xác minh tài khoản Geometry Dash trước khi submit level.' },
          { status: 403 }
        );
      }
      const gdIdRaw = parseInt(String(data.gdLevelId ?? ''), 10);
      const hasId = Number.isFinite(gdIdRaw) && gdIdRaw > 0;
      const description = clipText(data.description, 4000);
      const levelName = clipText(data.levelName, 120);

      let storedImage: string | null = null;
      const refs: string[] = [];
      const incoming = [
        ...(typeof data.imageUrl === 'string' ? [data.imageUrl] : []),
        ...(Array.isArray(data.imageUrls) ? data.imageUrls : []),
      ];
      for (const item of incoming) {
        if (typeof item !== 'string' || !item.trim()) continue;
        if (item.startsWith('data:image/')) {
          if (estimateDataUrlBytes(item) > 4 * 1024 * 1024) {
            return NextResponse.json({ error: 'Ảnh work vượt quá 4MB.' }, { status: 400 });
          }
          refs.push(await storeDataUrlAsImage(item));
        } else if (isAllowedImageRef(item)) {
          refs.push(clipText(item, 500));
        }
        if (refs.length >= 3) break;
      }
      storedImage = refs.length > 0 ? [...new Set(refs)].join(',') : null;

      if (!hasId && !description && !storedImage) {
        return NextResponse.json(
          { error: 'Cần Level ID, hoặc mô tả / ảnh minh họa.' },
          { status: 400 }
        );
      }

      if (hasId) {
        await prisma.levelSubmission.deleteMany({
          where: { userId, gdLevelId: gdIdRaw, status: RecordStatus.PENDING },
        });
      }

      const submittedGd = clipText(data.username, 80) || user.gdUsername || user.username;
      const work = await prisma.creatorWork.create({
        data: {
          userId,
          username: submittedGd,
          levelName: levelName || (hasId ? `Level ${gdIdRaw}` : description?.slice(0, 80) || 'Work'),
          gdLevelId: hasId ? gdIdRaw : null,
          videoUrl: isHttpsUrl(data.videoUrl) ? clipText(data.videoUrl, 500) : null,
          imageUrl: storedImage,
          description: description || null,
          minPercent: normalizeMinPercent(data.minPercent, 100),
          placement: data.placement ? parseInt(String(data.placement), 10) : null,
          vnPlacement: data.vnPlacement ? parseInt(String(data.vnPlacement), 10) : null,
          mode: data.mode === 'PLATFORMER' ? 'PLATFORMER' : 'CLASSIC',
          isVN: !!data.isVN,
          isChallenge: !!data.isChallenge,
          isDemonList: !!data.isDemonList,
          isSlop: data.isSlop !== undefined ? !!data.isSlop : (!data.isVN && !data.isChallenge && !data.isDemonList && !data.isLdm),
          isLdm: !!data.isLdm,
          ldmParentGdId: data.ldmParentGdId ? parseInt(String(data.ldmParentGdId), 10) || null : null,
          categoryTags: normalizeTagList(data.categoryTags),
          difficultyFace: data.difficultyFace !== undefined ? parseInt(String(data.difficultyFace), 10) : 10,
          ratingType: clipText(data.ratingType, 20) || 'NONE',
          status: RecordStatus.PENDING,
          prioritySp: 0,
        }
      });

      return NextResponse.json({ success: true, work });
    } else if (type === 'LEVEL') {
      const isStaff = user.role === 'ADMIN' || user.role === 'MODERATOR';
      if (!user.gdVerified && !isStaff) {
        return NextResponse.json(
          { error: 'Vui lòng xác minh tài khoản Geometry Dash trước khi submit level.' },
          { status: 403 }
        );
      }
      const { gdLevelId, videoUrl, minPercent, placement, vnPlacement, mode, isVN, isChallenge, isDemonList, isSlop, isLdm, ldmParentGdId, categoryTags, difficultyFace, ratingType } = data;
      const parsedLevelGdId = parseSubmitGdLevelId(gdLevelId);
      if (!parsedLevelGdId) {
        return NextResponse.json({ error: 'Vui lòng điền Level ID hợp lệ.' }, { status: 400 });
      }

      const submission = await prisma.levelSubmission.create({
        data: {
          userId,
          gdLevelId: parsedLevelGdId,
          videoUrl: isHttpsUrl(videoUrl) ? clipText(videoUrl, 500) : null,
          minPercent: normalizeMinPercent(minPercent, 100),
          placement: placement ? parseInt(String(placement), 10) : null,
          vnPlacement: vnPlacement ? parseInt(String(vnPlacement), 10) : null,
          mode: mode || 'CLASSIC',
          isVN: !!isVN,
          isChallenge: !!isChallenge,
          isDemonList: !!isDemonList,
          isSlop: isSlop !== undefined ? !!isSlop : (!isVN && !isChallenge && !isDemonList && !isLdm),
          isLdm: !!isLdm,
          ldmParentGdId: ldmParentGdId ? parseInt(String(ldmParentGdId), 10) || null : null,
          categoryTags: normalizeTagList(categoryTags),
          difficultyFace: difficultyFace !== undefined ? parseInt(String(difficultyFace), 10) : 10,
          ratingType: ratingType || 'NONE',
          status: RecordStatus.PENDING,
          prioritySp: 0,
        },
      });

      return NextResponse.json({ success: true, submission });
    }

    return NextResponse.json({ error: 'Invalid submit type' }, { status: 400 });
  } catch (error: unknown) {
    return publicApiError(error, 'Lỗi khi gửi.');
  }
}
