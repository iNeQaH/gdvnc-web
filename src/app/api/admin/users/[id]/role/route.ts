import { isBrowserSameOriginFetch } from '@/lib/origin';
import { requireFullAdmin } from '@/lib/auth';
import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { Role } from '@prisma/client';
import { isSuperAdminUser } from '@/lib/roles';
import { publicApiError } from '@/lib/apiError';
import { syncAndGetClanStatus } from '@/lib/clan';
import { clearLeaderboardCache } from '@/lib/leaderboard';
import { logAudit } from '@/lib/audit';
import { getClientIp } from '@/lib/requestIp';

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isBrowserSameOriginFetch(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  let actorJwt;
  try { actorJwt = await requireFullAdmin(); } catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }

  try {
    const { id } = await params;
    const { newRole, grantSupporterMonths, setSupporterMonths, grantSpCoin } = await req.json();

    const isSupporterUpdate = grantSupporterMonths !== undefined || setSupporterMonths !== undefined || grantSpCoin !== undefined;
    if (!isSupporterUpdate && !['USER', 'MODERATOR', 'ADMIN'].includes(newRole)) {
      return NextResponse.json({ error: 'Quyền (Role) không hợp lệ.' }, { status: 400 });
    }

    // Verify current performing admin
    const actor = await prisma.user.findUnique({
      where: { id: actorJwt.userId },
    });

    if (!actor || (actor.role !== Role.ADMIN && !isSuperAdminUser(actor))) {
      return NextResponse.json({ error: 'Bạn không có quyền thực hiện thao tác này.' }, { status: 403 });
    }

    // Find target user
    const target = await prisma.user.findUnique({
      where: { id },
    });

    if (!target) {
      return NextResponse.json({ error: 'Không tìm thấy người dùng.' }, { status: 404 });
    }

    // Rule 1: Nobody can touch iNeQaH
    if (isSuperAdminUser(target) && !isSuperAdminUser(actor)) {
      return NextResponse.json({ error: 'Không thể thay đổi quyền của Super Admin.' }, { status: 403 });
    }

    // Rule 2: If target is currently an ADMIN, ONLY iNeQaH can change/demote them
    if (newRole && target.role === Role.ADMIN && target.id !== actor.id) {
      if (!isSuperAdminUser(actor)) {
        return NextResponse.json({
          error: 'Admin không thể gỡ quyền của một Admin khác. Chỉ Super Admin mới có quyền này.',
        }, { status: 403 });
      }
    }

    // Rule 3: Promoting a user to ADMIN requires Super Admin
    if (newRole === 'ADMIN' && target.role !== Role.ADMIN) {
      if (!isSuperAdminUser(actor)) {
        return NextResponse.json({
          error: 'Chỉ Super Admin mới có quyền phong vị trí Admin.',
        }, { status: 403 });
      }
    }

    // Update role and supporter
    let updatedData: { role?: Role; supporterUntil?: Date | null; supporterTotalMonths?: any; tokenVersion?: { increment: number } } = {};
    let supporterMonthsVal: number | null = null;
    let isSupporterChanged = false;

    if (setSupporterMonths !== undefined) {
      const months = parseInt(String(setSupporterMonths), 10);
      if (!Number.isFinite(months) || months < 0 || months > 1200) {
        return NextResponse.json({ error: 'Số tháng Supporter không hợp lệ.' }, { status: 400 });
      }
      isSupporterChanged = true;
      supporterMonthsVal = months;
      if (months === 0) {
        updatedData.supporterUntil = null;
        updatedData.supporterTotalMonths = 0;
      } else {
        const next = new Date(Date.now() + months * 30 * 24 * 60 * 60 * 1000);
        updatedData.supporterUntil = next;
        updatedData.supporterTotalMonths = months;
      }
    } else if (grantSupporterMonths !== undefined && grantSupporterMonths !== 0 && grantSupporterMonths !== '0') {
      const months = parseInt(String(grantSupporterMonths), 10);
      if (!Number.isFinite(months) || months < -1200 || months > 1200) {
        return NextResponse.json({ error: 'Số tháng Supporter không hợp lệ.' }, { status: 400 });
      }
      isSupporterChanged = true;
      supporterMonthsVal = months;
      const now = new Date();
      const current = target.supporterUntil;
      const base = current && current > now ? current : now;
      const nextTime = base.getTime() + months * 30 * 24 * 60 * 60 * 1000;
      if (nextTime <= now.getTime()) {
        updatedData.supporterUntil = null;
      } else {
        updatedData.supporterUntil = new Date(nextTime);
      }
      if (months > 0) {
        updatedData.supporterTotalMonths = { increment: months };
      } else {
        const nextTotal = Math.max(0, (target.supporterTotalMonths || 0) + months);
        updatedData.supporterTotalMonths = nextTotal;
      }
    }

    if (newRole && ['USER', 'MODERATOR', 'ADMIN'].includes(newRole)) {
      updatedData.role = newRole as Role;
      if (newRole !== target.role) {
        updatedData.tokenVersion = { increment: 1 };
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updatedData,
      select: {
        id: true,
        username: true,
        role: true,
        supporterUntil: true,
      },
    });

    if (isSupporterChanged && updated.supporterUntil) {
      if (!target.supporterUntil || new Date(target.supporterUntil) <= new Date()) {
        await prisma.clanSpContribution.deleteMany({ where: { userId: id } });
      }
      await prisma.userSpGrant.updateMany({
        where: { userId: id },
        data: { expiresAt: updated.supporterUntil },
      });
    }

    let grantedSpVal = 0;
    if (grantSpCoin !== undefined && grantSpCoin !== null && grantSpCoin !== '') {
      const spParsed = parseInt(String(grantSpCoin), 10);
      if (Number.isFinite(spParsed) && Math.abs(spParsed) <= 10000 && spParsed !== 0) {
        grantedSpVal = spParsed;
        if (spParsed > 0) {
          const grantExpiry = updated.supporterUntil || new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000);
          await prisma.userSpGrant.create({
            data: {
              userId: id,
              amount: spParsed,
              expiresAt: grantExpiry,
              reason: `ADMIN_GRANT:${actor.username}`,
            },
          });
          await prisma.notification.create({
            data: {
              userId: target.id,
              title: 'Cấp SP Coin từ Admin',
              message: `Bạn vừa được Admin "${actor.username}" cấp thêm +${spParsed} điểm SP Coin duy trì Clan!`,
            },
          });
          isSupporterChanged = true;
        } else {
          // Trừ SP Coin: ưu tiên trừ các UserSpGrant hiện có của user
          let deductRemaining = Math.abs(spParsed);
          const userGrants = await prisma.userSpGrant.findMany({
            where: { userId: id, amount: { gt: 0 } },
            orderBy: { createdAt: 'desc' },
          });
          for (const grant of userGrants) {
            if (deductRemaining <= 0) break;
            if (grant.amount <= deductRemaining) {
              deductRemaining -= grant.amount;
              await prisma.userSpGrant.delete({ where: { id: grant.id } });
            } else {
              await prisma.userSpGrant.update({
                where: { id: grant.id },
                data: { amount: grant.amount - deductRemaining },
              });
              deductRemaining = 0;
            }
          }
          if (deductRemaining > 0) {
            const grantExpiry = updated.supporterUntil || new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000);
            await prisma.userSpGrant.create({
              data: {
                userId: id,
                amount: -deductRemaining,
                expiresAt: grantExpiry,
                reason: `ADMIN_DEDUCT:${actor.username}`,
              },
            });
          }
          await prisma.notification.create({
            data: {
              userId: target.id,
              title: 'Điều chỉnh SP Coin',
              message: `Admin "${actor.username}" đã điều chỉnh giảm ${Math.abs(spParsed)} điểm SP Coin của bạn.`,
            },
          });
          isSupporterChanged = true;
        }
      }
    }

    // Create notification for target user
    if (isSupporterChanged) {
      if (supporterMonthsVal && supporterMonthsVal > 0) {
        await prisma.notification.create({
          data: {
            userId: target.id,
            title: 'Cấp Quyền Supporter',
            message: `Bạn vừa được Admin "${actor.username}" cập nhật ${supporterMonthsVal} tháng Supporter! Cảm ơn bạn đã đồng hành cùng cộng đồng GDVN.`,
          },
        });
      } else {
        await prisma.notification.create({
          data: {
            userId: target.id,
            title: 'Cập Nhật Supporter',
            message: `Quyền Supporter của bạn đã được cập nhật hoặc kết thúc bởi Admin "${actor.username}".`,
          },
        });
      }
    }

    if (newRole && newRole !== target.role) {
      const roleName = newRole === 'ADMIN' ? 'Quản Trị Viên (Admin)' : newRole === 'MODERATOR' ? 'Kiểm Duyệt Viên (Moderator)' : 'Thành Viên (User)';
      await prisma.notification.create({
        data: {
          userId: target.id,
          title: 'Cập Nhật Vai Trò',
          message: `Vai trò tài khoản của bạn đã được Admin "${actor.username}" cập nhật thành: ${roleName}.`,
        },
      });
    }

    if (isSupporterChanged) {
      const userClanMember = await prisma.clanMember.findUnique({
        where: { userId: target.id },
        select: { clanId: true },
      });
      if (userClanMember) {
        try {
          await syncAndGetClanStatus(userClanMember.clanId);
        } catch {}
      }
    }

    clearLeaderboardCache();

    void logAudit(actor.id, 'UPDATE_USER_ROLE_OR_SUPPORTER', {
      targetId: target.id,
      targetUsername: target.username,
      newRole: newRole || target.role,
      isSupporterChanged,
      supporterMonthsVal,
      newSupporterUntil: updated.supporterUntil,
    }, getClientIp(req));

    return NextResponse.json({ success: true, user: updated });
  } catch (error) {
    return publicApiError(error, 'Lỗi cập nhật quyền.');
  }
}

