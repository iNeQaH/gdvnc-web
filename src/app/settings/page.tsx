'use client';

import AppearanceTab from '@/components/settings/AppearanceTab';
import { LocationPicker } from '@/components/profile/LocationPicker';
import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  ShieldAlert,
  Check,
  CheckCircle,
  Sparkles,
  LogOut,
  Trash2,
  HelpCircle,
  Lock,
  Gamepad2,
  MessageSquare,
  Globe,
  User as UserIcon,
  Settings,
  Image as ImageIcon,
  X,
  Heart,
  Gift,
  Ticket,
  Plus,
  Palette,
  Type,
  RotateCcw,
  Camera,
  ExternalLink,
  MapPin,
  Shield,
  Crown,
  Flame,
  AlertTriangle,
  Shuffle,
  Sun,
  Moon,
} from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/components/LanguageContext';
import { useTheme } from '@/components/ThemeProvider';
import { useToast } from '@/components/GlobalToast';
import { logoutClient } from '@/lib/sessionClient';
import ImageEditorModal from '@/components/ImageEditorModal';
import SmartCaptcha from '@/components/SmartCaptcha';
import ColorPicker from '@/components/ColorPicker';
import { CircularAnglePicker } from '@/components/CircularAnglePicker';
import { AnimatedTabs } from '@/components/AnimatedTabs';
import BadgeIcon from '@/components/BadgeIcon';
import GdVerifyModal from '@/components/GdVerifyModal';
import { UserDisplayName, SETTINGS_FONT_PRESETS } from '@/components/UserDisplayName';
import { calculateUserSp } from '@/lib/clanTypes';

