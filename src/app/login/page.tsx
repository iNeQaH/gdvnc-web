'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AnimatedTabs } from '@/components/AnimatedTabs';
import { KeyRound, User, Mail, ArrowRight, AlertCircle, CheckCircle2, ShieldCheck, RefreshCw, Send, Lock, Eye, EyeOff } from 'lucide-react';
import { useLanguage } from '@/components/LanguageContext';
import SmartCaptcha from '@/components/SmartCaptcha';
import { isStaffRole } from '@/lib/roles';
import { isTrustedEmailProvider, normalizeEmail } from '@/lib/emailProviders';

export default function AuthPage({ initialTab = 'login' }: { initialTab?: 'login' | 'register' | 'reset' }) {
  const router = useRouter();
  const { t, language } = useLanguage();
  const [tab, setTab] = useState<'login' | 'register' | 'reset'>(initialTab);

  // Login state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [requires2fa, setRequires2fa] = useState(false);
  const [totpToken, setTotpToken] = useState('');

  // Register state
  const [regUsername, setRegUsername] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regOtp, setRegOtp] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetCooldown, setResetCooldown] = useState(0);
  const [sendingResetOtp, setSendingResetOtp] = useState(false);
  const [resetOtpSentMsg, setResetOtpSentMsg] = useState<string | null>(null);

  // Anti-bot Security Challenge
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState('');

  // OTP sending state
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpSentMsg, setOtpSentMsg] = useState<string | null>(null);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // OAuth pending registration setup
  const [oauthPending, setOauthPending] = useState<{ provider: 'discord' | 'google'; label: string; suggestedUsername: string } | null>(null);
  const [oauthUsername, setOauthUsername] = useState('');
  const [oauthLoading, setOauthLoading] = useState(false);

  // Progressive lockout & attempt hints
  const [loginCooldown, setLoginCooldown] = useState(0);
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(null);
  const [suggestReset, setSuggestReset] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const oauthSetup = params.get('oauth_setup');
    if (oauthSetup === '1') {
      setTab('register');
      fetch('/api/auth/oauth/pending')
        .then((r) => r.json())
        .then((data) => {
          if (data?.pending) {
            setOauthPending(data.pending);
            setOauthUsername(data.pending.suggestedUsername || '');
          } else {
            setError(language === 'en' ? 'OAuth registration session expired. Please try again.' : 'Phiên đăng ký OAuth đã hết hạn. Vui lòng thử lại.');
          }
        })
        .catch(() => {});
    }

    const oauthErr = params.get('oauth_error');
    const provider = params.get('provider') === 'google' ? 'Google' : 'Discord';
    if (!oauthErr) return;
    if (oauthErr === 'not_linked') {
      setError(
        language === 'en'
          ? `This ${provider} account is not linked to any GDVN account. Please log in with username/password and link it in Settings first.`
          : `Tài khoản ${provider} này chưa được liên kết với tài khoản GDVN nào. Vui lòng đăng nhập bằng tên đăng nhập/mật khẩu và liên kết trong Cài đặt trước.`
      );
    } else if (oauthErr === 'email_in_use') {
      setError(
        language === 'en'
          ? `This ${provider} email is already used by an existing GDVN account. Please sign in and link ${provider} in Settings.`
          : `Email ${provider} này đã được sử dụng cho một tài khoản GDVN khác. Vui lòng đăng nhập và liên kết ${provider} trong Cài đặt.`
      );
    } else if (oauthErr === 'not_configured') {
      setError(`${provider} OAuth chưa được cấu hình trên máy chủ.`);
    } else if (oauthErr === 'hard_banned') {
      setError('Tài khoản của bạn đã bị BAN vĩnh viễn khỏi hệ thống.');
    } else if (oauthErr === 'banned') {
      setError('Tài khoản của bạn đang bị đình chỉ hoạt động.');
    } else if (oauthErr === 'cancelled_or_invalid') {
      setError(`Đăng nhập qua ${provider} đã bị hủy hoặc không hợp lệ.`);
    } else {
      setError(`Đăng nhập qua ${provider} thất bại.`);
    }
  }, [language]);

  // OTP Countdown timer
  useEffect(() => {
    if (otpCooldown > 0) {
      const timer = setTimeout(() => setOtpCooldown(otpCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [otpCooldown]);

  useEffect(() => {
    if (resetCooldown > 0) {
      const timer = setTimeout(() => setResetCooldown(resetCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [resetCooldown]);

  useEffect(() => {
    if (loginCooldown > 0) {
      const timer = setTimeout(() => setLoginCooldown(loginCooldown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [loginCooldown]);

  const handleSendResetOtp = async () => {
    setError('');
    setResetOtpSentMsg(null);

    if (!resetEmail || !resetEmail.includes('@') || !resetEmail.includes('.')) {
      setError(t('auth.email_invalid'));
      return;
    }

    if (!captchaToken) {
      setError(t('auth.captcha_wrong' as any) || 'Vui lòng xác thực chống bot');
      return;
    }

    setSendingResetOtp(true);
    try {
      const res = await fetch('/api/auth/send-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail, locale: language, captchaToken, website: honeypot }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || t('auth.otp_send_fail'));
        return;
      }
      setResetCooldown(60);
      setResetOtpSentMsg(data.message);
    } catch {
      setError(t('auth.otp_send_error'));
    } finally {
      setSendingResetOtp(false);
      setCaptchaToken(null);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!resetOtp) {
      setError(t('auth.otp_required'));
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: resetEmail,
          otp: resetOtp,
          password: resetPassword,
          locale: language,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || t('auth.login_fail'));
        return;
      }
      setSuccessMsg(t('auth.reset_ok'));
      setTimeout(() => {
        setTab('login');
        setSuccessMsg('');
        setResetEmail('');
        setResetOtp('');
        setResetPassword('');
      }, 1500);
    } catch {
      setError(t('common.server_error'));
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setError('');
    setOtpSentMsg(null);

    const cleanRegEmail = normalizeEmail(regEmail);
    if (!cleanRegEmail) {
      setError(t('auth.email_invalid'));
      return;
    }
    if (!isTrustedEmailProvider(cleanRegEmail)) {
      setError(t('auth.email_untrusted'));
      return;
    }

    if (!captchaToken) {
      setError(t('auth.captcha_wrong' as any) || 'Vui lòng xác thực chống bot');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: regEmail, locale: language, captchaToken, website: honeypot }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || t('auth.otp_send_fail'));
        return;
      }

      setOtpCooldown(60);
      setOtpSentMsg(data.message);
    } catch (err) {
      setError(t('auth.otp_send_error'));
    } finally {
      setSendingOtp(false);
      setCaptchaToken(null);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: loginIdentifier,
          password: loginPassword,
          locale: language,
          totpToken: requires2fa ? totpToken : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        if (data.requires2fa) {
          setRequires2fa(true);
          setError(data.error || '2FA Required');
          setLoading(false);
          return;
        }
        setError(data.error || t('auth.login_fail'));
        if (typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          setLoginCooldown(data.retryAfterSec);
        }
        if (typeof data.remainingAttempts === 'number') {
          setRemainingAttempts(data.remainingAttempts);
        }
        if (data.suggestReset) {
          setSuggestReset(true);
        }
        return;
      }

      // Store user
      localStorage.setItem('gdvnc_user', JSON.stringify(data.user));
      if (rememberMe) {
        localStorage.setItem('gdvnc_remember', 'true');
      } else {
        localStorage.removeItem('gdvnc_remember');
      }

      const next = new URLSearchParams(window.location.search).get('next') || '';
      const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '';
      if (safeNext) {
        window.location.href = safeNext;
      } else if (isStaffRole(data.user.role)) {
        window.location.href = '/admin';
      } else {
        window.location.href = `/profile/${data.user.username}`;
      }
    } catch (err: any) {
      setError(t('common.server_error'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!regOtp) {
      setError(t('auth.otp_required'));
      return;
    }

    if (!regPassword || regPassword.length < 6) {
      setError(language === 'en' ? 'Password must be at least 6 characters.' : 'Mật khẩu phải có ít nhất 6 ký tự.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setError(t('auth.password_mismatch'));
      return;
    }

    setLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regUsername,
          email: regEmail,
          otp: regOtp,
          password: regPassword,
          locale: language,
          website: honeypot,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || t('auth.register_fail'));
        return;
      }

      localStorage.setItem('gdvnc_user', JSON.stringify(data.user));
      setSuccessMsg(t('auth.register_ok'));
      const next = new URLSearchParams(window.location.search).get('next') || '';
      const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : `/profile/${data.user.username}`;
      setTimeout(() => {
        window.location.href = safeNext;
      }, 1000);
    } catch (err: any) {
      setError(t('common.server_error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 sm:py-12 space-y-5 px-4">
      {/* Tabs */}
      {tab !== 'reset' && (
        <AnimatedTabs
          active={tab}
          onChange={(newTab) => { setTab(newTab as any); setError(''); }}
          options={[
            { id: 'login', label: t('auth.login') },
            { id: 'register', label: t('auth.register') },
          ]}
        />
      )}

      {/* Form Container */}
      <div className="ui-card p-6 sm:p-7 space-y-4">
        {error && (
          <div
            className="p-3 rounded-xl text-xs font-medium flex items-center gap-2"
            style={{
              backgroundColor: 'var(--badge-red-bg)',
              color: 'var(--badge-red-text)',
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            className="p-3 rounded-xl text-xs font-medium flex items-center gap-2"
            style={{
              backgroundColor: 'var(--badge-green-bg)',
              color: 'var(--badge-green-text)',
            }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {tab === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.identifier')}</label>
              <div className="relative">
                <User className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder={t('auth.identifier_ph')}
                  autoComplete="username"
                  inputMode="email"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.password')}</label>
              <div className="relative">
                <Lock className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 cursor-pointer transition-colors"
                  title={showLoginPassword ? t('auth.hide_password') : t('auth.show_password')}
                  aria-label={showLoginPassword ? t('auth.hide_password') : t('auth.show_password')}
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {requires2fa && (
              <div className="space-y-1">
                <label className="text-xs font-bold ui-title">Mã xác thực 2 bước (2FA)</label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={totpToken}
                    onChange={(e) => setTotpToken(e.target.value)}
                    placeholder="Nhập 6 số từ app..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl text-xs border font-mono tracking-widest focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-ui)',
                      color: 'var(--text-title)',
                    }}
                  />
                </div>
              </div>
            )}

            {/* Remember Me Checkbox & Forgot Password */}
            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded text-sky-500 cursor-pointer accent-sky-500"
                />
                <span className="ui-dim font-medium">{t('auth.remember')}</span>
              </label>
              <button
                type="button"
                onClick={() => { setTab('reset'); setError(''); setSuccessMsg(''); }}
                className={`font-semibold hover:underline cursor-pointer transition-all ${
                  suggestReset
                    ? 'px-2 py-1 rounded-lg text-amber-500 dark:text-amber-400 bg-amber-500/15 border border-amber-500/30 font-bold'
                    : ''
                }`}
                style={{ color: suggestReset ? undefined : 'var(--accent)' }}
              >
                {suggestReset && '🔑 '}
                {t('auth.forgot_password')}
              </button>
            </div>

            {/* Countdown or Warning alert */}
            {loginCooldown > 0 && (
              <div className="p-2.5 rounded-xl text-xs bg-amber-500/10 border border-amber-500/30 text-amber-500 dark:text-amber-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-500" />
                <span>
                  {language === 'en'
                    ? `Please wait ${loginCooldown}s before trying again.`
                    : `Vui lòng đợi ${loginCooldown} giây trước khi thử lại.`}
                </span>
              </div>
            )}

            {loginCooldown === 0 && remainingAttempts !== null && remainingAttempts <= 5 && remainingAttempts > 0 && (
              <div className="p-2 rounded-xl text-[11px] bg-sky-500/10 border border-sky-500/20 text-sky-400 text-center">
                {language === 'en'
                  ? `Notice: ${remainingAttempts} attempt(s) remaining before progressive lockout delay.`
                  : `Lưu ý: Còn ${remainingAttempts} lần thử trước khi bị áp dụng thời gian chờ.`}
              </div>
            )}


            <button
              type="submit"
              disabled={loading || loginCooldown > 0}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {loading
                ? t('auth.logging_in')
                : loginCooldown > 0
                ? (language === 'en' ? `Wait (${loginCooldown}s)` : `Đợi (${loginCooldown}s)`)
                : t('auth.login')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <div className="pt-2 space-y-2.5">
              <div className="relative flex items-center justify-center">
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
                <span className="px-2.5 text-[10px] font-bold uppercase tracking-wider ui-dim shrink-0" style={{ backgroundColor: 'var(--bg-card)' }}>
                  {language === 'en' ? 'Or continue with' : 'Hoặc tiếp tục với'}
                </span>
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="/api/auth/oauth/discord?mode=login"
                  className="py-2 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-all hover:opacity-90"
                  style={{ backgroundColor: '#5865F2' }}
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/>
                  </svg>
                  <span>Discord</span>
                </a>
                <a
                  href="/api/auth/oauth/google?mode=login"
                  className="py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all hover:opacity-90"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.66 2.84C5.82 6.86 8.66 5 12 5z"/>
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.16-2 3.71-4.95 3.71-8.7z"/>
                    <path fill="#FBBC05" d="M4.95 14.55c-.22-.66-.35-1.36-.35-2.05s.13-1.39.35-2.05L1.29 7.61C.47 9.24 0 11.07 0 12.5s.47 3.26 1.29 4.89l3.66-2.84z"/>
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.34 0-6.18-1.86-7.05-4.45l-3.66 2.84C3.26 21.31 7.31 24 12 24z"/>
                  </svg>
                  <span>Google</span>
                </a>
              </div>
            </div>
          </form>
        ) : tab === 'reset' ? (
          <form onSubmit={handleResetPassword} className="space-y-3.5">
            <p className="absolute w-0 h-0 overflow-hidden opacity-0" aria-hidden="true">
              <label>
                Company website
                <input type="text" name="company_url" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
              </label>
            </p>
            <p className="text-xs ui-dim leading-relaxed">{t('auth.reset_desc')}</p>

            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.email')} *</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  className="flex-1 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleSendResetOtp}
                  disabled={sendingResetOtp || resetCooldown > 0 || !resetEmail || !captchaToken}
                  className="px-3.5 py-2 min-h-11 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1 shrink-0 disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  <Send className="w-3 h-3" />
                  {sendingResetOtp ? t('auth.sending') : resetCooldown > 0 ? `${resetCooldown}s` : t('auth.reset_send_otp')}
                </button>
              </div>
              {resetOtpSentMsg && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 pt-0.5 font-medium">
                  {resetOtpSentMsg}
                </p>
              )}
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-500" />
                {t('auth.antibot')} *
              </label>
              <SmartCaptcha onVerify={(token) => setCaptchaToken(token)} />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.otp')} *</label>
              <input
                type="text"
                required
                maxLength={6}
                value={resetOtp}
                onChange={(e) => setResetOtp(e.target.value)}
                placeholder={t('auth.otp_ph')}
                className="w-full px-3 py-2 rounded-xl text-xs border font-mono tracking-widest focus:outline-none focus:ring-1 focus:ring-sky-500"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-ui)',
                  color: 'var(--text-title)',
                }}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.new_password')} *</label>
              <div className="relative">
                <Lock className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showResetPassword ? 'text' : 'password'}
                  required
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 cursor-pointer transition-colors"
                  title={showResetPassword ? t('auth.hide_password') : t('auth.show_password')}
                  aria-label={showResetPassword ? t('auth.hide_password') : t('auth.show_password')}
                >
                  {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            
            <button
              type="submit"
              disabled={loading}
              className="w-full mt-3 py-2.5 px-4 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {loading ? t('auth.logging_in') : t('auth.reset_submit')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => { setTab('login'); setError(''); }}
              className="w-full text-xs font-semibold ui-dim hover:opacity-100 cursor-pointer"
            >
              {t('auth.back_to_login')}
            </button>
          </form>
        ) : oauthPending ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              setOauthLoading(true);
              try {
                const res = await fetch('/api/auth/oauth/complete', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ username: oauthUsername, locale: language }),
                });
                const data = await res.json();
                if (!res.ok || !data.success) {
                  setError(data.error || 'Không thể hoàn tất đăng ký.');
                  return;
                }
                localStorage.setItem('gdvnc_user', JSON.stringify(data.user));
                window.location.href = `/profile/${data.user.username}`;
              } catch {
                setError(t('common.server_error'));
              } finally {
                setOauthLoading(false);
              }
            }}
            className="space-y-4"
          >
            <div className="p-3 rounded-xl border text-xs space-y-1" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}>
              <div className="font-bold ui-title flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {language === 'en'
                    ? `Connected ${oauthPending.provider === 'google' ? 'Google' : 'Discord'}: ${oauthPending.label}`
                    : `Đã xác thực ${oauthPending.provider === 'google' ? 'Google' : 'Discord'}: ${oauthPending.label}`}
                </span>
              </div>
              <p className="text-[11px] ui-dim">
                {language === 'en'
                  ? 'Choose your GDVN username to finish creating your account.'
                  : 'Vui lòng đặt tên đăng nhập (Username) trên GDVN để hoàn tất tạo tài khoản.'}
              </p>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.username')} *</label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={24}
                value={oauthUsername}
                onChange={(e) => setOauthUsername(e.target.value)}
                placeholder={t('auth.username_ph')}
                className="w-full px-3 py-2.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-ui)',
                  color: 'var(--text-title)',
                }}
              />
              <p className="text-[11px] ui-dim">
                {language === 'en'
                  ? '3–24 characters, English letters (a-z, A-Z) and numbers (0-9) only.'
                  : '3–24 ký tự, chỉ gồm chữ cái không dấu (a-z, A-Z) và số (0-9).'}
              </p>
            </div>

            <label className="flex items-start gap-2 cursor-pointer select-none">
              <input type="checkbox" required className="mt-0.5 rounded text-sky-500 cursor-pointer accent-sky-500 shrink-0" />
              <span className="text-[11px] ui-dim leading-snug">
                {language === 'en' ? (
                  <>
                    I agree to the <Link href="/guidelines" className="text-sky-500 hover:underline">Guidelines</Link> and consent to the processing of personal data in accordance with Vietnam Decree 13/2023/NĐ-CP.
                  </>
                ) : (
                  <>
                    Tôi đồng ý với <Link href="/guidelines" className="text-sky-500 hover:underline font-semibold">Quy định</Link> và chấp thuận cho phép xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.
                  </>
                )}
              </span>
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await fetch('/api/auth/oauth/pending', { method: 'DELETE' }).catch(() => {});
                  setOauthPending(null);
                  setError('');
                  router.replace('/register');
                }}
                className="px-4 py-2.5 rounded-xl text-xs font-bold border ui-dim hover:opacity-80 cursor-pointer"
                style={{ borderColor: 'var(--border-ui)', backgroundColor: 'var(--bg-subtle)' }}
              >
                {language === 'en' ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="submit"
                disabled={oauthLoading || !oauthUsername.trim()}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {oauthLoading ? t('auth.creating') : (language === 'en' ? 'Complete Registration' : 'Hoàn tất đăng ký')}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-3.5">
            <div className="space-y-2 pb-1">
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="/api/auth/oauth/discord?mode=register"
                  className="py-2 px-3 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-2 transition-all hover:opacity-90"
                  style={{ backgroundColor: '#5865F2' }}
                >
                  <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z"/>
                  </svg>
                  <span>Discord</span>
                </a>
                <a
                  href="/api/auth/oauth/google?mode=register"
                  className="py-2 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-2 transition-all hover:opacity-90"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#EA4335" d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.29 6.61l3.66 2.84C5.82 6.86 8.66 5 12 5z"/>
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.16-2 3.71-4.95 3.71-8.7z"/>
                    <path fill="#FBBC05" d="M4.95 14.55c-.22-.66-.35-1.36-.35-2.05s.13-1.39.35-2.05L1.29 7.61C.47 9.24 0 11.07 0 12.5s.47 3.26 1.29 4.89l3.66-2.84z"/>
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.34 0-6.18-1.86-7.05-4.45l-3.66 2.84C3.26 21.31 7.31 24 12 24z"/>
                  </svg>
                  <span>Google</span>
                </a>
              </div>
              <div className="relative flex items-center justify-center pt-1">
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
                <span className="px-2.5 text-[10px] font-bold uppercase tracking-wider ui-dim shrink-0" style={{ backgroundColor: 'var(--bg-card)' }}>
                  {language === 'en' ? 'Or register with email' : 'Hoặc đăng ký bằng Email'}
                </span>
                <div className="border-t w-full" style={{ borderColor: 'var(--border-subtle)' }} />
              </div>
            </div>
            <p className="absolute w-0 h-0 overflow-hidden opacity-0" aria-hidden="true">
              <label>
                Company website
                <input type="text" name="company_url" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
              </label>
            </p>
            {/* Username */}
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.username')} *</label>
              <input
                type="text"
                required
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                placeholder={t('auth.username_ph')}
                className="w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-ui)',
                  color: 'var(--text-title)',
                }}
              />
            </div>

            {/* Email & Send OTP */}
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.email')} *</label>
              <div className="flex gap-2">
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="yourname@gmail.com"
                  className="flex-1 px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={sendingOtp || otpCooldown > 0 || !regEmail || !captchaToken}
                  className="px-3.5 py-2 min-h-11 rounded-xl text-xs font-bold border transition-colors flex items-center gap-1 shrink-0 disabled:opacity-50 cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  <Send className="w-3 h-3" />
                  {sendingOtp ? t('auth.sending') : otpCooldown > 0 ? `${otpCooldown}s` : t('auth.send_otp')}
                </button>
              </div>
              <p className="text-[11px] ui-dim pt-0.5">{t('auth.email_providers')}</p>
              {otpSentMsg && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400 pt-0.5 font-medium">
                  {otpSentMsg}
                </p>
              )}
            </div>

            {/* Anti-bot Security Challenge */}
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-sky-500" />
                {t('auth.antibot')} *
              </label>
              <SmartCaptcha onVerify={(token) => setCaptchaToken(token)} />
            </div>

            {/* OTP Input */}
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.otp')} *</label>
              <input
                type="text"
                required
                maxLength={6}
                value={regOtp}
                onChange={(e) => setRegOtp(e.target.value)}
                placeholder={t('auth.otp_ph')}
                className="w-full px-3 py-2 rounded-xl text-xs border font-mono tracking-widest focus:outline-none focus:ring-1 focus:ring-sky-500"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-ui)',
                  color: 'var(--text-title)',
                }}
              />
            </div>



            {/* Password */}
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.password_min')} *</label>
              <div className="relative">
                <Lock className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showRegPassword ? 'text' : 'password'}
                  required
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowRegPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 cursor-pointer transition-colors"
                  title={showRegPassword ? t('auth.hide_password') : t('auth.show_password')}
                  aria-label={showRegPassword ? t('auth.hide_password') : t('auth.show_password')}
                >
                  {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">{t('auth.confirm_password')} *</label>
              <div className="relative">
                <Lock className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showRegConfirmPassword ? 'text' : 'password'}
                  required
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-9 pr-10 py-2.5 rounded-xl text-xs border focus:outline-none focus:ring-1 focus:ring-sky-500"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-ui)',
                    color: 'var(--text-title)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowRegConfirmPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 p-1 cursor-pointer transition-colors"
                  title={showRegConfirmPassword ? t('auth.hide_password') : t('auth.show_password')}
                  aria-label={showRegConfirmPassword ? t('auth.hide_password') : t('auth.show_password')}
                >
                  {showRegConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

                        {/* Tuân thủ Nghị định 13/2023/NĐ-CP về Bảo vệ dữ liệu cá nhân */}
            <div className="pt-1.5 pb-0.5">
              <label className="flex items-start gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  required
                  className="mt-0.5 rounded text-sky-500 cursor-pointer accent-sky-500 shrink-0"
                />
                <span className="text-[11px] ui-dim leading-snug">
                  {language === 'en' ? (
                    <>
                      I agree to the <Link href="/guidelines" className="text-sky-500 hover:underline">Guidelines</Link> and consent to the processing of personal data (Email, GD Account) in accordance with Vietnam Decree 13/2023/NĐ-CP.
                    </>
                  ) : (
                    <>
                      Tôi đồng ý với <Link href="/guidelines" className="text-sky-500 hover:underline font-semibold">Quy định</Link> và chấp thuận cho phép xử lý dữ liệu cá nhân (Email, GD Account) theo Nghị định 13/2023/NĐ-CP.
                    </>
                  )}
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-3 py-2.5 px-4 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              {loading ? t('auth.creating') : t('auth.finish')}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

