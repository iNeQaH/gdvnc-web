import { getVnWeekString } from '@/lib/activityPoints';
import { requireAuth } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  CLAN_DELETE_WEEKS,
  SP_COIN_ACTIVITY_VALUE,
  computeClanCurrentWeekActivity,
  computeClanEffectivePoints,
  computeClanTotalSp,
  getClanTier,
  syncAndGetClanStatus,
} from '@/lib/clan';
import { isFullAdminRole, isStaffRole, isSuperAdminUser } from '@/lib/roles';
import { clipText } from '@/lib/validate';
import { publicApiError } from '@/lib/apiError';
import { isAllowedImageRef } from '@/lib/uploadthing';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { isBrowserSameOriginFetch } from '@/lib/origin';
import { rateLimit, rateLimitResponse } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const q = (searchParams.get('q') || searchParams.get('search') || '').trim().toLowerCase();
    const sort = searchParams.get('sort') || 'activity';
    const order = searchParams.get('order') === 'asc' ? 'asc' : 'desc';

    const clans = await prisma.clan.findMany({
      include: {
        leader: {
          select: { id: true, username: true, displayName: true, avatarUrl: true, supporterUntil: true },
        },
        members: {
          where: { user: { isBanned: false } },
          select: {
            userId: true,
            user: {
              select: {
                activityPoints: true,
                activityDate: true,
              },
            },
          },
        },
        contributions: {
          where: { user: { isBanned: false } },
          include: {
            user: {
              select: {
                id: true,
                supporterUntil: true,
                spGrants: {
                  select: { amount: true, expiresAt: true },
                },
              },
            },
          },
        },
      },
    });

    const currentWeekVn = getVnWeekString();

    // Tính toán Điểm hoạt động, SP Coin, Tier, và trạng thái đóng băng cho từng Clan
    const clanList = clans.map((c) => {
      const memberIds = new Set(c.members.map((m) => m.userId));
      const totalSp = computeClanTotalSp(c.contributions, memberIds);
      const activityPoints = computeClanCurrentWeekActivity(c.members, currentWeekVn);
      const totalActivityPoints = (c.totalActivityPoints || 0) + activityPoints;
      const effectiveTierPoints = computeClanEffectivePoints(totalActivityPoints, totalSp);
      const tierInfo = getClanTier(effectiveTierPoints);
      const isProtectedBySp = totalSp >= 1;
      const isFrozen = isProtectedBySp ? false : Boolean(c.isSuspended);
      const inactiveWeeks = isProtectedBySp ? 0 : (c.inactiveWeeks || 0);

      return {
        id: c.id,
        name: c.name,
        tag: c.tag,
        slug: c.slug,
        description: c.description,
        avatarUrl: c.avatarUrl,
        coverUrl: c.coverUrl,
        color: c.color,
        colorGradient: tierInfo.tier >= 2 ? c.colorGradient : null,
        themeColor: c.themeColor,
        themeGradient: tierInfo.tier >= 2 ? c.themeGradient : null,
        clanTheme: tierInfo.tier >= 3 ? (c.clanTheme ?? null) : null,
        totalSp,
        effectiveSp: totalSp,
        spActivityEquivalent: totalSp * SP_COIN_ACTIVITY_VALUE,
        effectiveTierPoints,
        isProtectedBySp,
        activityPoints,
        totalActivityPoints,
        tier: tierInfo.tier,
        tierName: tierInfo.name,
        memberCount: c.members.length,
        _count: { members: c.members.length },
        isSuspended: isFrozen,
        isFrozen,
        inactiveWeeks,
        weeksUntilDeletion: isProtectedBySp ? null : Math.max(0, CLAN_DELETE_WEEKS - inactiveWeeks),
        gracePeriodUntil: null,
        leader: {
          id: c.leader.id,
          username: c.leader.username,
          avatarUrl: c.leader.avatarUrl,
        },
        createdAt: c.createdAt,
      };
    });

    // Lọc theo từ khóa
    let filtered = clanList;
    if (q) {
      filtered = filtered.filter(
        (c) => c.name.toLowerCase().includes(q) || c.tag.toLowerCase().includes(q)
      );
    }

    // Sắp xếp
    filtered.sort((a, b) => {
      let cmp = 0;
      if (sort === 'members') cmp = b.memberCount - a.memberCount;
      else if (sort === 'created' || sort === 'newest') cmp = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      else if (sort === 'oldest') cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      else if (sort === 'sp') cmp = (b.totalSp - a.totalSp) || (b.memberCount - a.memberCount);
      else if (sort === 'totalActivity' || sort === 'tier') cmp = (b.effectiveTierPoints - a.effectiveTierPoints) || (b.memberCount - a.memberCount);
      else {
        // Mặc định: theo điểm hoạt động tuần, tổng điểm xét Tier, số thành viên, thời gian tạo
        cmp =
          (b.activityPoints - a.activityPoints) ||
          (b.effectiveTierPoints - a.effectiveTierPoints) ||
          (b.memberCount - a.memberCount) ||
          (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      }

      return order === 'asc' ? -cmp : cmp;
    });

    return NextResponse.json({ success: true, clans: filtered });
  } catch (error) {
    return publicApiError(error, 'Lỗi khi tải danh sách Clan.');
  }
}