export default function SettingsPage() {
  const { t, language } = useLanguage();
  const { theme, setTheme, mode, setMode } = useTheme();
  const router = useRouter();
  const { showToast, showConfirm } = useToast();

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'general' | 'profile' | 'appearance'>('general');
  const [profileSubTab, setProfileSubTab] = useState<'info' | 'theme' | 'font'>('info');
  const [inputDevice, setInputDevice] = useState<string>('');
  const [defaultProfileMode, setDefaultProfileMode] = useState<string>('CLASSIC');
  const [profileMode, setProfileMode] = useState<'light' | 'dark'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('gdvnc_user');
        if (raw) {
          const u = JSON.parse(raw);
          if (u?.profileConfig?.profileMode === 'light') return 'light';
        }
      } catch {}
    }
    return 'dark';
  });

  const handleToggleProfileMode = async (forceMode?: 'light' | 'dark') => {
    const nextMode: 'light' | 'dark' = forceMode || (profileMode === 'dark' ? 'light' : 'dark');
    if (forceMode && nextMode === profileMode) return;

    setProfileMode(nextMode);
    setMode(nextMode);

    const nextConfig = {
      ...(data?.profileConfig || {}),
      profileMode: nextMode,
    };
    setData((prev: any) => ({ ...prev, profileConfig: nextConfig }));

    const updatedUser = { ...currentUser, profileConfig: nextConfig };
    setCurrentUser(updatedUser);
    localStorage.setItem('gdvnc_user', JSON.stringify(updatedUser));
    window.dispatchEvent(new Event('gdvnc_user_update'));

    try {
      const res = await fetch(`/api/profile/${currentUser.username}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profileMode: nextMode,
          profileConfig: nextConfig,
        }),
      });
      if (res.ok) {
        showToast(
          language === 'en'
            ? `Profile display fixed to ${nextMode === 'dark' ? 'Dark' : 'Light'} mode`
            : `Đã lưu trang cá nhân ở chế độ ${nextMode === 'dark' ? 'Tối' : 'Sáng'}!`,
          'success'
        );
      } else {
        const err = await res.json();
        showToast(err.error || 'Lỗi lưu chế độ giao diện', 'error');
      }
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
    }
  };

  // States
  const [newUsername, setNewUsername] = useState('');
  const [changingUsername, setChangingUsername] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [hideAllBadges, setHideAllBadges] = useState(false);
  const [displayedBadgeIds, setDisplayedBadgeIds] = useState<string[]>([]);
  const [gdUsername, setGdUsername] = useState('');
  const [discordTag, setDiscordTag] = useState('');
  const [country, setCountry] = useState('');
  const [bio, setBio] = useState('');
  const [savingInfo, setSavingInfo] = useState(false);
  const [showGdVerifyModal, setShowGdVerifyModal] = useState(false);

  // Supporter custom theme colors, angle & border customization
  const [themeColors, setThemeColors] = useState<string[]>(['#0ea5e9']);
  const [themeAngle, setThemeAngle] = useState<number>(135);
  const [customBorderMode, setCustomBorderMode] = useState<boolean>(false);
  const [borderColors, setBorderColors] = useState<string[]>(['#38bdf8']);
  const [borderAnimation, setBorderAnimation] = useState<boolean>(true);
  const [borderGlowEnabled, setBorderGlowEnabled] = useState<boolean>(true);
  const [borderGlowColor, setBorderGlowColor] = useState<string>('#38bdf8');
  const [borderGlowMode, setBorderGlowMode] = useState<boolean>(false);
  const [borderGlowColor1, setBorderGlowColor1] = useState<string>('#38bdf8');
  const [borderGlowColor2, setBorderGlowColor2] = useState<string>('#ec4899');
  const [borderGlowAngle, setBorderGlowAngle] = useState<number>(135);
  const [syncGlowWithBorder, setSyncGlowWithBorder] = useState<boolean>(false);
  const [borderGlowOpacity, setBorderGlowOpacity] = useState<number>(70);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Supporter custom name styles
  const [nameColor, setNameColor] = useState<string>('#ffffff');
  const [nameUseGradient, setNameUseGradient] = useState<boolean>(false);
  const [nameGradColor1, setNameGradColor1] = useState<string>('#38bdf8');
  const [nameGradColor2, setNameGradColor2] = useState<string>('#ec4899');
  const [nameGradAngle, setNameGradAngle] = useState<number>(90);
  const [nameUseGlow, setNameUseGlow] = useState<boolean>(false);
  const [nameGlowMode, setNameGlowMode] = useState<boolean>(false); // false = solid, true = 2-color gradient
  const [nameGlowColor1, setNameGlowColor1] = useState<string>('#38bdf8');
  const [nameGlowColor2, setNameGlowColor2] = useState<string>('#ec4899');
  const [nameGlowAngle, setNameGlowAngle] = useState<number>(135);
  const [nameGlowOpacity, setNameGlowOpacity] = useState<number>(100);
  const [nameFont, setNameFont] = useState<string>('default');
  const [savingNameStyle, setSavingNameStyle] = useState<boolean>(false);

  // Image Modal
  const [imageModal, setImageModal] = useState<{ open: boolean; type: 'avatar' | 'cover' | 'background' }>({
    open: false,
    type: 'avatar',
  });

  // 2FA Setup
  const [show2faModal, setShow2faModal] = useState(false);
  const [qrCode, setQrCode] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpInput, setTotpInput] = useState('');
  const [totpError, setTotpError] = useState('');
  const [settingUp2fa, setSettingUp2fa] = useState(false);

  // 2FA Disable
  const [showDisable2faModal, setShowDisable2faModal] = useState(false);
  const [disableTotpInput, setDisableTotpInput] = useState('');
  const [disableTotpError, setDisableTotpError] = useState('');
  const [disabling2fa, setDisabling2fa] = useState(false);

  // Password reset
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [pwOtp, setPwOtp] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwCooldown, setPwCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState('');
  const [redeemCode, setRedeemCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  useEffect(() => {
    if (pwCooldown > 0) {
      const timer = setTimeout(() => setPwCooldown(pwCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [pwCooldown]);

  const loadData = async () => {
    const raw = localStorage.getItem('gdvnc_user');
    if (!raw) {
      router.push('/login');
      return;
    }
    const user = JSON.parse(raw);
    setCurrentUser(user);

    try {
      const res = await fetch(`/api/profile/${user.username}`);
      const json = await res.json();
      if (res.ok && json.user) {
        setData(json.user);
        setDisplayName(json.user.displayName || '');
        setHideAllBadges(Boolean(json.user.hideAllBadges));
        setDisplayedBadgeIds(Array.isArray(json.user.displayedBadgeIds) ? json.user.displayedBadgeIds : []);
        setGdUsername(json.user.gdUsername || '');
        setDiscordTag(json.user.discordTag || '');
        setCountry(json.user.country || '');
        setBio(json.user.bio || '');
        setInputDevice(json.user.inputDevice || '');
        setDefaultProfileMode(json.user.defaultProfileMode || 'CLASSIC');

        const cfg = json.user.profileConfig || {};
        setProfileMode(cfg.profileMode === 'light' ? 'light' : 'dark');
        const initColors =
          cfg.customThemeColors && Array.isArray(cfg.customThemeColors) && cfg.customThemeColors.length > 0
            ? cfg.customThemeColors
            : [cfg.customThemeColor || '#0ea5e9'];
        const initAngle = typeof cfg.customThemeAngle === 'number' ? cfg.customThemeAngle : 135;
        const hasCustomBorders = Array.isArray(cfg.customBorderColors) && cfg.customBorderColors.length > 0;
        const initBorderColors = hasCustomBorders ? cfg.customBorderColors : ['#38bdf8'];
        const initBorderAnim = cfg.customBorderAnimation !== undefined ? Boolean(cfg.customBorderAnimation) : true;
        const initBorderGlowEnabled = cfg.customBorderGlowEnabled !== undefined ? Boolean(cfg.customBorderGlowEnabled) : true;
        const rawGlowColors = Array.isArray(cfg.customBorderGlowColors) && cfg.customBorderGlowColors.length > 0
          ? cfg.customBorderGlowColors
          : (cfg.customBorderGlowColor ? [cfg.customBorderGlowColor] : [hasCustomBorders ? initBorderColors[0] : initColors[0]]);
        const initGlowMode = rawGlowColors.length >= 2;
        const initGlowCol1 = rawGlowColors[0] || '#38bdf8';
        const initGlowCol2 = rawGlowColors[1] || '#ec4899';
        const initGlowAngle = typeof cfg.customBorderGlowAngle === 'number' ? cfg.customBorderGlowAngle : 135;
        const initSyncGlow = Boolean(cfg.customBorderGlowSync || cfg.syncGlowWithBorder);
        const initGlowOpacity = typeof cfg.customBorderGlowOpacity === 'number'
          ? cfg.customBorderGlowOpacity
          : typeof cfg.borderGlowOpacity === 'number'
          ? cfg.borderGlowOpacity
          : 70;

        setThemeColors(initColors);
        setThemeAngle(initAngle);
        setCustomBorderMode(hasCustomBorders);
        setBorderColors(initBorderColors);
        setBorderAnimation(initBorderAnim);
        setBorderGlowEnabled(initBorderGlowEnabled);
        setBorderGlowMode(initGlowMode);
        setBorderGlowColor(initGlowCol1);
        setBorderGlowColor1(initGlowCol1);
        setBorderGlowColor2(initGlowCol2);
        setBorderGlowAngle(initGlowAngle);
        setSyncGlowWithBorder(initSyncGlow);
        setBorderGlowOpacity(initGlowOpacity);

        // Load supporter name styles
        if (json.user.nameFont) setNameFont(json.user.nameFont);
        if (json.user.nameColor) setNameColor(json.user.nameColor);
        if (json.user.nameGradient) {
          setNameUseGradient(true);
          const gradMatch = json.user.nameGradient.match(
            /linear-gradient\s*\(\s*(\d+)deg\s*,\s*(#[a-fA-F0-9]{3,8}|[a-zA-Z0-9(),\s]+)\s*,\s*(#[a-fA-F0-9]{3,8}|[a-zA-Z0-9(),\s]+)\s*\)/i
          );
          if (gradMatch) {
            setNameGradAngle(parseInt(gradMatch[1], 10) || 90);
            setNameGradColor1(gradMatch[2].trim());
            setNameGradColor2(gradMatch[3].trim());
          }
        }
        if (json.user.nameGlow) {
          setNameUseGlow(true);
          const rawGlow = json.user.nameGlow;
          const opMatch = rawGlow.match(/\/\*(?:op|glow:\d+):(\d+)\*\//);
          if (opMatch) {
            setNameGlowOpacity(Math.min(Math.max(parseInt(opMatch[1], 10) || 100, 10), 100));
          }
          const cleanGlow = rawGlow.replace(/\/\*[\s\S]*?\*\//g, '').trim();
          const glowGradMatch = cleanGlow.match(
            /linear-gradient\s*\(\s*(\d+)deg\s*,\s*(#[a-fA-F0-9]{3,8}|[^\s,]+)\s*,\s*(#[a-fA-F0-9]{3,8}|[^\s,]+)\s*\)/i
          );
          if (glowGradMatch) {
            setNameGlowMode(true);
            setNameGlowAngle(parseInt(glowGradMatch[1], 10) || 135);
            setNameGlowColor1(glowGradMatch[2].trim());
            setNameGlowColor2(glowGradMatch[3].trim());
          } else {
            setNameGlowMode(false);
            setNameGlowColor1(cleanGlow);
          }
        }
      }
    } catch (e) {}
    setLoading(false);
  };

  const [oauthInfo, setOauthInfo] = useState<{
    discordId?: string | null;
    discordOAuthUsername?: string | null;
    googleId?: string | null;
    googleEmail?: string | null;
  }>({});
  const [unlinkingProvider, setUnlinkingProvider] = useState<'discord' | 'google' | null>(null);

  const loadOAuthInfo = async () => {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      const json = await res.json();
      if (res.ok && json?.user) {
        setOauthInfo({
          discordId: json.user.discordId || null,
          discordOAuthUsername: json.user.discordOAuthUsername || null,
          googleId: json.user.googleId || null,
          googleEmail: json.user.googleEmail || null,
        });
      }
    } catch {}
  };

  useEffect(() => {
    loadData();
    loadOAuthInfo();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const linked = params.get('oauth_linked');
      const oauthErr = params.get('oauth_error');
      const prov = params.get('provider') === 'google' ? 'Google' : 'Discord';
      if (linked) {
        showToast(`Đã liên kết tài khoản ${linked === 'google' ? 'Google' : 'Discord'} thành công!`, 'success');
      } else if (oauthErr === 'already_linked') {
        showToast(`Tài khoản ${prov} này đã được liên kết với người dùng khác.`, 'error');
      } else if (oauthErr === 'not_configured') {
        showToast(`${prov} OAuth chưa được cấu hình trên máy chủ.`, 'error');
      } else if (oauthErr) {
        showToast(`Liên kết ${prov} thất bại.`, 'error');
      }
    }
  }, []);

  const isSupporter = Boolean(
    (currentUser?.supporterUntil && new Date(currentUser.supporterUntil) > new Date()) ||
    (data?.supporterUntil && new Date(data.supporterUntil) > new Date())
  );
  const userSp = calculateUserSp(data || currentUser);
  const isSuperAdmin = Boolean(
    currentUser?.role === 'ADMIN' ||
    (currentUser?.username && currentUser.username.toLowerCase() === 'ineqah')
  );
  const canAccessSupporter = isSupporter || isSuperAdmin;

  const handleSaveNameStyle = async (reset = false) => {
    if (!reset && !canAccessSupporter) {
      showToast(
        language === 'en'
          ? 'Supporter role required to save name style.'
          : 'Tùy biến phong cách tên yêu cầu đặc quyền Supporter.',
        'error'
      );
      return;
    }
    setSavingNameStyle(true);
    try {
      const payload = reset
        ? {
            nameColor: null,
            nameGradient: null,
            nameGlow: null,
            nameFont: null,
          }
        : {
            nameColor: nameUseGradient ? null : (nameColor || null),
            nameGradient: nameUseGradient
              ? `linear-gradient(${nameGradAngle}deg, ${nameGradColor1}, ${nameGradColor2})`
              : null,
            nameGlow: !nameUseGlow
              ? null
              : `${nameGlowMode
                  ? `linear-gradient(${nameGlowAngle}deg, ${nameGlowColor1}, ${nameGlowColor2})`
                  : (nameGlowColor1 || '#38bdf8')}/*op:${nameGlowOpacity}*/`,
            nameFont: nameFont === 'default' ? null : nameFont,
          };

      const res = await fetch(`/api/profile/${currentUser.username}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const resJson = await res.json();
      if (res.ok && resJson.success) {
        if (reset) {
          setNameColor('#ffffff');
          setNameUseGradient(false);
          setNameGradColor1('#38bdf8');
          setNameGradColor2('#ec4899');
          setNameGradAngle(90);
          setNameUseGlow(false);
          setNameGlowMode(false);
          setNameGlowColor1('#38bdf8');
          setNameGlowColor2('#ec4899');
          setNameGlowAngle(135);
          setNameFont('default');
        }
        const updatedUser = { ...currentUser, ...payload };
        setCurrentUser(updatedUser);
        setData((prev: any) => ({ ...prev, ...payload }));
        localStorage.setItem('gdvnc_user', JSON.stringify(updatedUser));
        window.dispatchEvent(new Event('gdvnc_user_update'));
        showToast(t('settings.font_saved'), 'success');
      } else {
        showToast(resJson.error || t('settings.font_save_error'), 'error');
      }
    } catch {
      showToast('Lỗi kết nối máy chủ', 'error');
    } finally {
      setSavingNameStyle(false);
    }
  };

  const updateThemeConfig = (
    newColors: string[],
    newAngle: number,
    newBorderMode?: boolean,
    newBorderColors?: string[],
    newBorderAnim?: boolean,
    newGlowEnabled?: boolean,
    newGlowColor?: string,
    newGlowMode?: boolean,
    newGlowColors?: string[],
    newGlowAngle?: number,
    newSyncGlow?: boolean,
    newGlowOpacity?: number
  ) => {
    if (!canAccessSupporter) {
      showToast(
        language === 'en'
          ? 'Supporter role required to customize theme.'
          : 'Cần có đặc quyền Supporter để tùy biến giao diện.',
        'error'
      );
      return;
    }
    const safeColors = newColors.length > 0 ? newColors : ['#0ea5e9'];
    const safeBorderMode = newBorderMode !== undefined ? newBorderMode : customBorderMode;
    const safeBorderColors = newBorderColors && newBorderColors.length > 0 ? newBorderColors : borderColors;
    const safeBorderAnim = newBorderAnim !== undefined ? newBorderAnim : borderAnimation;
    const safeGlowEnabled = newGlowEnabled !== undefined ? newGlowEnabled : borderGlowEnabled;
    const safeGlowMode = newGlowMode !== undefined ? newGlowMode : borderGlowMode;
    const safeGlowColor1 = newGlowColors && newGlowColors[0] ? newGlowColors[0] : (newGlowColor !== undefined ? newGlowColor : borderGlowColor1);
    const safeGlowColor2 = newGlowColors && newGlowColors[1] ? newGlowColors[1] : borderGlowColor2;
    const safeGlowAngle = newGlowAngle !== undefined ? newGlowAngle : borderGlowAngle;
    const safeGlowColors = safeGlowMode ? [safeGlowColor1, safeGlowColor2] : [safeGlowColor1];
    const safeSyncGlow = newSyncGlow !== undefined ? newSyncGlow : syncGlowWithBorder;
    const safeGlowOpacity = newGlowOpacity !== undefined ? newGlowOpacity : borderGlowOpacity;

    setThemeColors(safeColors);
    setThemeAngle(newAngle);
    setCustomBorderMode(safeBorderMode);
    setBorderColors(safeBorderColors);
    setBorderAnimation(safeBorderAnim);
    setBorderGlowEnabled(safeGlowEnabled);
    setBorderGlowMode(safeGlowMode);
    setBorderGlowColor(safeGlowColor1);
    setBorderGlowColor1(safeGlowColor1);
    setBorderGlowColor2(safeGlowColor2);
    setBorderGlowAngle(safeGlowAngle);
    setSyncGlowWithBorder(safeSyncGlow);
    setBorderGlowOpacity(safeGlowOpacity);

    if (theme !== 'custom') {
      setTheme('custom');
    }

    const newConfig = {
      ...(data?.profileConfig || {}),
      customThemeColor: safeColors[0],
      customThemeColors: safeColors,
      customThemeAngle: newAngle,
      customBorderColors: safeBorderMode ? safeBorderColors : null,
      customBorderAnimation: safeBorderAnim,
      customBorderGlowEnabled: safeGlowEnabled,
      customBorderGlowColor: safeGlowColor1,
      customBorderGlowColors: safeGlowColors,
      customBorderGlowAngle: safeGlowAngle,
      customBorderGlowSync: safeSyncGlow,
      syncGlowWithBorder: safeSyncGlow,
      customBorderGlowOpacity: safeGlowOpacity,
      borderGlowOpacity: safeGlowOpacity,
    };

    setData((prev: any) => ({ ...prev, profileConfig: newConfig }));

    const updatedUser = { ...currentUser, profileConfig: newConfig };
    setCurrentUser(updatedUser);
    localStorage.setItem('gdvnc_user', JSON.stringify(updatedUser));
    window.dispatchEvent(new Event('gdvnc_user_update'));

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      try {
        await fetch(`/api/profile/${currentUser.username}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ profileConfig: newConfig }),
        });
      } catch (err) {
        console.error('Failed to save profile config', err);
      }
    }, 400);
  };

  const handleRandomThemeColors = () => {
    if (!canAccessSupporter) return;
    const PRESETS = [
      ['#0ea5e9', '#8b5cf6'],
      ['#ec4899', '#f59e0b'],
      ['#06b6d4', '#3b82f6'],
      ['#10b981', '#06b6d4'],
      ['#a855f7', '#ec4899'],
      ['#f43f5e', '#fb923c'],
      ['#4ade80', '#3b82f6'],
      ['#00f2fe', '#4facfe'],
      ['#b224ef', '#7579ff'],
      ['#0ea5e9', '#10b981', '#a855f7'],
      ['#f43f5e', '#a855f7', '#06b6d4'],
    ];
    const picked = PRESETS[Math.floor(Math.random() * PRESETS.length)];
    const angles = [0, 45, 90, 135, 180, 270];
    const randAngle = angles[Math.floor(Math.random() * angles.length)];
    updateThemeConfig(picked, randAngle);
  };

  const handleRandomNameColor = () => {
    const RANDOM_SOLO_COLORS = [
      '#38bdf8', '#0ea5e9', '#06b6d4', '#14b8a6', '#10b981',
      '#22c55e', '#84cc16', '#eab308', '#f59e0b', '#f97316',
      '#ef4444', '#f43f5e', '#ec4899', '#d946ef', '#a855f7',
      '#8b5cf6', '#6366f1', '#3b82f6', '#facc15', '#4ade80'
    ];
    const RANDOM_GRADIENT_PAIRS = [
      ['#38bdf8', '#8b5cf6'],
      ['#ec4899', '#f59e0b'],
      ['#06b6d4', '#3b82f6'],
      ['#10b981', '#06b6d4'],
      ['#f43f5e', '#fb923c'],
      ['#a855f7', '#ec4899'],
      ['#facc15', '#ef4444'],
      ['#4ade80', '#3b82f6'],
      ['#d946ef', '#8b5cf6'],
      ['#00f2fe', '#4facfe'],
      ['#ff0844', '#ffb199'],
      ['#b224ef', '#7579ff'],
    ];
    if (!nameUseGradient) {
      const random = RANDOM_SOLO_COLORS[Math.floor(Math.random() * RANDOM_SOLO_COLORS.length)];
      setNameColor(random);
    } else {
      const pair = RANDOM_GRADIENT_PAIRS[Math.floor(Math.random() * RANDOM_GRADIENT_PAIRS.length)];
      const angles = [0, 45, 90, 135, 180];
      const randAngle = angles[Math.floor(Math.random() * angles.length)];
      setNameGradColor1(pair[0]);
      setNameGradColor2(pair[1]);
      setNameGradAngle(randAngle);
    }
  };

  const handleRandomGlowColor = () => {
    const RANDOM_SOLO_COLORS = [
      '#38bdf8', '#0ea5e9', '#06b6d4', '#10b981', '#22c55e',
      '#ef4444', '#f43f5e', '#ec4899', '#d946ef', '#a855f7',
      '#8b5cf6', '#6366f1', '#3b82f6', '#facc15', '#4ade80'
    ];
    const RANDOM_GRADIENT_PAIRS = [
      ['#38bdf8', '#8b5cf6'],
      ['#ec4899', '#f59e0b'],
      ['#06b6d4', '#3b82f6'],
      ['#10b981', '#06b6d4'],
      ['#f43f5e', '#fb923c'],
      ['#a855f7', '#ec4899'],
      ['#facc15', '#ef4444'],
      ['#4ade80', '#3b82f6'],
      ['#d946ef', '#8b5cf6'],
      ['#00f2fe', '#4facfe'],
      ['#ff0844', '#ffb199'],
      ['#b224ef', '#7579ff'],
    ];
    if (!nameGlowMode) {
      const random = RANDOM_SOLO_COLORS[Math.floor(Math.random() * RANDOM_SOLO_COLORS.length)];
      setNameGlowColor1(random);
    } else {
      const pair = RANDOM_GRADIENT_PAIRS[Math.floor(Math.random() * RANDOM_GRADIENT_PAIRS.length)];
      const angles = [0, 45, 90, 135, 180, 225, 270, 315];
      const randAngle = angles[Math.floor(Math.random() * angles.length)];
      setNameGlowColor1(pair[0]);
      setNameGlowColor2(pair[1]);
      setNameGlowAngle(randAngle);
    }
  };

  const handleSaveInfo = async () => {
    setSavingInfo(true);
    try {
      const res = await fetch(`/api/profile/${currentUser.username}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          displayName,
          gdUsername,
          country,
          bio,
          hideAllBadges,
          displayedBadgeIds,
          inputDevice: inputDevice || null,
        }),
      });
      const resData = await res.json().catch(() => null);
      if (res.ok) {
        showToast(t('settings.save_info_success'), 'success');
        try {
          const raw = localStorage.getItem('gdvnc_user');
          if (raw) {
            const u = JSON.parse(raw);
            const savedCountry = resData?.updated?.country !== undefined ? resData.updated.country : (country ? country.trim() : null);
            const nextU = { ...u, displayName, country: savedCountry, hideAllBadges, displayedBadgeIds };
            localStorage.setItem('gdvnc_user', JSON.stringify(nextU));
            setCurrentUser(nextU);
            window.dispatchEvent(new Event('gdvnc_user_update'));
          }
        } catch {}
      } else {
        showToast(resData?.error || t('settings.save_info_error'), 'error');
      }
    } catch (e) {
      showToast(t('settings.save_info_error'), 'error');
    }
    setSavingInfo(false);
  };

  const handleLogout = async () => {
    await logoutClient();
    window.location.href = '/';
  };

  const handleDeleteAccount = () => {
    setDeleteReason('');
    setDeletePassword('');
    setDeleteError('');
    setShowDeleteAccountModal(true);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteReason.trim() || deleteReason.trim().length < 3) {
      setDeleteError('Vui lòng nhập lý do xoá tài khoản (tối thiểu 3 ký tự).');
      return;
    }
    if (!deletePassword.trim()) {
      setDeleteError('Vui lòng nhập mật khẩu để xác nhận xoá tài khoản.');
      return;
    }
    setDeletingAccount(true);
    setDeleteError('');
    try {
      const res = await fetch(`/api/profile/${currentUser.username}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: deleteReason.trim(),
          password: deletePassword,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(t('settings.account_deleted'), 'success');
        handleLogout();
      } else {
        setDeleteError(json.error || t('settings.delete_failed'));
      }
    } catch {
      setDeleteError('Lỗi kết nối khi xoá tài khoản.');
    } finally {
      setDeletingAccount(false);
    }
  };

  // 2FA Handlers
  const handleSetup2FA = async () => {
    setSettingUp2fa(true);
    setTotpError('');
    try {
      const res = await fetch('/api/auth/2fa');
      const json = await res.json();
      if (!res.ok) {
        setTotpError(json.error || 'Lỗi');
        return;
      }
      setQrCode(json.qrDataUrl);
      setTotpSecret(json.secret);
      setShow2faModal(true);
    } catch (e) {
      setTotpError('Server error');
    } finally {
      setSettingUp2fa(false);
    }
  };

  const handleVerify2FA = async () => {
    setSettingUp2fa(true);
    setTotpError('');
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: totpInput }),
      });
      if (!res.ok) {
        setTotpError(t('settings.2fa_invalid'));
        return;
      }
      setShow2faModal(false);
      showToast(t('settings.2fa_success'), 'success');
      setData({ ...data, totpEnabled: true });
    } catch (e) {} finally {
      setSettingUp2fa(false);
    }
  };

  const handleDisable2FA = () => {
    setDisableTotpInput('');
    setDisableTotpError('');
    setShowDisable2faModal(true);
  };

  const handleConfirmDisable2FA = async () => {
    if (disableTotpInput.length < 6) return;
    setDisabling2fa(true);
    setDisableTotpError('');
    try {
      const res = await fetch('/api/auth/2fa', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: disableTotpInput }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setShowDisable2faModal(false);
        setDisableTotpInput('');
        showToast(t('settings.disable_2fa_success'), 'success');
        setData({ ...data, totpEnabled: false });
      } else {
        setDisableTotpError(json.error || 'Mã 2FA không chính xác.');
      }
    } catch {
      setDisableTotpError('Có lỗi xảy ra khi tắt 2FA.');
    } finally {
      setDisabling2fa(false);
    }
  };

  const _unusedDisable2FA = async () => { return;
    showConfirm(t('settings.disable_2fa_confirm'), async () => {
      try {
        const res = await fetch('/api/auth/2fa', { method: 'DELETE' });
        if (res.ok) {
          showToast(t('settings.disable_2fa_success'), 'success');
          setData({ ...data, totpEnabled: false });
        } else showToast('Có lỗi xảy ra', 'error');
      } catch (e) {}
    });
  };

  // Password Reset Handlers
  const handleSendOtp = async () => {
    if (!currentUser?.email) {
      showToast(t('settings.pwd_no_email'), 'error');
      return;
    }
    if (!captchaToken) {
      showToast(t('settings.pwd_captcha_req'), 'error');
      return;
    }
    try {
      const res = await fetch('/api/auth/send-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: currentUser.email, locale: language, captchaToken }),
      });
      const resJson = await res.json();
      if (res.ok && resJson.success) {
        setPwCooldown(60);
        showToast(t('settings.pwd_otp_sent'), 'success');
      } else {
        showToast(resJson.error || t('settings.pwd_error'), 'error');
      }
    } catch (e) {}
  };

  const handleChangePassword = async () => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: currentUser.email, otp: pwOtp, password: pwNew, locale: language }),
      });
      if (res.ok) {
        showToast(t('settings.pwd_success'), 'success');
        setShowPasswordModal(false);
      } else {
        showToast(t('settings.pwd_error'), 'error');
      }
    } catch (e) {}
  };

  const handleRedeem = async () => {
    const code = redeemCode.trim();
    if (!code) {
      showToast(t('settings.redeem_empty'), 'error');
      return;
    }
    setRedeeming(true);
    try {
      const res = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const resJson = await res.json();
      if (res.ok && resJson.success) {
        const successMsg =
          resJson.message ||
          t('settings.redeem_success').replace('{months}', String(resJson.months || 1));
        showToast(successMsg, 'success');
        setRedeemCode('');
        if (resJson.user) {
          setData((prev: any) => ({
            ...prev,
            ...resJson.user,
            supporterUntil: resJson.user.supporterUntil,
            spGrants: resJson.user.spGrants,
            spPoints: resJson.user.spPoints,
          }));
          setCurrentUser((prev: any) => ({
            ...prev,
            ...resJson.user,
          }));
          if (resJson.rewardType === 'GLITCH_THEME' || resJson.user.profileTheme === 'glitch') {
            setTheme('glitch');
          }
          const existingUser = (() => {
            try { return JSON.parse(localStorage.getItem('gdvnc_user') || '{}'); } catch { return {}; }
          })();
          localStorage.setItem('gdvnc_user', JSON.stringify({ ...existingUser, ...resJson.user }));
          window.dispatchEvent(new Event('gdvnc_user_update'));
        }
        await loadData();
      } else {
        showToast(resJson.error || t('settings.redeem_error'), 'error');
      }
    } catch {
      showToast(t('settings.redeem_server_error'), 'error');
    } finally {
      setRedeeming(false);
    }
  };

  if (loading) return <div className="p-8 text-center text-sm ui-dim">{t('common.loading')}</div>;
  if (!data) return null;

  return (
    <div className="max-w-4xl mx-auto py-8 px-4 space-y-6">
      {/* Title */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black flex items-center gap-2 ui-title">
            <Settings className="w-6 h-6 text-sky-500" />
            {t('settings.title')}
          </h1>
          <p className="text-xs ui-dim mt-1">
            Quản lý hồ sơ cá nhân, giao diện, đặc quyền Supporter và bảo mật tài khoản
          </p>
        </div>
      </div>

      {/* Top Profile Summary Card */}
      <div className="ui-card overflow-hidden shadow-sm">
        {/* Banner Cover with Overlay */}
        <div className="relative w-full h-32 sm:h-40 bg-slate-100 dark:bg-zinc-800">
          {data.coverUrl ? (
            <img src={data.coverUrl} alt="Cover" className="w-full h-full object-cover" />
          ) : (
            <img src="/default-banner.svg" alt="Default Cover" className="w-full h-full object-cover opacity-50" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
          
          <button
            type="button"
            onClick={() => setImageModal({ open: true, type: 'cover' })}
            className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-md text-white text-xs font-bold flex items-center gap-1.5 shadow-md transition-all cursor-pointer border border-white/20"
            title="Đổi ảnh bìa"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{t('settings.change_banner')}</span>
          </button>
        </div>

        {/* Identity Row */}
        <div className="px-5 pb-5 pt-0">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-10 sm:-mt-12">
            <div className="flex items-end gap-3.5">
              {/* Avatar */}
              <div className="relative shrink-0">
                <div className="p-1 rounded-2xl shadow-xl bg-white dark:bg-zinc-900 border" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}>
                  <div
                    className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden shadow-inner cursor-pointer group"
                    onClick={() => setImageModal({ open: true, type: 'avatar' })}
                    title={t('settings.change_avatar')}
                  >
                    {data.avatarUrl ? (
                      <img src={data.avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-200 dark:bg-zinc-800">
                        <UserIcon className="w-10 h-10 text-slate-400" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-[10px] font-bold backdrop-blur-xs">
                      <Camera className="w-3.5 h-3.5 mb-0.5" />
                      <span>Sửa</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Names & Info */}
              <div className="space-y-1 mb-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <UserDisplayName
                    user={data}
                    fallbackName={currentUser.username}
                    linkClan
                    className="text-lg sm:text-xl font-black ui-title drop-shadow-sm"
                  />
                  {currentUser.role === 'ADMIN' && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-red-500/15 text-red-400 border border-red-500/30 flex items-center gap-1">
                      <Crown className="w-3 h-3" /> Admin
                    </span>
                  )}
                  {currentUser.role === 'MODERATOR' && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                      <Shield className="w-3 h-3" /> Mod
                    </span>
                  )}
                </div>
                <div className="text-xs ui-dim flex items-center gap-2">
                  <span>@{currentUser.username}</span>
                  <span>·</span>
                  <Link
                    href={`/profile/${currentUser.username}`}
                    className="inline-flex items-center gap-1 text-sky-500 hover:underline font-semibold"
                  >
                    Xem trang cá nhân <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </div>

            {/* Supporter status badge & SP Coin badge */}
            <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
              {userSp > 0 && (
                <div className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30 flex items-center gap-1.5 shadow-xs">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                  <span>{userSp} SP Coin</span>
                </div>
              )}
              {isSupporter ? (
                <div className="px-3 py-1.5 rounded-xl text-xs font-bold bg-pink-500/15 text-pink-400 border border-pink-500/30 flex items-center gap-1.5 shadow-xs">
                  <Heart className="w-3.5 h-3.5 fill-pink-500 text-pink-500" />
                  <span>
                    Supporter đến{' '}
                    {new Date(data.supporterUntil || currentUser.supporterUntil).toLocaleDateString(
                      language === 'en' ? 'en-US' : 'vi-VN'
                    )}
                  </span>
                </div>
              ) : (
                <Link
                  href="/support"
                  className="tsumiki-btn-pink px-4 py-2 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] flex items-center gap-1.5 transition-all shadow-xs hover:brightness-110 active:scale-95"
                  style={{ backgroundColor: 'var(--accent)' }}
                >
                  <Heart className="w-3.5 h-3.5" />
                  <span>{language === 'en' ? 'Support' : 'Ủng hộ'}</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Category Tabs */}
      <AnimatedTabs<'general' | 'profile' | 'appearance'>
        active={activeTab}
        onChange={setActiveTab}
        themeOverride={data?.profileTheme || undefined}
        options={[
          {
            id: 'general',
            label: t('settings.tab_general') || 'Chung',
            icon: <Settings className="w-4 h-4" />,
          },
          {
            id: 'profile',
            label: t('settings.tab_profile') || 'Thông tin cá nhân',
            icon: <UserIcon className="w-4 h-4" />,
          },
          {
            id: 'appearance',
            label: t('settings.tab_appearance') || 'Giao diện',
            icon: <Palette className="w-4 h-4" />,
          },
        ]}
      />

      {/* Tab 1: General (Chung - Bảo Mật & Quà Tặng) */}
      {activeTab === 'general' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Left Sub-column */}
            <div className="space-y-6">
              {/* Redeem Gift Code */}
              <div className="ui-card p-5 space-y-4 border-amber-500/20">
                <div className="border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <h2 className="text-sm font-bold flex items-center gap-2 text-amber-500">
                    <Gift className="w-4 h-4" /> {t('settings.redeem_title')}
                  </h2>
                  <p className="text-xs ui-dim mt-0.5">{t('settings.redeem_desc')}</p>
                </div>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Ticket className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={redeemCode}
                      onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleRedeem();
                      }}
                      placeholder={t('settings.redeem_placeholder')}
                      className="w-full pl-9 pr-3 py-2 rounded-xl text-xs font-mono font-bold tracking-wider border focus:ring-1 focus:ring-amber-500 outline-none uppercase"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-ui)',
                        color: 'var(--text-title)',
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleRedeem}
                    disabled={redeeming || !redeemCode.trim()}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 shrink-0 flex items-center gap-1.5 shadow-xs"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    {redeeming ? t('settings.redeem_checking') : t('settings.redeem_btn')}
                  </button>
                </div>
              </div>

              {/* 2FA Card */}
              <div className="ui-card p-5 space-y-4">
                <div className="border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <h2 className="text-sm font-bold flex items-center gap-2 ui-title">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" /> {t('settings.security')}
                  </h2>
                  <p className="text-xs ui-dim mt-0.5">Xác thực 2 bước tăng cường bảo mật cho tài khoản</p>
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-xl border bg-emerald-500/5 border-emerald-500/20">
                  <div>
                    <div className="font-bold text-xs ui-title flex items-center gap-2">
                      <span>{t('settings.two_factor')}</span>
                      {data.totpEnabled ? (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          Đã Bật
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase bg-zinc-500/20 text-zinc-400 border border-zinc-500/30">
                          Chưa Bật
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] ui-dim mt-0.5">{t('settings.two_factor_desc')}</div>
                  </div>
                  {data.totpEnabled ? (
                    <button
                      type="button"
                      onClick={handleDisable2FA}
                      className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 font-bold text-xs rounded-xl cursor-pointer transition-colors border border-red-500/20"
                    >
                      {t('settings.disable_2fa')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSetup2FA}
                      className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 font-bold text-xs rounded-xl cursor-pointer transition-colors border border-emerald-500/20"
                    >
                      {t('settings.enable_2fa')}
                    </button>
                  )}
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPasswordModal(true)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                    style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                  >
                    <Lock className="w-4 h-4 text-sky-500" /> {t('settings.change_password')}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Sub-column */}
            <div className="space-y-6">
              {/* Support & Logout Card */}
              <div className="ui-card p-5 space-y-3">
                <div className="border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
                  <h2 className="text-sm font-bold flex items-center gap-2 ui-title">
                    <HelpCircle className="w-4 h-4 text-pink-500" /> Liên Kết & Phiên Đăng Nhập
                  </h2>
                </div>

                {/* Discord & Google Link-Only OAuth */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between p-2.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}>
                    <div className="min-w-0">
                      <div className="font-bold ui-title">Discord</div>
                      <div className="text-[11px] ui-dim truncate flex items-center gap-1">
                        <span className="truncate">
                          {oauthInfo.discordId ? (oauthInfo.discordOAuthUsername || 'Đã liên kết') : 'Chưa liên kết'}
                        </span>
                        {Boolean(oauthInfo.discordId || oauthInfo.discordOAuthUsername) && (
                          <span title="Đã liên kết Discord"><CheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" /></span>
                        )}
                      </div>
                    </div>
                    {oauthInfo.discordId ? (
                      <button
                        type="button"
                        disabled={unlinkingProvider === 'discord'}
                        onClick={async () => {
                          setUnlinkingProvider('discord');
                          try {
                            const r = await fetch('/api/auth/oauth/discord', { method: 'DELETE' });
                            if (r.ok) {
                              setOauthInfo((p) => ({ ...p, discordId: null, discordOAuthUsername: null }));
                              showToast('Đã gỡ liên kết Discord.', 'success');
                            }
                          } finally {
                            setUnlinkingProvider(null);
                          }
                        }}
                        className="px-3 py-1 rounded-lg text-[11px] font-bold bg-red-500/15 text-red-500 border border-red-500/25 cursor-pointer"
                      >
                        Gỡ liên kết
                      </button>
                    ) : (
                      <a
                        href="/api/auth/oauth/discord?mode=link"
                        className="px-3 py-1 rounded-lg text-[11px] font-bold text-white cursor-pointer"
                        style={{ backgroundColor: '#5865F2' }}
                      >
                        Liên kết
                      </a>
                    )}
                  </div>

                  <div className="flex items-center justify-between p-2.5 rounded-xl border text-xs" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}>
                    <div className="min-w-0">
                      <div className="font-bold ui-title">Google</div>
                      <div className="text-[11px] ui-dim truncate">
                        {oauthInfo.googleId ? (oauthInfo.googleEmail || 'Đã liên kết') : 'Chưa liên kết'}
                      </div>
                    </div>
                    {oauthInfo.googleId ? (
                      <button
                        type="button"
                        disabled={unlinkingProvider === 'google'}
                        onClick={async () => {
                          setUnlinkingProvider('google');
                          try {
                            const r = await fetch('/api/auth/oauth/google', { method: 'DELETE' });
                            if (r.ok) {
                              setOauthInfo((p) => ({ ...p, googleId: null, googleEmail: null }));
                              showToast('Đã gỡ liên kết Google.', 'success');
                            }
                          } finally {
                            setUnlinkingProvider(null);
                          }
                        }}
                        className="px-3 py-1 rounded-lg text-[11px] font-bold bg-red-500/15 text-red-500 border border-red-500/25 cursor-pointer"
                      >
                        Gỡ liên kết
                      </button>
                    ) : (
                      <a
                        href="/api/auth/oauth/google?mode=link"
                        className="px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                      >
                        Liên kết
                      </a>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPasswordModal(true)}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border rounded-xl text-xs font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors"
                  style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  <Lock className="w-4 h-4 text-sky-500" /> {t('settings.change_password')}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-red-500/15 hover:bg-red-500/25 text-red-500 rounded-xl text-xs font-bold cursor-pointer transition-colors border border-red-500/30"
                >
                  <LogOut className="w-4 h-4" /> {t('settings.logout')}
                </button>
              </div>

              {/* Danger Zone: Delete Account */}
              <div className="ui-card p-5 space-y-3 border-red-500/25 bg-red-500/5">
                <h2 className="text-sm font-bold flex items-center gap-2 text-red-500 border-b border-red-500/20 pb-2">
                  <Trash2 className="w-4 h-4" /> {t('settings.delete_account')}
                </h2>
                <p className="text-xs ui-dim leading-relaxed">{t('settings.delete_account_warn')}</p>
                <button
                  type="button"
                  onClick={handleDeleteAccount}
                  className="px-4 py-2.5 bg-red-500/15 hover:bg-red-500/25 text-red-500 rounded-xl text-xs font-bold w-full cursor-pointer transition-colors border border-red-500/30"
                >
                  {t('settings.delete_account_btn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Profile (Thông Tin Cá Nhân) */}
      {/* Tab 2: Profile (Trang Cá Nhân & Giao Diện Hồ Sơ) */}
      {activeTab === 'profile' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          {/* Sub-tab navigation inside Profile */}
          <div className="flex items-center gap-2 p-1.5 rounded-2xl w-fit border shadow-xs" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}>
            <button
              type="button"
              onClick={() => setProfileSubTab('info')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                profileSubTab === 'info'
                  ? 'bg-sky-500 text-white shadow-sm'
                  : 'ui-dim hover:text-white'
              }`}
            >
              <UserIcon className="w-3.5 h-3.5" />
              <span>{language === 'en' ? 'Profile Details' : 'Thông Tin Cá Nhân'}</span>
            </button>
            <button
              type="button"
              onClick={() => setProfileSubTab('theme')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                profileSubTab === 'theme'
                  ? 'bg-purple-500 text-white shadow-sm'
                  : 'ui-dim hover:text-white'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>{language === 'en' ? 'Profile Theme & Appearance' : 'Giao Diện Hồ Sơ'}</span>
            </button>
            <button
              type="button"
              onClick={() => setProfileSubTab('font')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 ${
                profileSubTab === 'font'
                  ? 'bg-pink-500 text-white shadow-sm'
                  : 'ui-dim hover:text-white'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>{t('settings.tab_font') || 'Font'}</span>
            </button>
          </div>

          {profileSubTab === 'info' && (
            <div className="space-y-6">
          <div className="ui-card p-6 space-y-6">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2 ui-title">
                  <UserIcon className="w-4 h-4 text-sky-500" /> Thông Tin Hồ Sơ & Mạng Xã Hội
                </h2>
                <p className="text-xs ui-dim mt-0.5">
                  Cập nhật các liên kết tài khoản và mô tả ngắn hiển thị công khai trên GDVN
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 p-4 rounded-xl border space-y-2.5" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-bold ui-title">
                    {language === 'en' ? 'Change Username' : 'Đổi tên đăng nhập (Username)'}
                  </label>
                  <span className="text-[11px] font-mono ui-dim">
                    @{currentUser?.username}
                  </span>
                </div>
                {(() => {
                  const changedAt = data?.usernameChangedAt || currentUser?.usernameChangedAt;
                  const cooldownMs = 7 * 24 * 60 * 60 * 1000;
                  const remainingMs = changedAt ? Math.max(0, new Date(changedAt).getTime() + cooldownMs - Date.now()) : 0;
                  const inCooldown = remainingMs > 0;
                  const remDays = Math.floor(remainingMs / (24 * 60 * 60 * 1000));
                  const remHours = Math.ceil((remainingMs % (24 * 60 * 60 * 1000)) / (60 * 60 * 1000));
                  return (
                    <>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder={currentUser?.username || 'Username mới (3–24 ký tự)'}
                          maxLength={24}
                          disabled={inCooldown || changingUsername}
                          className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold border focus:ring-1 focus:ring-sky-500 outline-none disabled:opacity-50"
                          style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                        />
                        <button
                          type="button"
                          disabled={inCooldown || changingUsername || !newUsername.trim()}
                          onClick={async () => {
                            setChangingUsername(true);
                            try {
                              const res = await fetch('/api/auth/change-username', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ username: newUsername.trim(), locale: language }),
                              });
                              const resData = await res.json();
                              if (!res.ok || !resData.success) {
                                showToast(resData.error || 'Không thể đổi tên đăng nhập.', 'error');
                                return;
                              }
                              const nextUser = {
                                ...currentUser,
                                username: resData.username,
                                usernameChangedAt: resData.usernameChangedAt,
                              };
                              setCurrentUser(nextUser);
                              setData((prev: any) => ({
                                ...prev,
                                username: resData.username,
                                usernameChangedAt: resData.usernameChangedAt,
                              }));
                              setNewUsername('');
                              localStorage.setItem('gdvnc_user', JSON.stringify(nextUser));
                              window.dispatchEvent(new Event('gdvnc_user_update'));
                              showToast(
                                language === 'en'
                                  ? `Username changed to @${resData.username}!`
                                  : `Đã đổi tên đăng nhập thành @${resData.username}!`,
                                'success'
                              );
                            } catch {
                              showToast('Lỗi kết nối máy chủ.', 'error');
                            } finally {
                              setChangingUsername(false);
                            }
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] cursor-pointer transition-opacity hover:opacity-90 disabled:opacity-50 shrink-0"
                          style={{ backgroundColor: 'var(--accent)' }}
                        >
                          {changingUsername ? (language === 'en' ? 'Saving...' : 'Đang đổi...') : (language === 'en' ? 'Update' : 'Đổi Username')}
                        </button>
                      </div>
                      <p className="text-[11px] ui-dim">
                        {inCooldown
                          ? (language === 'en'
                              ? `Cooldown active: you can change again in ${remDays}d ${remHours}h.`
                              : `Đang trong thời gian chờ 7 ngày: có thể đổi lại sau ${remDays > 0 ? `${remDays} ngày ` : ''}${remHours} giờ.`)
                          : (language === 'en'
                              ? 'Can be changed once every 7 days. Changing this will update your /profile/<username> URL.'
                              : '7 ngày đổi 1 lần (3–24 ký tự chữ không dấu & số). Đổi xong đường dẫn /profile/<username> sẽ đổi theo.')}
                      </p>
                    </>
                  );
                })()}
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-bold ui-dim block mb-1.5">Tên hiển thị (Display Name)</label>
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-amber-500/10 text-amber-500 shrink-0 border border-amber-500/20">
                    <UserIcon className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Tên hiển thị tuỳ chỉnh (để trống sẽ dùng tên đăng nhập)"
                    maxLength={32}
                    className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold border focus:ring-1 focus:ring-sky-500 outline-none"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                  />
                </div>
                <p className="text-[11px] ui-dim mt-1">Tên này sẽ hiển thị trên Bảng xếp hạng, Clan và Profile mà không thay đổi tên đăng nhập.</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold ui-dim">{t('settings.gd_username')}</label>
                  {Boolean(data?.gdVerified && data?.gdUsername?.trim()) && gdUsername.trim().toLowerCase() === data.gdUsername.trim().toLowerCase() ? (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Đã xác minh
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowGdVerifyModal(true)}
                      className="px-2 py-0.5 rounded-md text-[10px] font-black tracking-wider bg-amber-500/15 hover:bg-amber-500/25 text-amber-500 border border-amber-500/30 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <ShieldCheck className="w-3 h-3" /> Xác minh
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-sky-500/10 text-sky-500 shrink-0 border border-sky-500/20">
                    <Gamepad2 className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={gdUsername}
                    onChange={(e) => setGdUsername(e.target.value)}
                    placeholder="VD: Player123"
                    className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold border focus:ring-1 focus:ring-sky-500 outline-none"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold ui-dim">{t('settings.discord_tag')}</label>
                  {Boolean(oauthInfo.discordId || oauthInfo.discordOAuthUsername) && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                      <Check className="w-3 h-3" /> Đã liên kết
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-indigo-500/10 text-indigo-500 shrink-0 border border-indigo-500/20">
                    <MessageSquare className="w-4 h-4" />
                  </div>
                  <div
                    className="flex-1 px-3 py-2 rounded-xl text-xs font-semibold border flex items-center justify-between gap-1.5 min-w-0"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: (oauthInfo.discordId || oauthInfo.discordOAuthUsername) ? 'var(--text-title)' : 'var(--text-dim)' }}
                  >
                    <span className="truncate">
                      {(oauthInfo.discordId || oauthInfo.discordOAuthUsername)
                        ? (oauthInfo.discordOAuthUsername || 'Đã liên kết Discord')
                        : 'Chưa liên kết (vào tab Chung → Liên kết Discord)'}
                    </span>
                    {Boolean(oauthInfo.discordId || oauthInfo.discordOAuthUsername) && (
                      <span title="Đã liên kết Discord"><CheckCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" /></span>
                    )}
                  </div>
                </div>
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold ui-dim">Vị trí (Tỉnh/Thành phố, Việt Nam)</label>
                  
                </div>
                <LocationPicker
                  value={country}
                  onChange={(val) => setCountry(val)}
                />
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-bold ui-dim block mb-1.5">Thiết bị chơi (có thể chọn nhiều)</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'MOUSE', label: 'Chuột' },
                    { id: 'KEYBOARD', label: 'Bàn phím' },
                    { id: 'SAYO', label: 'Sayo Device' },
                    { id: 'TOUCH', label: 'Cảm ứng' },
                    { id: 'PSYCHIC', label: 'Năng lực tâm linh' },
                  ].map((dev) => {
                    const selected = inputDevice
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const active = selected.includes(dev.id);
                    return (
                      <button
                        key={dev.id}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? selected.filter((s) => s !== dev.id)
                            : [...selected, dev.id];
                          setInputDevice(next.join(','));
                        }}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer"
                        style={{
                          backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                          color: active ? 'var(--accent-fg)' : 'var(--text-dim)',
                          borderColor: active ? 'var(--accent)' : 'var(--border-ui)',
                        }}
                      >
                        {dev.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="text-xs font-bold ui-dim block mb-1.5">{t('profile.bio') || 'Tiểu sử cá nhân'}</label>
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Viết vài dòng giới thiệu về bản thân bạn..."
                  rows={3}
                  className="w-full px-3 py-2.5 rounded-xl text-xs font-medium border focus:ring-1 focus:ring-sky-500 outline-none resize-y"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                />
              </div>
            </div>

            <div className="flex items-center justify-end pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={handleSaveInfo}
                disabled={savingInfo}
                className="px-5 py-2.5 bg-sky-500 hover:bg-sky-600 text-white rounded-xl text-xs font-bold cursor-pointer transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{savingInfo ? t('common.saving') : t('settings.save_info')}</span>
              </button>
            </div>
          </div>

          {/* Badge Display Preferences Card */}
          <div className="ui-card p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h2 className="text-sm font-bold flex items-center gap-2 ui-title">
                  <Shield className="w-4 h-4 text-amber-500" /> Cài Đặt Hiển Thị Huy Hiệu & Vai Trò
                </h2>
                <p className="text-xs ui-dim mt-0.5">
                  Chọn tối đa 3 huy hiệu bạn sở hữu để hiển thị nổi bật trên đầu trang cá nhân (hoặc ẩn toàn bộ)
                </p>
              </div>
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hideAllBadges}
                onChange={(e) => setHideAllBadges(e.target.checked)}
                className="w-4 h-4 rounded text-sky-500 cursor-pointer"
              />
              <span className="text-xs font-bold ui-title">
                Ẩn toàn bộ huy hiệu trên đầu trang cá nhân
              </span>
            </label>

            {!hideAllBadges && (
              <div className="space-y-3 pt-2">
                <div className="text-xs font-semibold ui-dim">
                  Chọn tối đa 3 huy hiệu yêu thích ({displayedBadgeIds.length}/3 đã chọn):
                  {displayedBadgeIds.length === 0 && (
                    <span className="ml-1 text-amber-500 font-bold">(Mặc định tự động chọn 3 huy hiệu bậc cao nhất)</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {(data?.badges || []).map((b: any) => {
                    const isChecked = displayedBadgeIds.includes(b.id);
                    const toggleBadge = () => {
                      if (isChecked) {
                        setDisplayedBadgeIds((prev) => prev.filter((id) => id !== b.id));
                      } else {
                        if (displayedBadgeIds.length >= 3) {
                          showToast('Chỉ được chọn tối đa 3 huy hiệu để hiển thị trên đầu trang', 'error');
                          return;
                        }
                        setDisplayedBadgeIds((prev) => [...prev, b.id]);
                      }
                    };

                    return (
                      <div
                        key={b.id}
                        onClick={toggleBadge}
                        className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                          isChecked ? 'ring-2 ring-sky-500 bg-sky-500/10 border-sky-500' : 'hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                        style={{ borderColor: isChecked ? undefined : 'var(--border-ui)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <BadgeIcon icon={b.icon || 'Star'} color={b.color} color2={b.color2} effect={b.effect} className="w-5 h-5 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold ui-title truncate">{b.name}</div>
                            {b.description && <div className="text-[10px] ui-dim truncate">{b.description}</div>}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="w-4 h-4 rounded text-sky-500 pointer-events-none"
                        />
                      </div>
                    );
                  })}
                  {(data?.badges || []).length === 0 && (
                    <div className="sm:col-span-3 text-center py-4 text-xs ui-dim italic">
                      Bạn chưa sở hữu huy hiệu tùy chỉnh nào. Các vai trò hệ thống sẽ tự động hiển thị.
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={handleSaveInfo}
                disabled={savingInfo}
                className="px-5 py-2.5 bg-sky-500 hover:bg-sky-600 text-white rounded-xl text-xs font-bold cursor-pointer transition-all shadow-sm flex items-center gap-1.5 disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{savingInfo ? t('common.saving') : 'Lưu Cài Đặt Huy Hiệu'}</span>
              </button>
            </div>
          </div>

          {/* Toggle ẩn danh supporter */}
          <div className="ui-card p-5 flex items-center justify-between gap-4 border" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="space-y-0.5">
              <div className="text-xs font-bold ui-title flex items-center gap-2">
                <Heart className="w-3.5 h-3.5 text-pink-500" />
                {language === 'en' ? 'Hide from Supporter Leaderboards' : 'Ẩn danh khỏi bảng vinh danh Supporter'}
              </div>
              <div className="text-[11px] ui-dim">
                {language === 'en'
                  ? 'When enabled, your username will not appear in the supporter highlights on the homepage.'
                  : 'Khi bật, tên của bạn sẽ không xuất hiện trong các box vinh danh Supporter trên trang chủ.'}
              </div>
            </div>
            <input
              type="checkbox"
              checked={Boolean(data?.hideSupporterPublic)}
              onChange={async (e) => {
                const nextVal = e.target.checked;
                setData({ ...data, hideSupporterPublic: nextVal });
                await fetch('/api/profile/' + currentUser.username, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ hideSupporterPublic: nextVal }),
                });
                showToast(language === 'en' ? 'Supporter visibility updated!' : 'Đã cập nhật tùy chọn hiển thị Supporter!', 'success');
              }}
              className="w-4 h-4 rounded cursor-pointer accent-sky-500 shrink-0"
            />
          </div>
            </div>
          )}

          {profileSubTab === 'theme' && (
            <div className="space-y-6">
          {/* Profile Theme Card */}
          <div className="ui-card p-6 space-y-4">
            <div className="border-b pb-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-sm font-bold flex items-center gap-2 text-purple-500">
                <Palette className="w-4 h-4" /> {t('settings.profile_theme')}
              </h2>
              <p className="text-xs ui-dim mt-0.5">{t('settings.profile_theme_desc')}</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {[
                { id: 'sky', label: t('theme.sky') || 'Christmas', color: 'bg-blue-900' },
                { id: 'sakura', label: t('theme.sakura') || 'Cozy', color: 'bg-amber-800', supporterOnly: true },
                { id: 'mono', label: t('theme.mono') || 'Mono', color: 'bg-gray-500' },
                { id: 'mint', label: t('theme.mint') || 'RGB', color: 'bg-emerald-400', supporterOnly: true },
                {
                  id: 'custom',
                  label: t('theme.custom') || 'Custom',
                  color: themeColors.length > 1 ? '' : 'bg-gradient-to-r from-pink-500 to-sky-500',
                  style:
                    themeColors.length > 1
                      ? { background: `linear-gradient(${themeAngle}deg, ${themeColors.join(', ')})` }
                      : undefined,
                  supporterOnly: true,
                },
                { id: 'lavender', label: 'iNeQaH', color: 'bg-purple-500', supporterOnly: true },
                ...(data?.hasGlitchTheme || currentUser?.hasGlitchTheme
                  ? [{ id: 'glitch', label: '???', color: 'gdvn-swatch-glitch', supporterOnly: false }]
                  : []),
              ].map((th) => {
                const effectiveTheme = ['futurism', 'floral-cat', 'miku-teto', 'cute-cat', 'owo'].includes(data.profileTheme || '')
                  ? 'sky'
                  : (data.profileTheme || 'sky');
                const isSelected = effectiveTheme === th.id;
                const isLocked = Boolean(th.supporterOnly && !canAccessSupporter);
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={async () => {
                      if (isLocked) {
                        showToast(
                          language === 'en'
                            ? 'This theme requires Supporter role.'
                            : 'Giao diện này yêu cầu đặc quyền Supporter.',
                          'error'
                        );
                        return;
                      }
                      setTheme(th.id as any);
                      setData({ ...data, profileTheme: th.id });
                      await fetch('/api/profile/' + currentUser.username, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ profileTheme: th.id }),
                      });
                      const updatedUser = { ...currentUser, profileTheme: th.id };
                      setCurrentUser(updatedUser);
                      localStorage.setItem('gdvnc_user', JSON.stringify(updatedUser));
                      showToast(t('settings.profile_theme_saved'), 'success');
                      window.dispatchEvent(new Event('gdvnc_user_update'));
                    }}
                    className={`flex items-center gap-2.5 p-3 rounded-2xl border text-xs font-bold transition-all relative ${
                      ['sky', 'sakura', 'lavender'].includes(th.id) ? `gdvn-theme-preview-${th.id}` : ''
                    } ${
                      isLocked
                        ? 'opacity-65 cursor-not-allowed'
                        : 'cursor-pointer hover:brightness-105'
                    } ${
                      isSelected
                        ? 'ring-2 ring-purple-500 shadow-xs'
                        : ''
                    }`}
                    style={!isSelected ? { borderColor: 'var(--border-ui)' } : {}}
                    title={isLocked ? (language === 'en' ? 'Supporter Required' : 'Yêu cầu Supporter') : undefined}
                  >
                    <span
                      className={`w-3.5 h-3.5 rounded-full shrink-0 ${th.color}`}
                      style={th.style}
                    />
                    <span className="truncate">{th.label}</span>
                    {isLocked ? (
                      <Lock className="w-3.5 h-3.5 ml-auto text-pink-400 shrink-0" />
                    ) : isSelected ? (
                      <Check className="w-3.5 h-3.5 ml-auto text-purple-500 shrink-0" />
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* Sáng / Tối Switch Button (không chú thích gì thêm ngoài sáng tối trên nút) */}
            <div className="pt-2 flex items-center justify-start">
              <div className="flex items-center gap-2.5 bg-slate-500/5 p-1.5 px-3 rounded-2xl border" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => { if (profileMode !== 'light') handleToggleProfileMode('light'); }}
                  className={`flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                    profileMode === 'light'
                      ? 'text-amber-500 dark:text-amber-400 font-extrabold'
                      : 'ui-dim hover:text-amber-400 opacity-60'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>{t('settings.theme_mode_light')}</span>
                </button>

                {/* Switch Toggle */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={profileMode === 'dark'}
                  onClick={() => handleToggleProfileMode()}
                  className={`w-12 h-6 rounded-full p-0.5 transition-colors duration-300 ease-in-out cursor-pointer relative focus:outline-none shrink-0 ${
                    profileMode === 'dark' ? 'bg-indigo-600' : 'bg-amber-400'
                  }`}
                  title={language === 'en' ? 'Switch Light / Dark' : 'Chuyển đổi Sáng / Tối'}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white shadow-md transform transition-transform duration-300 ease-in-out flex items-center justify-center ${
                      profileMode === 'dark' ? 'translate-x-6 text-indigo-600' : 'translate-x-0 text-amber-500'
                    }`}
                  >
                    {profileMode === 'dark' ? <Moon className="w-3 h-3 fill-current" /> : <Sun className="w-3 h-3 fill-current" />}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => { if (profileMode !== 'dark') handleToggleProfileMode('dark'); }}
                  className={`flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
                    profileMode === 'dark'
                      ? 'text-indigo-400 font-extrabold'
                      : 'ui-dim hover:text-indigo-400 opacity-60'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>{t('settings.theme_mode_dark')}</span>
                </button>
              </div>
            </div>

            {/* Default Profile Chart Mode */}
            <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <label className="text-xs font-bold ui-dim block">Chế độ hiển thị mặc định trên biểu đồ Profile</label>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'CLASSIC', label: 'Classic' },
                  { id: 'PLATFORMER', label: 'Platformer' },
                  { id: 'CHALLENGE', label: 'Challenge' },
                  { id: 'CREATOR', label: 'Creator' },
                  { id: 'STARS', label: 'Star' },
                  { id: 'MOONS', label: 'Moon' },
                  { id: 'DEMONS', label: 'Demon' },
                  { id: 'ACTIVITY', label: 'Hoạt động (Tuần)' },
                ].map((m) => {
                  const active = defaultProfileMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={async () => {
                        setDefaultProfileMode(m.id);
                        setData((prev: any) => ({ ...prev, defaultProfileMode: m.id }));
                        await fetch('/api/profile/' + currentUser.username, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ defaultProfileMode: m.id }),
                        });
                        showToast(`Đã đặt ${m.label} làm chế độ mặc định trên Profile.`, 'success');
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer"
                      style={{
                        backgroundColor: active ? 'var(--accent)' : 'var(--bg-subtle)',
                        color: active ? 'var(--accent-fg)' : 'var(--text-dim)',
                        borderColor: active ? 'var(--accent)' : 'var(--border-ui)',
                      }}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Supporter Theme Perks */}
          <div className="ui-card p-6 space-y-6 border-pink-500/20 relative">
            <div className="border-b pb-3 flex items-center justify-between gap-3 flex-wrap" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold flex items-center gap-2 text-pink-500">
                    <Heart className="w-4 h-4" /> {t('settings.supporter_perks')} — Màu Sắc & Hiệu Ứng
                  </h2>
                  {!canAccessSupporter && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-pink-500/15 text-pink-400 border border-pink-500/30 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      {language === 'en' ? 'Supporter Required' : 'Yêu cầu Supporter'}
                    </span>
                  )}
                </div>
                <p className="text-xs ui-dim mt-0.5">
                  Tùy biến dải màu chủ đạo, góc xoay gradient và hiệu ứng phát sáng viền cho theme Custom
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!canAccessSupporter && (
                  <Link
                    href="/support"
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-pink-500 hover:bg-pink-600 text-white flex items-center gap-1.5 transition-all shadow-xs"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>{language === 'en' ? 'Upgrade Supporter' : 'Nâng cấp Supporter'}</span>
                  </Link>
                )}
                {themeColors.length >= 2 && (
                  <span className="text-[11px] font-mono font-bold px-2.5 py-1 rounded-lg bg-pink-500/10 text-pink-500 border border-pink-500/20">
                    {themeAngle}°
                  </span>
                )}
              </div>
            </div>

            {/* Controls body */}
            <div className={`space-y-6 ${!canAccessSupporter ? 'opacity-60 pointer-events-none select-none' : ''}`}>

              {/* Theme Colors & Gradient Section */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                    {t('settings.custom_colors')}
                  </label>
                  <button
                    type="button"
                    onClick={handleRandomThemeColors}
                    className="px-2.5 py-1 text-xs font-bold rounded-lg border border-pink-500/30 bg-pink-500/10 text-pink-400 hover:bg-pink-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                    title="Phối màu ngẫu nhiên"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Ngẫu Nhiên</span>
                  </button>
                </div>
                <p className="text-xs ui-dim leading-relaxed">
                  {t('settings.custom_colors_desc')}
                </p>

                {/* Color swatches */}
                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {themeColors.map((col, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 p-1.5 pr-2.5 rounded-2xl border bg-slate-500/5 transition-all shadow-xs"
                      style={{ borderColor: 'var(--border-ui)' }}
                    >
                      <ColorPicker
                        value={col}
                        onChange={(nextHex) => {
                          const next = [...themeColors];
                          next[idx] = nextHex;
                          updateThemeConfig(next, themeAngle);
                        }}
                        size={32}
                        round
                        ariaLabel={`${t('settings.color')} ${idx + 1}`}
                      />
                      <span className="font-mono text-xs font-bold uppercase">{col}</span>
                      {themeColors.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const next = themeColors.filter((_, i) => i !== idx);
                            updateThemeConfig(next, themeAngle);
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                          title={t('settings.remove_color')}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}

                  {themeColors.length < 5 && (
                    <button
                      type="button"
                      onClick={() => {
                        const PRESET_ADD = ['#ec4899', '#8b5cf6', '#3b82f6', '#10b981', '#f59e0b'];
                        const nextColor = PRESET_ADD[themeColors.length] || '#ec4899';
                        const next = [...themeColors, nextColor];
                        updateThemeConfig(next, themeAngle);
                      }}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed text-xs font-bold ui-dim hover:text-pink-500 hover:border-pink-500/40 transition-colors cursor-pointer"
                      style={{ borderColor: 'var(--border-ui)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      {t('settings.add_color')}
                    </button>
                  )}
                </div>

                {/* Gradient Direction & Preview when >= 2 colors */}
                {themeColors.length >= 2 && (
                  <div
                    className="p-3.5 rounded-2xl border space-y-3 bg-slate-500/5 mt-3 animate-in fade-in duration-200"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <CircularAnglePicker
                      value={themeAngle}
                      onChange={(deg) => updateThemeConfig(themeColors, deg)}
                      label={t('settings.gradient_angle')}
                      accentColor="var(--accent, #ec4899)"
                    />

                    <div
                      className="w-full h-5 rounded-lg border shadow-inner transition-all duration-300"
                      style={{
                        borderColor: 'var(--border-ui)',
                        background: `linear-gradient(${themeAngle}deg, ${themeColors.join(', ')})`,
                      }}
                    />
                  </div>
                )}
              </div>

              {/* Border Customization Section */}
              <div className="pt-4 border-t space-y-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <div>
                    <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                      {t('settings.custom_border_title')}
                    </label>
                    <p className="text-xs ui-dim mt-0.5">{t('settings.custom_border_desc')}</p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold ui-dim hover:text-pink-500 transition-colors">
                    <input
                      type="checkbox"
                      checked={customBorderMode}
                      onChange={(e) => {
                        const nextMode = e.target.checked;
                        updateThemeConfig(themeColors, themeAngle, nextMode, borderColors, borderAnimation);
                      }}
                      className="rounded accent-pink-500 cursor-pointer"
                    />
                    <span>{t('settings.custom_border_toggle')}</span>
                  </label>
                </div>

                {customBorderMode && (
                  <div className="space-y-3 animate-in fade-in duration-200">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {borderColors.map((col, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-1.5 pr-2.5 rounded-2xl border bg-slate-500/5 transition-all shadow-xs"
                          style={{ borderColor: 'var(--border-ui)' }}
                        >
                          <ColorPicker
                            value={col}
                            onChange={(nextHex) => {
                              const next = [...borderColors];
                              next[idx] = nextHex;
                              updateThemeConfig(themeColors, themeAngle, customBorderMode, next, borderAnimation);
                            }}
                            size={32}
                            round
                            ariaLabel={`${t('settings.border_color')} ${idx + 1}`}
                          />
                          <span className="font-mono text-xs font-bold uppercase">{col}</span>
                          {borderColors.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const next = borderColors.filter((_, i) => i !== idx);
                                updateThemeConfig(themeColors, themeAngle, customBorderMode, next, borderAnimation);
                              }}
                              className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                              title={t('settings.remove_color')}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}

                      {borderColors.length < 4 && (
                        <button
                          type="button"
                          onClick={() => {
                            const PRESET_BORDER = ['#38bdf8', '#ec4899', '#a855f7', '#10b981'];
                            const nextColor = PRESET_BORDER[borderColors.length] || '#ec4899';
                            const next = [...borderColors, nextColor];
                            updateThemeConfig(themeColors, themeAngle, customBorderMode, next, borderAnimation);
                          }}
                          className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed text-xs font-bold ui-dim hover:text-pink-500 hover:border-pink-500/40 transition-colors cursor-pointer"
                          style={{ borderColor: 'var(--border-ui)' }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          {t('settings.add_border_color')}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between p-3 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-xs font-bold ui-dim">{t('settings.custom_border_anim')}</span>
                    <input
                      type="checkbox"
                      checked={borderAnimation}
                      onChange={(e) => {
                        const nextAnim = e.target.checked;
                        updateThemeConfig(
                          themeColors,
                          themeAngle,
                          customBorderMode,
                          borderColors,
                          nextAnim,
                          borderGlowEnabled,
                          borderGlowColor1,
                          borderGlowMode,
                          [borderGlowColor1, borderGlowColor2],
                          borderGlowAngle,
                          syncGlowWithBorder,
                          borderGlowOpacity
                        );
                      }}
                      className="cursor-pointer accent-pink-500"
                    />
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-subtle)' }}>
                    <span className="text-xs font-bold ui-dim">{t('settings.custom_border_glow')}</span>
                    <input
                      type="checkbox"
                      checked={borderGlowEnabled}
                      onChange={(e) => {
                        const nextGlow = e.target.checked;
                        updateThemeConfig(
                          themeColors,
                          themeAngle,
                          customBorderMode,
                          borderColors,
                          borderAnimation,
                          nextGlow,
                          borderGlowColor1,
                          borderGlowMode,
                          [borderGlowColor1, borderGlowColor2],
                          borderGlowAngle,
                          syncGlowWithBorder,
                          borderGlowOpacity
                        );
                      }}
                      className="cursor-pointer accent-pink-500"
                    />
                  </div>
                </div>

                {borderGlowEnabled && (
                  <div className="p-3.5 rounded-xl border bg-slate-500/5 space-y-3.5 animate-in fade-in duration-200" style={{ borderColor: 'var(--border-subtle)' }}>
                    {/* Sync Glow with Border toggle */}
                    <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div>
                        <span className="text-xs font-bold ui-dim">{t('settings.custom_border_glow_sync')}</span>
                        <p className="text-[11px] ui-dim opacity-75 mt-0.5">
                          {syncGlowWithBorder
                            ? (language === 'en' ? 'Glow automatically mirrors border colors.' : 'Glow tự động đồng bộ theo màu và gradient của viền.')
                            : (language === 'en' ? 'Customize glow colors independently.' : 'Chỉnh màu glow riêng biệt với viền.')}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={syncGlowWithBorder}
                        onChange={(e) => {
                          const nextSync = e.target.checked;
                          updateThemeConfig(
                            themeColors,
                            themeAngle,
                            customBorderMode,
                            borderColors,
                            borderAnimation,
                            borderGlowEnabled,
                            borderGlowColor1,
                            borderGlowMode,
                            [borderGlowColor1, borderGlowColor2],
                            borderGlowAngle,
                            nextSync,
                            borderGlowOpacity
                          );
                        }}
                        className="cursor-pointer accent-pink-500"
                      />
                    </div>

                    {!syncGlowWithBorder && (
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold ui-dim">{t('settings.custom_border_glow_color')}</span>
                          <div className="flex rounded-lg border p-0.5 bg-black/20 text-xs font-bold" style={{ borderColor: 'var(--border-subtle)' }}>
                            <button
                              type="button"
                              onClick={() => updateThemeConfig(themeColors, themeAngle, customBorderMode, borderColors, borderAnimation, borderGlowEnabled, borderGlowColor1, false, [borderGlowColor1], borderGlowAngle, false, borderGlowOpacity)}
                              className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                                !borderGlowMode ? 'bg-pink-500 text-white' : 'ui-dim hover:text-pink-400'
                              }`}
                            >
                              Đơn sắc
                            </button>
                            <button
                              type="button"
                              onClick={() => updateThemeConfig(themeColors, themeAngle, customBorderMode, borderColors, borderAnimation, borderGlowEnabled, borderGlowColor1, true, [borderGlowColor1, borderGlowColor2], borderGlowAngle, false, borderGlowOpacity)}
                              className={`px-2.5 py-0.5 rounded text-[11px] font-bold transition-all cursor-pointer ${
                                borderGlowMode ? 'bg-pink-500 text-white' : 'ui-dim hover:text-pink-400'
                              }`}
                            >
                              Gradient
                            </button>
                          </div>
                        </div>

                        {!borderGlowMode ? (
                          <div className="flex items-center gap-3">
                            <ColorPicker
                              value={borderGlowColor1}
                              onChange={(nextHex) => {
                                updateThemeConfig(themeColors, themeAngle, customBorderMode, borderColors, borderAnimation, borderGlowEnabled, nextHex, false, [nextHex], borderGlowAngle, false, borderGlowOpacity);
                              }}
                              size={32}
                              round
                              ariaLabel={t('settings.custom_border_glow_color')}
                            />
                            <span className="font-mono text-xs font-bold uppercase">{borderGlowColor1}</span>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-3">
                              <div className="flex items-center gap-2.5 p-2 rounded-xl border bg-black/20" style={{ borderColor: 'var(--border-subtle)' }}>
                                <ColorPicker
                                  value={borderGlowColor1}
                                  onChange={(nextHex) => {
                                    updateThemeConfig(themeColors, themeAngle, customBorderMode, borderColors, borderAnimation, borderGlowEnabled, nextHex, true, [nextHex, borderGlowColor2], borderGlowAngle, false, borderGlowOpacity);
                                  }}
                                  size={28}
                                  round
                                  ariaLabel="Màu Glow 1"
                                />
                                <div className="min-w-0">
                                  <span className="text-[10px] ui-dim block font-bold">Màu 1</span>
                                  <span className="font-mono text-[11px] uppercase truncate block">{borderGlowColor1}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2.5 p-2 rounded-xl border bg-black/20" style={{ borderColor: 'var(--border-subtle)' }}>
                                <ColorPicker
                                  value={borderGlowColor2}
                                  onChange={(nextHex) => {
                                    updateThemeConfig(themeColors, themeAngle, customBorderMode, borderColors, borderAnimation, borderGlowEnabled, borderGlowColor1, true, [borderGlowColor1, nextHex], borderGlowAngle, false, borderGlowOpacity);
                                  }}
                                  size={28}
                                  round
                                  ariaLabel="Màu Glow 2"
                                />
                                <div className="min-w-0">
                                  <span className="text-[10px] ui-dim block font-bold">Màu 2</span>
                                  <span className="font-mono text-[11px] uppercase truncate block">{borderGlowColor2}</span>
                                </div>
                              </div>
                            </div>

                            <CircularAnglePicker
                              value={borderGlowAngle}
                              onChange={(deg) => {
                                updateThemeConfig(themeColors, themeAngle, customBorderMode, borderColors, borderAnimation, borderGlowEnabled, borderGlowColor1, true, [borderGlowColor1, borderGlowColor2], deg, false, borderGlowOpacity);
                              }}
                              label="Góc xoay Glow"
                              accentColor="#ec4899"
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Glow Opacity Slider */}
                    <div className="pt-2.5 border-t space-y-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold ui-dim">{t('settings.custom_border_glow_opacity')}</span>
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-pink-500/10 text-pink-400 border border-pink-500/20">
                          {borderGlowOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="100"
                        step="5"
                        value={borderGlowOpacity}
                        onChange={(e) => {
                          const nextOp = Number(e.target.value);
                          updateThemeConfig(
                            themeColors,
                            themeAngle,
                            customBorderMode,
                            borderColors,
                            borderAnimation,
                            borderGlowEnabled,
                            borderGlowColor1,
                            borderGlowMode,
                            [borderGlowColor1, borderGlowColor2],
                            borderGlowAngle,
                            syncGlowWithBorder,
                            nextOp
                          );
                        }}
                        className="w-full h-1.5 rounded-lg appearance-none cursor-pointer accent-pink-500 bg-slate-200 dark:bg-zinc-700"
                      />
                    </div>

                    {/* Live Preview Box with rotating border conic-gradient & glow shadow */}
                    <div
                      className="w-full h-11 rounded-xl flex items-center justify-between px-3.5 text-xs font-bold transition-colors relative overflow-hidden"
                      style={{
                        border: '2px solid transparent',
                        backgroundImage: `linear-gradient(var(--bg-card), var(--bg-card)), conic-gradient(from var(--border-angle, 0deg), var(--border-gradient-stops, var(--accent), var(--accent)))`,
                        backgroundOrigin: 'border-box',
                        backgroundClip: 'padding-box, border-box',
                        boxShadow: 'var(--border-glow-shadow, none)',
                      }}
                    >
                      <span className="ui-dim text-[11px] font-sans flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-pink-500" />
                        Xem trước Glow viền
                      </span>
                      <span className="text-[10px] ui-dim font-sans font-normal">
                        {syncGlowWithBorder
                          ? 'Theo viền'
                          : borderGlowMode
                          ? `${borderGlowAngle}° Gradient`
                          : 'Đơn sắc'} • {borderGlowOpacity}%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Web Background Card (Ảnh Nền Web) */}
          <div className="ui-card p-6 space-y-6 border-pink-500/20 relative">
            <div className="border-b pb-3 flex items-center justify-between gap-3 flex-wrap" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold flex items-center gap-2 text-pink-500">
                    <ImageIcon className="w-4 h-4" /> {t('settings.bg_label')}
                  </h2>
                  {!canAccessSupporter && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-pink-500/15 text-pink-400 border border-pink-500/30 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      {language === 'en' ? 'Supporter Required' : 'Yêu cầu Supporter'}
                    </span>
                  )}
                </div>
                <p className="text-xs ui-dim mt-0.5">
                  {t('settings.bg_desc')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!canAccessSupporter && (
                  <Link
                    href="/support"
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-pink-500 hover:bg-pink-600 text-white flex items-center gap-1.5 transition-all shadow-xs"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>{language === 'en' ? 'Upgrade Supporter' : 'Nâng cấp Supporter'}</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Background Controls Body */}
            <div className={`space-y-4 ${!canAccessSupporter ? 'opacity-60 pointer-events-none select-none' : ''}`}>
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <span className="text-xs ui-dim">
                  {language === 'en'
                    ? 'Image uploaded will be used as full-page backdrop for the website and your profile.'
                    : 'Ảnh tải lên sẽ được dùng làm nền toàn trang cho website và trang cá nhân của bạn.'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (!canAccessSupporter) {
                        showToast(
                          language === 'en'
                            ? 'Supporter role required to set web background.'
                            : 'Cần có đặc quyền Supporter để đặt ảnh nền web.',
                          'error'
                        );
                        return;
                      }
                      setImageModal({ open: true, type: 'background' });
                    }}
                    className="px-3.5 py-1.5 bg-pink-500/10 text-pink-500 rounded-xl text-xs font-bold hover:bg-pink-500/20 flex gap-1.5 items-center cursor-pointer transition-colors border border-pink-500/20"
                  >
                    <ImageIcon className="w-3.5 h-3.5" /> {t('settings.change_bg')}
                  </button>
                  {data?.profileConfig?.backgroundUrl && (
                    <button
                      type="button"
                      onClick={async () => {
                        const newConfig = { ...(data.profileConfig || {}), backgroundUrl: null };
                        setData({ ...data, profileConfig: newConfig });
                        await fetch('/api/profile/' + currentUser.username, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ profileConfig: newConfig }),
                        });
                        const updatedUser = { ...currentUser, profileConfig: newConfig };
                        setCurrentUser(updatedUser);
                        localStorage.setItem('gdvnc_user', JSON.stringify(updatedUser));
                        window.dispatchEvent(new Event('gdvnc_user_update'));
                        showToast(t('settings.bg_removed'), 'success');
                      }}
                      className="px-3 py-1.5 bg-red-500/10 text-red-500 rounded-xl text-xs font-bold hover:bg-red-500/20 flex gap-1 items-center cursor-pointer border border-red-500/20"
                    >
                      <X className="w-3.5 h-3.5" /> {t('settings.remove_bg')}
                    </button>
                  )}
                </div>
              </div>

              {data?.profileConfig?.backgroundUrl && (
                <div
                  className="flex items-center gap-3 p-3 rounded-2xl border bg-slate-500/5"
                  style={{ borderColor: 'var(--border-ui)' }}
                >
                  <div
                    className="w-24 h-14 rounded-xl overflow-hidden border shrink-0 shadow-inner"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <img
                      src={data.profileConfig.backgroundUrl}
                      alt="Web background preview"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0">
                    <span className="text-xs font-bold ui-title block">{t('settings.current_bg')}</span>
                    <span className="text-[11px] ui-dim truncate font-mono block mt-0.5 max-w-md">{data.profileConfig.backgroundUrl}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
            </div>
          )}
          {profileSubTab === 'font' && (
        <div className="space-y-6 animate-in fade-in-50 duration-200">
          <div className="ui-card p-6 space-y-6 border-purple-500/20 relative">
            <div className="flex items-center justify-between border-b pb-3 gap-3 flex-wrap" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold flex items-center gap-2 text-purple-400">
                    <Type className="w-4 h-4" /> {t('settings.font_title')}
                  </h2>
                  {!canAccessSupporter && (
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider bg-purple-500/15 text-purple-400 border border-purple-500/30 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      {language === 'en' ? 'Supporter Required' : 'Yêu cầu Supporter'}
                    </span>
                  )}
                </div>
                <p className="text-xs ui-dim mt-0.5">
                  {t('settings.font_desc')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!canAccessSupporter && (
                  <Link
                    href="/support"
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white flex items-center gap-1.5 transition-all shadow-xs"
                  >
                    <Heart className="w-3.5 h-3.5" />
                    <span>{language === 'en' ? 'Upgrade Supporter' : 'Nâng cấp Supporter'}</span>
                  </Link>
                )}
                {canAccessSupporter && (
                  <button
                    type="button"
                    onClick={() => handleSaveNameStyle(true)}
                    disabled={savingNameStyle}
                    className="px-3 py-1.5 text-xs font-bold text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-xl border border-red-500/20 transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    title={t('settings.font_reset')}
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> {t('settings.font_reset')}
                  </button>
                )}
              </div>
            </div>

              {/* Live Preview Box */}
              <div
                className="p-5 rounded-2xl border flex flex-col items-center justify-center gap-3 bg-slate-900/60 shadow-inner"
                style={{ borderColor: 'var(--border-ui)' }}
              >
                <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400 font-bold">{t('settings.font_preview')}</span>
                <div className="text-lg font-bold py-2 px-5 rounded-xl bg-black/40 border border-white/10 shadow-sm">
                  <UserDisplayName
                    user={{
                      username: currentUser.username,
                      displayName: currentUser.displayName || currentUser.gdUsername || currentUser.username,
                      nameColor: nameUseGradient ? null : (nameColor || null),
                      nameGradient: nameUseGradient
                        ? `linear-gradient(${nameGradAngle}deg, ${nameGradColor1}, ${nameGradColor2})`
                        : null,
                      nameGlow: !nameUseGlow
                        ? null
                        : `${nameGlowMode
                            ? `linear-gradient(${nameGlowAngle}deg, ${nameGlowColor1}, ${nameGlowColor2})`
                            : (nameGlowColor1 || '#38bdf8')}/*op:${nameGlowOpacity}*/`,
                      nameFont: nameFont,
                      clan: data?.clanMember?.clan || data?.clan || null,
                      clanMember: data?.clanMember || null,
                    }}
                    className="text-lg"
                  />
                </div>
              </div>

              {/* Font Selector */}
              <div className="space-y-3">
                <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                  <Type className="w-4 h-4 text-purple-400" /> {t('settings.font_select')}
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {Object.entries(SETTINGS_FONT_PRESETS).map(([key, f]) => {
                    const active = nameFont === key;
                    const scale = f.scale || 1;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setNameFont(key)}
                        className={`p-3 rounded-2xl border text-left text-xs transition-all cursor-pointer flex flex-col justify-between min-h-[78px] overflow-hidden ${
                          active
                            ? 'border-purple-500 bg-purple-500/15 font-bold shadow-xs'
                            : 'ui-subtle hover:border-purple-500/40'
                        }`}
                        style={{ borderColor: active ? undefined : 'var(--border-ui)' }}
                      >
                        <span className="text-[10px] ui-dim font-sans font-bold block">{f.label}</span>
                        <div className="h-9 flex items-center pr-3 overflow-visible">
                          <span
                            className="truncate block"
                            style={{
                              fontFamily: f.family,
                              fontWeight: (f as any).weight || '700',
                              fontSize: `${scale}rem`,
                              lineHeight: 1.2,
                              paddingRight: key === 'neon' || key === 'angels' ? '0.35em' : (key === 'ornate' || key === 'horror' ? '0.15em' : '0.05em'),
                            }}
                          >
                            {currentUser.username}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Color Mode: Solid or Gradient */}
              <div className="pt-3 border-t space-y-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold ui-title">{t('settings.font_color_mode')}</label>
                    <button
                      type="button"
                      onClick={handleRandomNameColor}
                      className="px-2.5 py-1 text-xs font-bold rounded-lg border border-purple-500/30 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                      title={t('settings.font_random')}
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>{t('settings.font_random')}</span>
                    </button>
                  </div>
                  <div className="flex rounded-xl border p-0.5 bg-slate-500/5 text-xs font-bold" style={{ borderColor: 'var(--border-ui)' }}>
                    <button
                      type="button"
                      onClick={() => setNameUseGradient(false)}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                        !nameUseGradient ? 'bg-purple-500 text-white shadow-xs' : 'ui-dim hover:text-purple-400'
                      }`}
                    >
                      {t('settings.font_solid')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNameUseGradient(true)}
                      className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                        nameUseGradient ? 'bg-purple-500 text-white shadow-xs' : 'ui-dim hover:text-purple-400'
                      }`}
                    >
                      {t('settings.font_gradient')}
                    </button>
                  </div>
                </div>

                {!nameUseGradient ? (
                  <div className="flex items-center gap-3 p-3 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-ui)' }}>
                    <ColorPicker
                      value={nameColor}
                      onChange={setNameColor}
                      size={34}
                      round
                      ariaLabel={t('settings.font_text_color')}
                    />
                    <div className="flex-1">
                      <span className="text-xs font-bold ui-title block">{t('settings.font_text_color')}</span>
                      <span className="font-mono text-xs uppercase ui-dim">{nameColor}</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border bg-slate-500/5 space-y-3" style={{ borderColor: 'var(--border-ui)' }}>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex items-center gap-2.5 p-2 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-subtle)' }}>
                        <ColorPicker
                          value={nameGradColor1}
                          onChange={setNameGradColor1}
                          size={30}
                          round
                          ariaLabel={t('settings.font_color_1')}
                        />
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold block ui-dim">{t('settings.font_color_1')}</span>
                          <span className="font-mono text-[11px] uppercase truncate block">{nameGradColor1}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 p-2 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-subtle)' }}>
                        <ColorPicker
                          value={nameGradColor2}
                          onChange={setNameGradColor2}
                          size={30}
                          round
                          ariaLabel={t('settings.font_color_2')}
                        />
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold block ui-dim">{t('settings.font_color_2')}</span>
                          <span className="font-mono text-[11px] uppercase truncate block">{nameGradColor2}</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-1">
                      <CircularAnglePicker
                        value={nameGradAngle}
                        onChange={setNameGradAngle}
                        label={t('settings.font_angle')}
                        accentColor="#a855f7"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Glow Customization */}
              <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-purple-400" /> {t('settings.font_glow')}
                    </label>
                    {nameUseGlow && (
                      <button
                        type="button"
                        onClick={handleRandomGlowColor}
                        className="px-2.5 py-1 text-xs font-bold rounded-lg border border-purple-500/30 bg-purple-500/10 text-purple-400 hover:bg-purple-500/20 transition-all flex items-center gap-1.5 cursor-pointer"
                        title="Random Glow"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Random</span>
                      </button>
                    )}
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer text-xs font-bold ui-dim hover:text-purple-400 transition-colors">
                    <input
                      type="checkbox"
                      checked={nameUseGlow}
                      onChange={(e) => setNameUseGlow(e.target.value === 'true' || e.target.checked)}
                      className="rounded accent-purple-500 cursor-pointer"
                    />
                    <span>{t('settings.font_glow_enable')}</span>
                  </label>
                </div>

                {nameUseGlow && (
                  <div className="p-4 rounded-xl border bg-slate-500/5 space-y-3 animate-in fade-in duration-200" style={{ borderColor: 'var(--border-subtle)' }}>
                    {/* Glow Mode Switcher */}
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold ui-title">
                        {language === 'vi' ? 'Chế độ Glow' : 'Glow Mode'}
                      </span>
                      <div className="flex rounded-xl border p-0.5 bg-slate-500/5 text-xs font-bold" style={{ borderColor: 'var(--border-ui)' }}>
                        <button
                          type="button"
                          onClick={() => setNameGlowMode(false)}
                          className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                            !nameGlowMode ? 'bg-purple-500 text-white shadow-xs' : 'ui-dim hover:text-purple-400'
                          }`}
                        >
                          {t('settings.font_solid')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setNameGlowMode(true)}
                          className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                            nameGlowMode ? 'bg-purple-500 text-white shadow-xs' : 'ui-dim hover:text-purple-400'
                          }`}
                        >
                          {t('settings.font_gradient')}
                        </button>
                      </div>
                    </div>

                    {!nameGlowMode ? (
                      <div className="flex items-center gap-3 p-3 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-ui)' }}>
                        <ColorPicker
                          value={nameGlowColor1}
                          onChange={setNameGlowColor1}
                          size={32}
                          round
                          ariaLabel={t('settings.font_glow_color')}
                        />
                        <div className="flex-1">
                          <span className="text-xs font-bold ui-title block">{t('settings.font_glow_color')}</span>
                          <span className="font-mono text-xs uppercase ui-dim">{nameGlowColor1}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-3">
                          <div className="flex items-center gap-2.5 p-2 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-subtle)' }}>
                            <ColorPicker
                              value={nameGlowColor1}
                              onChange={setNameGlowColor1}
                              size={28}
                              round
                              ariaLabel="Màu Glow 1"
                            />
                            <div className="min-w-0">
                              <span className="text-[11px] font-bold block ui-dim">Màu 1</span>
                              <span className="font-mono text-[11px] uppercase truncate block">{nameGlowColor1}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5 p-2 rounded-xl border bg-slate-500/5" style={{ borderColor: 'var(--border-subtle)' }}>
                            <ColorPicker
                              value={nameGlowColor2}
                              onChange={setNameGlowColor2}
                              size={28}
                              round
                              ariaLabel="Màu Glow 2"
                            />
                            <div className="min-w-0">
                              <span className="text-[11px] font-bold block ui-dim">Màu 2</span>
                              <span className="font-mono text-[11px] uppercase truncate block">{nameGlowColor2}</span>
                            </div>
                          </div>
                        </div>

                        <div className="pt-1">
                          <CircularAnglePicker
                            value={nameGlowAngle}
                            onChange={setNameGlowAngle}
                            label={language === 'vi' ? 'Góc xoay Glow' : 'Glow Angle'}
                            accentColor="#a855f7"
                          />
                        </div>
                      </div>
                    )}

                    {/* Glow Intensity / Opacity */}
                    <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="ui-dim font-bold">
                          {language === 'vi' ? 'Độ sáng / mờ của Glow:' : 'Glow Intensity / Opacity:'}
                        </span>
                        <span className="font-mono font-black text-purple-400">{nameGlowOpacity}%</span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="100"
                        step="5"
                        value={nameGlowOpacity}
                        onChange={(e) => setNameGlowOpacity(parseInt(e.target.value, 10))}
                        className="w-full accent-purple-500 cursor-pointer"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Save Button */}
              <div className="pt-3 border-t flex items-center justify-between gap-3 flex-wrap" style={{ borderColor: 'var(--border-subtle)' }}>
                {!canAccessSupporter ? (
                  <div className="flex items-center gap-2 text-xs text-purple-400 font-medium">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>
                      {language === 'en'
                        ? 'Preview mode. Supporter role is required to save name style.'
                        : 'Chế độ xem trước. Cần có đặc quyền Supporter để lưu phong cách tên.'}
                    </span>
                  </div>
                ) : <div />}
                <div className="flex items-center gap-2">
                  {!canAccessSupporter && (
                    <Link
                      href="/support"
                      className="px-4 py-2.5 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-500 text-white flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
                    >
                      <Heart className="w-4 h-4" />
                      <span>{language === 'en' ? 'Upgrade Supporter' : 'Nâng cấp Supporter'}</span>
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!canAccessSupporter) {
                        showToast(
                          language === 'en'
                            ? 'Supporter role required to save name style.'
                            : 'Tùy biến phong cách tên yêu cầu đặc quyền Supporter.',
                          'error'
                        );
                        return;
                      }
                      handleSaveNameStyle(false);
                    }}
                    disabled={savingNameStyle}
                    className={`px-6 py-2.5 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1.5 transition-all shadow-md cursor-pointer disabled:opacity-50 ${
                      !canAccessSupporter
                        ? 'bg-purple-600/60 hover:bg-purple-600/70 border border-purple-500/30'
                        : 'bg-purple-600 hover:bg-purple-500'
                    }`}
                  >
                    {!canAccessSupporter ? <Lock className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                    <span>
                      {!canAccessSupporter
                        ? (language === 'en' ? 'Supporter Required to Save' : 'Cần Supporter Để Lưu')
                        : (savingNameStyle ? t('settings.font_saving') : t('settings.font_save'))}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
        </div>
      )}

      {/* Tab 3: Appearance (Giao Diện Trình Duyệt Client) */}
      {activeTab === 'appearance' && (
        <AppearanceTab currentUser={data || currentUser} />
      )}

      <ImageEditorModal
        isOpen={imageModal.open}
        type={imageModal.type}
        currentImage={
          imageModal.type === 'avatar'
            ? data.avatarUrl
            : imageModal.type === 'background'
            ? data.profileConfig?.backgroundUrl
            : data.coverUrl
        }
        onClose={() => setImageModal({ open: false, type: 'avatar' })}
        onSave={async (url: string) => {
          if (imageModal.type === 'background' && !canAccessSupporter) {
            showToast(
              language === 'en'
                ? 'Supporter role required to set web background.'
                : 'Cần có đặc quyền Supporter để đặt ảnh nền web.',
              'error'
            );
            return;
          }
          const nextData = { ...data };
          if (imageModal.type === 'avatar') nextData.avatarUrl = url;
          else if (imageModal.type === 'background') {
            nextData.profileConfig = { ...nextData.profileConfig, backgroundUrl: url };
          } else nextData.coverUrl = url;

          setData(nextData);
          setImageModal({ open: false, type: 'avatar' });
          try {
            await fetch(`/api/profile/${currentUser.username}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                imageModal.type === 'avatar'
                  ? { avatarUrl: url }
                  : imageModal.type === 'background'
                  ? { profileConfig: nextData.profileConfig }
                  : { coverUrl: url }
              ),
            });
            showToast(t('settings.update_images_success'), 'success');
            if (imageModal.type === 'background') {
              const updatedUser = { ...currentUser, profileConfig: nextData.profileConfig };
              setCurrentUser(updatedUser);
              localStorage.setItem('gdvnc_user', JSON.stringify(updatedUser));
              window.dispatchEvent(new Event('gdvnc_user_update'));
            }
          } catch (e) {}
        }}
      />

      {show2faModal && (
        <div
          className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShow2faModal(false)}
        >
          <div
            className="bg-card w-full max-w-sm rounded-3xl p-5 md:p-6 shadow-2xl relative border"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold flex items-center gap-2 text-emerald-500">
                <ShieldCheck className="w-5 h-5" /> {t('settings.2fa_title')}
              </h3>
              <button
                type="button"
                onClick={() => setShow2faModal(false)}
                className="p-1 rounded-xl border ui-dim cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              {qrCode ? (
                <div className="bg-white p-3 rounded-2xl mx-auto w-fit border-2 border-emerald-500/20 shadow-xl shadow-emerald-500/10">
                  <img src={qrCode} alt="2FA QR Code" className="w-40 h-40" />
                </div>
              ) : (
                <div className="w-40 h-40 mx-auto bg-gray-100 dark:bg-zinc-800 rounded-2xl animate-pulse"></div>
              )}
              <div className="text-center">
                <p className="text-[10px] uppercase font-bold ui-dim mb-1">{t('settings.2fa_secret')}</p>
                <code className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-mono font-bold tracking-widest text-emerald-600 select-all border">
                  {totpSecret || '...'}
                </code>
              </div>
              <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <input
                  type="text"
                  maxLength={6}
                  value={totpInput}
                  onChange={(e) => setTotpInput(e.target.value)}
                  placeholder={t('settings.2fa_input_placeholder')}
                  className="w-full px-3 py-2.5 rounded-xl text-xs font-mono tracking-widest text-center border focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
                />
              </div>
              {totpError && (
                <p className="text-[11px] text-rose-500 font-bold text-center bg-rose-500/10 py-1.5 rounded-lg">
                  {totpError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setShow2faModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold ui-subtle border border-transparent cursor-pointer hover:border-zinc-500/30"
              >
                {t('settings.2fa_close')}
              </button>
              <button
                type="button"
                onClick={handleVerify2FA}
                disabled={settingUp2fa || totpInput.length < 6}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-500 hover:bg-emerald-600 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {t('settings.2fa_verify_btn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDisable2faModal && (
        <div
          className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowDisable2faModal(false)}
        >
          <div
            className="bg-card w-full max-w-sm rounded-3xl p-5 md:p-6 shadow-2xl relative border"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold flex items-center gap-2 text-rose-500">
                <ShieldAlert className="w-5 h-5" /> {t('settings.disable_2fa')}
              </h3>
              <button
                type="button"
                onClick={() => setShowDisable2faModal(false)}
                className="p-1 rounded-xl border ui-dim cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <p className="text-xs ui-dim leading-relaxed">
                {t('settings.disable_2fa_confirm')}
              </p>
              <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                <input
                  type="text"
                  maxLength={6}
                  value={disableTotpInput}
                  onChange={(e) => setDisableTotpInput(e.target.value.replace(/\D/g, ''))}
                  placeholder={t('settings.2fa_input_placeholder')}
                  className="w-full px-3 py-2.5 rounded-xl text-xs font-mono tracking-widest text-center border focus:outline-none focus:ring-1 focus:ring-rose-500"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
                  autoFocus
                />
              </div>
              {disableTotpError && (
                <p className="text-[11px] text-rose-500 font-bold text-center bg-rose-500/10 py-1.5 rounded-lg">
                  {disableTotpError}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setShowDisable2faModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold ui-subtle border border-transparent cursor-pointer hover:border-zinc-500/30"
              >
                {t('settings.2fa_close')}
              </button>
              <button
                type="button"
                onClick={handleConfirmDisable2FA}
                disabled={disabling2fa || disableTotpInput.length < 6}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-rose-500 hover:bg-rose-600 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {disabling2fa ? 'Đang tắt...' : t('settings.disable_2fa')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showPasswordModal && (
        <div
          className="fixed inset-0 z-[999999] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowPasswordModal(false)}
        >
          <div
            className="bg-card w-full max-w-sm rounded-3xl p-5 md:p-6 shadow-2xl relative border"
            style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-card)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold flex items-center gap-2 text-sky-500">
                <Lock className="w-5 h-5" /> {t('settings.pwd_title')}
              </h3>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1 rounded-xl border ui-dim cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <p className="text-[11px] ui-dim mb-2">
                {t('settings.pwd_desc')}{' '}
                <span className="font-bold">{currentUser?.email}</span>.
              </p>
              <div className="mb-2">
                <SmartCaptcha onVerify={(token) => setCaptchaToken(token)} />
              </div>
              <div className="flex gap-2 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={pwCooldown > 0}
                  className="w-full py-2 bg-sky-500 hover:bg-sky-600 text-white rounded-xl text-xs font-bold cursor-pointer transition-colors disabled:opacity-50"
                >
                  {pwCooldown > 0
                    ? t('settings.pwd_otp_wait').replace('{s}', String(pwCooldown))
                    : t('settings.pwd_send_otp')}
                </button>
              </div>
              <div className="pt-1">
                <label className="text-[10px] font-bold uppercase ui-dim">{t('settings.pwd_otp_label')}</label>
                <input
                  type="text"
                  maxLength={6}
                  value={pwOtp}
                  onChange={(e) => setPwOtp(e.target.value)}
                  placeholder="Nhập 6 số..."
                  className="w-full px-3 py-2 rounded-lg text-sm border font-mono tracking-widest focus:ring-1 focus:ring-sky-500 mt-1"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
                />
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase ui-dim">{t('settings.pwd_new_label')}</label>
                <input
                  type="password"
                  value={pwNew}
                  onChange={(e) => setPwNew(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 rounded-lg text-sm border focus:ring-1 focus:ring-sky-500 mt-1"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold ui-subtle border cursor-pointer hover:border-zinc-500/30"
              >
                {t('settings.2fa_close')}
              </button>
              <button
                type="button"
                onClick={handleChangePassword}
                disabled={pwOtp.length < 6 || pwNew.length < 6}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-sky-500 hover:bg-sky-600 cursor-pointer disabled:opacity-50 transition-colors"
              >
                {t('settings.pwd_btn')}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Delete Account Modal with Reason & Password */}
      {showDeleteAccountModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
          <div
            className="w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden p-6 space-y-4"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'rgba(239, 68, 68, 0.3)' }}
          >
            <div className="flex items-center justify-between border-b border-red-500/20 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-red-500">Xác Nhận Xoá Tài Khoản</h3>
                  <p className="text-[11px] ui-dim">Hành động này là vĩnh viễn và không thể khôi phục.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDeleteAccountModal(false)}
                className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 ui-dim cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold ui-title block">
                  Lý do xoá tài khoản <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={deleteReason}
                  onChange={(e) => {
                    setDeleteReason(e.target.value);
                    if (deleteError) setDeleteError('');
                  }}
                  placeholder="Vui lòng nhập lý do bạn muốn xoá tài khoản..."
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-medium border focus:ring-1 focus:ring-red-500 outline-none resize-y"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold ui-title block">
                  Mật khẩu xác nhận <span className="text-red-500">*</span>
                </label>
                <input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => {
                    setDeletePassword(e.target.value);
                    if (deleteError) setDeleteError('');
                  }}
                  placeholder="Nhập mật khẩu đăng nhập hiện tại..."
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs font-medium border focus:ring-1 focus:ring-red-500 outline-none"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                />
              </div>

              {deleteError && (
                <div className="text-red-500 text-xs font-semibold flex items-center gap-1.5 pt-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{deleteError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => setShowDeleteAccountModal(false)}
                disabled={deletingAccount}
                className="px-4 py-2 rounded-xl text-xs font-bold ui-dim hover:text-white cursor-pointer transition-colors"
              >
                Huỷ bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteAccount}
                disabled={deletingAccount || !deleteReason.trim() || !deletePassword.trim()}
                className="px-4 py-2 bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer transition-all shadow-md flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingAccount ? 'Đang xoá...' : 'Xác nhận xoá'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <GdVerifyModal
        isOpen={showGdVerifyModal}
        onClose={() => setShowGdVerifyModal(false)}
        initialGdUsername={gdUsername}
        onSuccess={({ gdUsername: verifiedName }) => {
          setGdUsername(verifiedName);
          setData((prev: any) => ({ ...prev, gdUsername: verifiedName, gdVerified: true }));
          loadData();
        }}
      />
    </div>
  );
}
