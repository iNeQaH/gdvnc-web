'use client';

import React, { useEffect, useState, useRef, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { Send, CheckCircle, AlertCircle, Gamepad2, Hammer, Loader2, Pencil, Lock, Sparkles } from 'lucide-react';
import { useLanguage } from '@/components/LanguageContext';
import LevelFormModal from '@/components/LevelFormModal';
import ReviewStatusBadge from '@/components/ReviewStatusBadge';
import GdUnverifiedNotice from '@/components/GdUnverifiedNotice';
import { sanitizeFaqHtml } from '@/lib/faqSanitize';
import { AnimatedTabs } from '@/components/AnimatedTabs';

function SubmitForm() {
  const router = useRouter();
  const { t } = useLanguage();

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);

  // Tabs
  const [tab, setTab] = useState<'PLAYER' | 'CREATOR'>('PLAYER');


  // Player state
  const [gdLevelIdStr, setGdLevelIdStr] = useState('');
  const [fetchedLevel, setFetchedLevel] = useState<any>(null);
  const [fetchingLevel, setFetchingLevel] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [levelName, setLevelName] = useState('');
  const [creatorName, setCreatorName] = useState('');
  const [isPlatformer, setIsPlatformer] = useState(false);
  const [progress, setProgress] = useState('100');
  const [timeSeconds, setTimeSeconds] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [rawProofUrl, setRawProofUrl] = useState('');
  const [hz, setHz] = useState('60');
  const [fps, setFps] = useState('60');
  const [device, setDevice] = useState('PC');
  const [comment, setComment] = useState('');

  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [recentItems, setRecentItems] = useState<any[]>([]);
  const fetchSeq = useRef(0);

  const [playerNoteHtml, setPlayerNoteHtml] = useState('');
  const [creatorNoteHtml, setCreatorNoteHtml] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const isAdmin = currentUser?.role === 'ADMIN';
  const isStaff = currentUser?.role === 'ADMIN' || currentUser?.role === 'MODERATOR';
  const isVerifiedGd = Boolean(currentUser?.gdVerified);
  const canSubmitCreator = isVerifiedGd || isStaff;

  const currentSubmitNoteHtml = tab === 'CREATOR' ? creatorNoteHtml : playerNoteHtml;

  const loadRecent = async (currentTab: typeof tab) => {
    try {
      const res = await fetch(`/api/submit/mine?type=${currentTab}`);
      const data = await res.json();
      if (data.success) setRecentItems(data.items || []);
    } catch {
      setRecentItems([]);
    }
  };

  const loadSubmitNotes = async () => {
    try {
      const [pRes, cRes] = await Promise.all([
        fetch('/api/submit-note?type=PLAYER'),
        fetch('/api/submit-note?type=CREATOR'),
      ]);
      const pData = await pRes.json();
      const cData = await cRes.json();
      if (pData.success && pData.html) setPlayerNoteHtml(pData.html);
      if (cData.success && cData.html) setCreatorNoteHtml(cData.html);
    } catch {}
  };

  useEffect(() => {
    void loadSubmitNotes();
  }, []);

  const saveSubmitNote = async () => {
    setSavingNote(true);
    try {
      const res = await fetch('/api/submit-note', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: tab, html: noteDraft }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (tab === 'CREATOR') {
          setCreatorNoteHtml(data.html);
        } else {
          setPlayerNoteHtml(data.html);
        }
        setIsEditingNote(false);
      }
    } finally {
      setSavingNote(false);
    }
  };

  useEffect(() => {
    const userStr = localStorage.getItem('gdvnc_user');
    if (userStr) {
      try {
        const u = JSON.parse(userStr);
        setCurrentUser(u);
        fetch(`/api/profile/${u.username}`)
          .then((res) => res.json())
          .then((data) => {
            if (data.success && data.user) {
              setCurrentUser(data.user);
            }
          })
          .catch(() => {});
      } catch (e) {}
    }
    setLoadingAuth(false);
  }, []);

  useEffect(() => {
    if (currentUser) void loadRecent(tab);
  }, [tab, currentUser?.id]);

  useEffect(() => {
    const id = gdLevelIdStr.trim();
    if (!id || !/^\d+$/.test(id)) {
      fetchSeq.current += 1;
      setFetchedLevel(null);
      setFetchError('');
      setFetchingLevel(false);
      return;
    }
    const seq = ++fetchSeq.current;
    setFetchingLevel(true);
    setFetchError('');
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/gd/level/${id}?t=${Date.now()}`);
        const data = await res.json();
        if (seq !== fetchSeq.current) return;
        if (data.success) {
          setFetchedLevel(data.level);
          setLevelName(data.level.name || '');
          setCreatorName(data.level.creatorName || '');
          setIsPlatformer(data.level.isPlatformer || false);
        } else {
          setFetchedLevel(null);
          setFetchError(t('submit.level_fetch_fail'));
        }
      } catch {
        if (seq !== fetchSeq.current) return;
        setFetchedLevel(null);
        setFetchError(t('submit.api_error'));
      } finally {
        if (seq === fetchSeq.current) setFetchingLevel(false);
      }
    }, 1000);
    return () => {
      clearTimeout(timer);
    };
  }, [gdLevelIdStr, t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    
    setError('');
    setLoading(true);

    try {
      let payload: any = {
        type: tab,
        userId: currentUser.id,
      };

      if (tab === 'PLAYER') {
        if (!levelName.trim() || !creatorName.trim()) {
          setError('Vui lòng điền đủ Tên Level và Creator. Nếu fetch thất bại, bạn có thể tự điền tay.');
          setLoading(false);
          return;
        }
        payload = {
          ...payload,
          gdLevelId: gdLevelIdStr.trim(),
          levelName: levelName.trim(),
          creatorName: creatorName.trim(),
          isPlatformer: isPlatformer,
          videoUrl: videoUrl.trim(),
          rawProofUrl: rawProofUrl.trim(),
          hz: parseInt(hz, 10) || 60,
          fps: Number.isFinite(parseInt(fps, 10)) ? parseInt(fps, 10) : null,
          device,
          comment: comment.trim(),
        };

        if (isPlatformer) {
          payload.timeMs = Math.round(parseFloat(timeSeconds) * 1000);
        } else {
          payload.progress = parseInt(progress, 10);
        }
      }

      const res = await fetch('/api/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || t('submit.fail'));
        return;
      }

      setSuccess(true);
      void loadRecent(tab);
    } catch (err: any) {
      setError(t('common.server_error'));
    } finally {
      setLoading(false);
    }
  };

  if (loadingAuth) return null;

  if (!currentUser) {
    return (
      <div className="max-w-xl mx-auto ui-card p-12 text-center space-y-4 mt-8">
        <AlertCircle className="w-12 h-12 text-sky-500 mx-auto" />
        <h2 className="text-lg font-bold ui-title">Bạn cần đăng nhập</h2>
        <p className="text-xs ui-dim">Vui lòng đăng nhập để nộp kỷ lục hoặc tác phẩm.</p>
        <button 
          onClick={() => router.push('/login')}
          className="px-4 py-2 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] transition-all shadow-xs inline-flex items-center justify-center mx-auto gap-1.5 cursor-pointer disabled:opacity-50" style={{ backgroundColor: "var(--accent)" }}
        >
          Đăng Nhập
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-[1440px] mx-auto space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-black ui-title tracking-tight">Submit</h1>
        <p className="text-xs ui-dim">{t('submit.page_desc')}</p>
      </div>

      {currentUser.gdUsername && !currentUser.gdVerified && <GdUnverifiedNotice />}

      <AnimatedTabs
        active={tab}
        onChange={setTab}
        options={[
          { id: 'PLAYER', label: t('submit.tab_player'), icon: <Gamepad2 className="w-4 h-4" /> },
          { id: 'CREATOR', label: t('submit.tab_creator'), icon: <Hammer className="w-4 h-4" /> }
        ]}
      />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
      <div className="lg:col-span-3 space-y-6 min-w-0">
        {/* Guidelines / Submit Note Box */}
        <div className="p-3.5 rounded-xl border flex items-start justify-between gap-3 ui-subtle ui-border">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
            <div
              className="text-[11px] ui-dim leading-relaxed w-full whitespace-pre-wrap overflow-hidden [&_ul]:list-disc [&_ul]:list-inside [&_ol]:list-decimal [&_ol]:list-inside [&_a]:text-sky-400 [&_a]:underline"
              dangerouslySetInnerHTML={{
                __html: sanitizeFaqHtml(
                  currentSubmitNoteHtml ||
                    (tab === 'CREATOR'
                      ? `<div class="font-bold ui-title mb-1">${t('submit.creator_guidelines_title')}</div><ul class="list-disc list-inside space-y-0.5"><li>${t('submit.creator_guidelines_1')}</li><li>${t('submit.creator_guidelines_2')}</li><li>${t('submit.creator_guidelines_3')}</li></ul>`
                      : `<div class="font-bold ui-title mb-1">${t('submit.guidelines_title')}</div><ul class="list-disc list-inside space-y-0.5"><li>${t('submit.guidelines_1')}</li><li>${t('submit.guidelines_2')}</li><li>${t('submit.guidelines_3')}</li></ul>`)
                ),
              }}
            />
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setNoteDraft(
                  currentSubmitNoteHtml ||
                    (tab === 'CREATOR'
                      ? `<div class="font-bold ui-title mb-1">${t('submit.creator_guidelines_title')}</div><ul class="list-disc list-inside space-y-0.5"><li>${t('submit.creator_guidelines_1')}</li><li>${t('submit.creator_guidelines_2')}</li><li>${t('submit.creator_guidelines_3')}</li></ul>`
                      : `<div class="font-bold ui-title mb-1">${t('submit.guidelines_title')}</div><ul class="list-disc list-inside space-y-0.5"><li>${t('submit.guidelines_1')}</li><li>${t('submit.guidelines_2')}</li><li>${t('submit.guidelines_3')}</li></ul>`)
                );
                setIsEditingNote(true);
              }}
              className="px-2.5 py-1 rounded-lg border hover:opacity-80 shrink-0 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
            >
              <Pencil className="w-3.5 h-3.5" />
              {t('submit.edit_note_btn', { tab })}
            </button>
          )}
        </div>

        {isEditingNote && isAdmin && (
          <div className="p-4 rounded-xl border space-y-3" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}>
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold ui-title">{t('submit.edit_note_title')}</h3>
              <span className="text-[10px] ui-dim">{t('submit.edit_note_hint')}</span>
            </div>
            <textarea
              value={noteDraft}
              onChange={(e) => setNoteDraft(e.target.value)}
              rows={6}
              className="w-full px-3 py-2 rounded-xl border text-xs font-mono resize-y"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingNote(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold ui-dim border"
                style={{ borderColor: 'var(--border-ui)' }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={saveSubmitNote}
                disabled={savingNote}
                className="px-3 py-1.5 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {savingNote ? t('common.saving') : t('common.save')}
              </button>
            </div>
          </div>
        )}

      {success ? (
        <div className="ui-card p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-emerald-500/10 flex items-center justify-center mx-auto text-emerald-500">
            <CheckCircle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold ui-title">{t('submit.success_title')}</h2>
            <p className="text-xs ui-dim">{t('submit.sent_success_desc')}</p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row gap-2 justify-center">
            <button 
              onClick={() => setSuccess(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-500/10 text-sky-500 hover:bg-sky-500/20 transition-colors"
            >
              {t('submit.submit_more')}
            </button>
            <button 
              onClick={() => router.push('/')}
              className="px-4 py-2 rounded-xl text-xs font-bold border transition-colors hover:opacity-80 ui-border"
              style={{ color: 'var(--text-title)' }}
            >
              {t('submit.home')}
            </button>
          </div>
        </div>
      ) : tab === 'CREATOR' ? (
        !canSubmitCreator ? (
          <div className="ui-card p-8 sm:p-10 text-center space-y-4 border border-amber-500/20 bg-amber-500/5">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center mx-auto text-amber-400 shadow-inner">
              <Lock className="w-7 h-7" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-base font-bold ui-title">Cần xác minh tài khoản Geometry Dash</h2>
              <p className="text-xs ui-dim leading-relaxed">
                Tính năng Submit Level mở cho toàn bộ thành viên đã đăng ký và xác minh tài khoản Geometry Dash. Vui lòng liên kết và xác minh GD username của bạn trong Cài đặt.
              </p>
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => router.push('/settings')}
                className="px-5 py-2.5 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] inline-flex items-center gap-2 cursor-pointer transition-transform hover:scale-105 shadow-md"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Sparkles className="w-4 h-4" />
                Đi tới Xác minh tài khoản
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <LevelFormModal
              isOpen
              embedded
              creatorSubmit
              onClose={() => {}}
              onSaved={() => {
                setSuccess(true);
                void loadRecent('CREATOR');
              }}
              submitUrl="/api/submit"
              extraPayload={{
                type: 'CREATOR',
                userId: currentUser.id,
                username: currentUser.gdUsername || currentUser.username,
              }}
              title={t('submit.tab_creator')}
            />
          </div>
        )
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div className="p-3 rounded-xl text-xs font-medium flex items-center gap-2" style={{ backgroundColor: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' }}>
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-5">

              <div className="space-y-1">
                <label className="text-xs font-bold ui-title flex items-center gap-1.5">
                  {t('submit.level_id')} *
                  {fetchingLevel && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                </label>
                <input
                  type="text"
                  required
                  value={gdLevelIdStr}
                  onChange={(e) => setGdLevelIdStr(e.target.value)}
                  placeholder={t('submit.level_id_placeholder')}
                  className="w-full px-3 py-2 rounded-xl text-xs ui-input focus:ring-1 focus:ring-sky-500"
                />
                {fetchError && <p className="text-[10px] text-red-500 pt-1">{fetchError}</p>}
                {fetchedLevel?.variantOf?.parentLevel && (
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-sky-500/15 text-sky-500 border border-sky-500/25 shrink-0">
                      LDM
                    </span>
                    <p className="text-[11px] font-semibold text-emerald-500">
                      Tự động lấy thông tin & nộp kỷ lục cho level gốc{' '}
                      <span className="font-bold underline">{fetchedLevel.variantOf.parentLevel.name}</span> (ID {fetchedLevel.variantOf.parentLevel.gdLevelId}).
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.level_name')} *</label>
                  <input
                    type="text"
                    required
                    value={levelName}
                    onChange={(e) => setLevelName(e.target.value)}
                    placeholder={t('submit.level_name_ph')}
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.creator')} *</label>
                  <input
                    type="text"
                    required
                    value={creatorName}
                    onChange={(e) => setCreatorName(e.target.value)}
                    placeholder={t('submit.creator_ph')}
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                  />
                </div>
              </div>
              
              <div className="flex items-center gap-2 mt-2">
                <input 
                  type="checkbox" 
                  id="isPlatformer" 
                  checked={isPlatformer} 
                  onChange={(e) => setIsPlatformer(e.target.checked)} 
                  className="rounded border-[var(--border-ui)] text-sky-500 focus:ring-sky-500"
                />
                <label htmlFor="isPlatformer" className="text-xs font-bold ui-title cursor-pointer">Platformer Level</label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {isPlatformer ? (
                  <div className="space-y-1">
                    <label className="text-xs font-bold ui-title">{t('submit.time_seconds')} *</label>
                    <input
                      type="number"
                      step="0.001"
                      required
                      value={timeSeconds}
                      onChange={(e) => setTimeSeconds(e.target.value)}
                      placeholder={t('submit.time_placeholder')}
                      className="w-full px-3 py-2 rounded-xl text-xs ui-input font-mono"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-xs font-bold ui-title">{t('submit.progress')} *</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      required
                      value={progress}
                      onChange={(e) => setProgress(e.target.value)}
                      placeholder="100"
                      className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                    />
                  </div>
                )}
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.hz')} *</label>
                  <input
                    type="number"
                    min="1"
                    max="999"
                    required
                    value={hz}
                    onChange={(e) => setHz(e.target.value)}
                    placeholder="60"
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.fps')} *</label>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    required
                    value={fps}
                    onChange={(e) => setFps(e.target.value)}
                    placeholder="60"
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.device')}</label>
                  <select
                    value={device}
                    onChange={(e) => setDevice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input font-bold"
                  >
                    <option value="PC">PC</option>
                    <option value="Android">{t('submit.device_android')}</option>
                    <option value="iOS">{t('submit.device_ios')}</option>
                    <option value="Khác">{t('submit.device_other')}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.video_url')} *</label>
                  <input
                    type="url"
                    required
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder={t('submit.link_placeholder')}
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.raw_url')}</label>
                  <input
                    type="url"
                    value={rawProofUrl}
                    onChange={(e) => setRawProofUrl(e.target.value)}
                    placeholder={t('submit.link_placeholder')}
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold ui-title">{t('submit.comment')}</label>
                  <textarea
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t('submit.comment_placeholder')}
                    className="w-full px-3 py-2 rounded-xl text-xs ui-input resize-none"
                  ></textarea>
                </div>
              </div>
            </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? t('submit.submitting') : t('submit.btn_send')}
          </button>
        </form>
      )}
      </div>
      <aside className="lg:col-span-2 ui-card p-4 space-y-3 order-last">
        <h3 className="text-xs font-black uppercase ui-title">{t('submit.recent')}</h3>
        {recentItems.length === 0 ? (
          <p className="text-[11px] ui-dim">{t('submit.recent_empty')}</p>
        ) : (
          <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
            {recentItems.map((item) => (
              <div key={item.id} className="p-2.5 rounded-xl border ui-subtle flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-bold ui-title truncate">
                    {item.levelName || `ID ${item.gdLevelId || ''}`}
                  </div>
                  <div className="text-[10px] ui-dim">
                    {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : ''}
                  </div>
                </div>
                <ReviewStatusBadge status={item.status} t={t} />
              </div>
            ))}
          </div>
        )}
      </aside>
      </div>
    </div>
  );
}

export default function SubmitPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center ui-dim text-xs">Loading...</div>}>
      <SubmitForm />
    </Suspense>
  );
}
