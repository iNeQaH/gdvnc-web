import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { getSessionUser } from '@/lib/auth';
import { isSuperAdminUser } from '@/lib/roles';
import { sanitizeUserClan } from '@/lib/clan';

export async function GET() {
  const session = await getSessionUser();
  if (!session?.userId) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      id: true,
      username: true,
      usernameChangedAt: true,
      displayName: true,
      role: true,
      country: true,
      isBanned: true,
      bannedUntil: true,
      banReason: true,
      hideAllBadges: true,
      displayedBadgeIds: true,
      gdStars: true,
      gdMoons: true,
      gdDemons: true,
      avatarUrl: true,
      discordTag: true,
      discordId: true,
      discordOAuthUsername: true,
      googleId: true,
      googleEmail: true,
      inputDevice: true,
      defaultProfileMode: true,
      featuredCreatedLevelIds: true,
      isHardBanned: true,
      gdUsername: true,
      gdVerified: true,
      gdIconSet: true,
      classicPt: true,
      platformerPt: true,
      creatorPoints: true,
      spPoints: true,
      supporterUntil: true,
      profileTheme: true,
      profileConfig: true,
      nameColor: true,
      nameGradient: true,
      nameGlow: true,
      nameFont: true,
      hasGlitchTheme: true,
      ownedThemes: true,
      hideSupporterPublic: true,
      easterEggCompleted: true,
      easterEggPoints: true,
      easterEggCode: true,
      tokenVersion: true,
      lastLoginAt: true,
      clanMember: {
        select: {
          role: true,
          clan: {
            select: {
              id: true,
              name: true,
              tag: true,
              slug: true,
              color: true,
              colorGradient: true,
              isSuspended: true,
              contributions: {
                select: {
                  userId: true,
                  spPledged: true,
                  user: {
                    select: {
                      supporterUntil: true,
                      spGrants: {
                        select: { amount: true, expiresAt: true },
                      },
                    },
                  },
                },
              },
              members: {
                select: { userId: true },
              },
            },
          },
        },
      },
    },
  });

  if (!user) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  // Cập nhật lastLoginAt nếu chưa có hoặc quá 30 phút để theo dõi độ hoạt động thành viên
  if (!user.lastLoginAt || Date.now() - new Date(user.lastLoginAt).getTime() > 1800000) {
    prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    }).catch(() => {});
  }

  let easterEggCode = user.easterEggCode;
  if (!easterEggCode && (user.easterEggCompleted || user.easterEggPoints >= 20)) {
    const rc = await prisma.redeemCode.findFirst({
      where: { createdById: user.id, rewardType: 'GLITCH_THEME' },
      orderBy: { createdAt: 'desc' },
      select: { code: true },
    });
    if (rc) {
      easterEggCode = rc.code;
      await prisma.user.update({
        where: { id: user.id },
        data: { easterEggCode: rc.code },
      }).catch(() => {});
    }
  }

  const DEPRECATED_THEMES = ['futurism', 'floral-cat', 'miku-teto', 'cute-cat', 'owo'];
  const safeProfileTheme = DEPRECATED_THEMES.includes(user.profileTheme || '') ? 'sky' : user.profileTheme;
  const safeOwnedThemes = Array.isArray(user.ownedThemes)
    ? (user.ownedThemes as string[]).filter((t: string) => !DEPRECATED_THEMES.includes(t))
    : [];

  if (DEPRECATED_THEMES.includes(user.profileTheme || '')) {
    prisma.user.update({
      where: { id: user.id },
      data: { profileTheme: 'sky' },
    }).catch(() => {});
  }

  const { tokenVersion: _tokenVersion, ...publicUser } = user;
  const sanitizedClan = sanitizeUserClan(user.clanMember?.clan);
  const clanMember = user.clanMember
    ? {
        role: user.clanMember.role,
        clan: sanitizedClan,
      }
    : null;

  return NextResponse.json({
    success: true,
    user: {
      ...publicUser,
      profileTheme: safeProfileTheme,
      ownedThemes: safeOwnedThemes,
      easterEggCode: easterEggCode || null,
      clanMember,
      isSuperAdmin: isSuperAdminUser(user),
    },
  });
}
