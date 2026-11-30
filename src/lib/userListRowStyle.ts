import React from 'react';

/**
 * Extracts a representative hex/rgb color from user's custom name styling (nameColor, nameGradient, nameGlow).
 */
export function extractUserThemeColor(user: any): string | null {
  if (!user) return null;
  if (user.nameColor && typeof user.nameColor === 'string' && user.nameColor.trim()) {
    return user.nameColor.trim();
  }
  if (user.nameGradient && typeof user.nameGradient === 'string') {
    const hexMatch = user.nameGradient.match(/#[a-fA-F0-9]{6}|#[a-fA-F0-9]{3}/);
    if (hexMatch) return hexMatch[0];
    const rgbMatch = user.nameGradient.match(/rgba?\([^)]+\)/);
    if (rgbMatch) return rgbMatch[0];
  }
  if (user.nameGlow && typeof user.nameGlow === 'string') {
    const clean = user.nameGlow.replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const hexMatch = clean.match(/#[a-fA-F0-9]{6}|#[a-fA-F0-9]{3}/);
    if (hexMatch) return hexMatch[0];
    const rgbMatch = clean.match(/rgba?\([^)]+\)/);
    if (rgbMatch) return rgbMatch[0];
  }
  return null;
}

/**
 * Generates custom list row background & border styling matching the user's name color,
 * darkened so that bright text pops with high contrast across both light and dark themes.
 */
export function getUserListRowStyle(user: any, isDark: boolean): {
  hasCustomBg: boolean;
  style?: React.CSSProperties;
  color?: string;
  rowClassName?: string;
} {
  const cfg = user?.profileConfig && typeof user.profileConfig === 'object' ? user.profileConfig : null;
  const customColors = Array.isArray(cfg?.customThemeColors) ? cfg.customThemeColors.filter((c: any) => typeof c === 'string' && c.trim()) : [];
  const cfgColor =
    (typeof cfg?.customThemeColor === 'string' && cfg.customThemeColor.trim()) ||
    (typeof cfg?.accentColor === 'string' && cfg.accentColor.trim()) ||
    (customColors[0] || null);
  const col = extractUserThemeColor(user) || cfgColor;
  const pTheme = typeof user?.profileTheme === 'string' ? user.profileTheme.trim().toLowerCase() : '';
  const themeClassMap: Record<string, string> = {
    lavender: 'gdvn-lb-theme-lavender',
    sky: 'gdvn-lb-theme-sky',
    sakura: 'gdvn-lb-theme-sakura',
    mint: 'gdvn-lb-theme-mint',
    peach: 'gdvn-lb-theme-peach',
    mono: 'gdvn-lb-theme-mono',
    glitch: 'gdvn-lb-theme-glitch',
    custom: 'gdvn-lb-theme-custom',
  };
  const rowClassName = themeClassMap[pTheme] || '';

  if (!col && !rowClassName) return { hasCustomBg: false };

  // When user uses a named preset theme (sky/sakura/lavender/mint/peach/mono/glitch) without custom nameColor/gradient,
  // let the rich CSS .gdvn-lb-theme-* background & decorations shine cleanly without dark-tint override.
  if (rowClassName && pTheme !== 'custom' && !extractUserThemeColor(user)) {
    return {
      hasCustomBg: true,
      color: col || undefined,
      rowClassName,
    };
  }

  if (!col) {
    return {
      hasCustomBg: true,
      rowClassName,
    };
  }

  const gradColors = customColors.length >= 2 ? customColors.slice(0, 3) : null;
  const angle = Number.isFinite(Number(cfg?.customThemeAngle)) ? Number(cfg.customThemeAngle) : 90;
  const bg = isDark
    ? `color-mix(in srgb, ${col} 18%, #0b0f19)`
    : `color-mix(in srgb, ${col} 16%, #f8fafc)`;
  const bgImage = gradColors
    ? `linear-gradient(${angle}deg, ${gradColors.map((c: string) => `color-mix(in srgb, ${c} ${isDark ? '22%' : '18%'}, transparent)`).join(', ')})`
    : undefined;
  const border = isDark
    ? `color-mix(in srgb, ${col} 42%, transparent)`
    : `color-mix(in srgb, ${col} 45%, transparent)`;

  return {
    hasCustomBg: true,
    color: col,
    rowClassName,
    style: {
      backgroundColor: bg,
      ...(bgImage ? { backgroundImage: bgImage } : {}),
      borderColor: border,
      boxShadow: `inset 4px 0 0 ${col}, inset 0 -2px 0 color-mix(in srgb, ${col} 40%, transparent)`,
    },
  };
}