export async function POST(req: Request) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 403 });
  }

  let auth;
  try {
    auth = await requireAuth();
  } catch {
    return NextResponse.json({ error: 'Vui lòng đăng nhập.' }, { status: 401 });
  }

  const limited = rateLimit(`create-clan:${auth.userId}`, 4, 300_000);
  if (!limited.ok) return rateLimitResponse(limited.retryAfterSec);

  try {
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        id: true,
        username: true,
        role: true,
        gdVerified: true,
        isBanned: true,
        isHardBanned: true,
        supporterUntil: true,
        gdStars: true,
        gdMoons: true,
        gdDemons: true,
      },
    });
    if (!user) return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });

    if (user.isBanned || user.isHardBanned) {
      return NextResponse.json({ error: 'Tài khoản của bạn hiện không thể tạo Clan.' }, { status: 403 });
    }

    if (!user.gdVerified) {
      return NextResponse.json(
        { error: 'Chỉ tài khoản đã xác minh Geometry Dash (GD Verified) mới có thể tạo Clan.' },
        { status: 403 }
      );
    }

    // Kiểm tra xem người dùng đã thuộc clan nào chưa
    const existingMember = await prisma.clanMember.findUnique({
      where: { userId: user.id },
      include: { clan: { select: { name: true, tag: true } } },
    });
    if (existingMember) {
      return NextResponse.json(
        { error: `Bạn đã tham gia Clan [${existingMember.clan.tag}] ${existingMember.clan.name}. Cần rời clan cũ trước.` },
        { status: 400 }
      );
    }

    const body = await req.json();
    const name = clipText(body.name, 40).trim();
    const tag = clipText(body.tag, 4).trim().toUpperCase();
    const description = clipText(body.description, 500)?.trim() || null;
    let color = (body.color || '#0ea5e9').trim();
    if (color.length > 50 || /[;<>{}]/.test(color)) {
      color = '#0ea5e9';
    }
    const avatarUrlRaw = clipText(body.avatarUrl, 500)?.trim() || null;
    const coverUrlRaw = clipText(body.coverUrl, 500)?.trim() || null;

    if (avatarUrlRaw && !isAllowedImageRef(avatarUrlRaw)) {
      return NextResponse.json({ error: 'URL ảnh đại diện Clan không hợp lệ.' }, { status: 400 });
    }
    if (coverUrlRaw && !isAllowedImageRef(coverUrlRaw)) {
      return NextResponse.json({ error: 'URL ảnh bìa Clan không hợp lệ.' }, { status: 400 });
    }

    const avatarUrl = avatarUrlRaw;
    const coverUrl = coverUrlRaw;

    if (!name || name.length < 2) {
      return NextResponse.json({ error: 'Tên Clan phải từ 2 đến 40 ký tự.' }, { status: 400 });
    }
    if (!tag || tag.length < 2 || tag.length > 4 || !/^[A-Z0-9]+$/.test(tag)) {
      return NextResponse.json({ error: 'Tên viết tắt (Tag) phải từ 2 đến 4 ký tự chữ hoặc số.' }, { status: 400 });
    }

    // Tạo slug từ tag
    const slug = tag.toLowerCase();

    // Kiểm tra trùng lặp
    const dup = await prisma.clan.findFirst({
      where: {
        OR: [{ name: { equals: name, mode: 'insensitive' } }, { tag }, { slug }],
      },
    });
    if (dup) {
      return NextResponse.json({ error: 'Tên hoặc Tag Clan này đã được sử dụng.' }, { status: 400 });
    }

    // Khởi tạo Clan miễn phí, tự động gán người tạo làm LEADER
    const newClan = await prisma.$transaction(async (tx) => {
      const c = await tx.clan.create({
        data: {
          name,
          tag,
          slug,
          description,
          color,
          avatarUrl,
          coverUrl,
          leaderId: user.id,
        },
      });

      await tx.clanMember.create({
        data: {
          clanId: c.id,
          userId: user.id,
          role: 'LEADER',
        },
      });

      return c;
    });

    await syncAndGetClanStatus(newClan.id);
    clearLeaderboardCache();

    return NextResponse.json({
      success: true,
      clan: newClan,
      user: {
        ...user,
        supporterUntil: user.supporterUntil,
      },
    });
  } catch (error) {
    return publicApiError(error, 'Lỗi khi tạo Clan.');
  }
}
