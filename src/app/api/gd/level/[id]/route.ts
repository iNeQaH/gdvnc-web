import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
import { mapDifficultyFace, mapRatingType, pickGdCreatorName, pickGdLevelName } from '@/lib/gdDifficulty';
import { getClientIp } from '@/lib/requestIp';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';
import { fetchGdLevel } from '@/lib/boomlings';
import prisma from '@/lib/prisma';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const limited = rateLimit(`gd:${getClientIp(_req)}`, 40, 60_000);
  if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

  const { id } = await params;
  if (!/^\d{1,12}$/.test(id)) {
    return NextResponse.json({ error: 'Invalid level ID' }, { status: 400 });
  }

  try {
    const numId = Number(id);
    const variant = await prisma.levelVariant.findUnique({
      where: { gdLevelId: numId },
      select: {
        label: true,
        name: true,
        creatorName: true,
        level: {
          select: {
            id: true,
            gdLevelId: true,
            name: true,
            creatorName: true,
            difficulty: true,
            difficultyFace: true,
            ratingType: true,
            placement: true,
            mode: true,
          },
        },
      },
    }).catch(() => null);

    const targetGdId = variant?.level?.gdLevelId || numId;
    const data = await fetchGdLevel(targetGdId);

    if (!data && !variant?.level) {
      return NextResponse.json({ error: "Can't fetch level, please submit manually" }, { status: 404 });
    }

    const parent = variant?.level;
    return NextResponse.json({
      success: true,
      level: {
        gdLevelId: targetGdId,
        name: parent?.name || (data ? pickGdLevelName(data) : `Level ${targetGdId}`),
        creatorName: parent?.creatorName || (data ? pickGdCreatorName(data) : null) || null,
        description: data?.description ?? '',
        difficulty: parent?.difficulty || data?.difficulty || 'Demon',
        difficultyFace: parent?.difficultyFace || (data ? mapDifficultyFace(data.difficulty) : 10),
        ratingType: parent?.ratingType || (data ? mapRatingType(data) : 'NONE'),
        isPlatformer: parent ? parent.mode === 'PLATFORMER' : !!data?.platformer,
        featured: data?.featured || 0,
        epic: data?.epic || 0,
        basePt: 0,
        isLdmVariant: Boolean(variant),
        ldmInfo: variant
          ? {
              gdLevelId: numId,
              name: variant.name,
              creatorName: variant.creatorName,
              label: variant.label,
            }
          : null,
        variantOf: variant
          ? {
              label: variant.label,
              name: variant.name,
              creatorName: variant.creatorName,
              parentLevel: variant.level,
            }
          : null,
      },
    });
  } catch {
    return NextResponse.json({ error: 'Failed to fetch level from GD servers' }, { status: 500 });
  }
}
