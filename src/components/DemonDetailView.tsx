'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle, Video, Clock, Trash2, Pencil, Heart, BadgeCheck, Copy, Plus, X, Layers } from 'lucide-react';
import LevelTagChips from '@/components/LevelTagChips';
import { useLanguage } from '@/components/LanguageContext';
import { useToast } from '@/components/GlobalToast';
import LevelNeighborNav from '@/components/LevelNeighborNav';
import { awardedPpForProgress } from '@/lib/ScoringEngine';
import { DifficultyRatingIcon } from '@/components/DifficultyRatingIcon';
import LevelFormModal from '@/components/LevelFormModal';
import { UserDisplayName } from '@/components/UserDisplayName';
import { useTheme } from '@/components/ThemeProvider';
import { getUserListRowStyle } from '@/lib/userListRowStyle';
import DeviceBadge from '@/components/DeviceBadge';

const PAGE_SIZE = 5;

export default function DemonDetailView({
  level,
  prevLevel,
  nextLevel,
  firstLevel,
  lastLevel,
}: {
  level: any;
  prevLevel?: { id: string; gdLevelId: number; name: string; placement: number | null } | null;
  nextLevel?: { id: string; gdLevelId: number; name: string; placement: number | null } | null;
  firstLevel?: { id: string; gdLevelId: number; name: string; placement: number | null } | null;
  lastLevel?: { id: string; gdLevelId: number; name: string; placement: number | null } | null;
}) {
  const { t } = useLanguage();
  const { showConfirm, showToast } = useToast();
  const router = useRouter();
  const { resolvedMode } = useTheme();
  const isDark = resolvedMode === 'dark';
  const [currentPage, setCurrentPage] = useState(1);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [variants, setVariants] = useState<any[]>(level.variants || []);
  const [addingVariant, setAddingVariant] = useState(false);
  const [variantGdId, setVariantGdId] = useState('');
  const [variantLabel, setVariantLabel] = useState('LDM');
  const [savingVariant, setSavingVariant] = useState(false);
  const isStaff = currentUser?.role === 'ADMIN' || currentUser?.role === 'MODERATOR';

  useEffect(() => {
    setVariants(level.variants || []);
  }, [level.variants]);

  const handleAddVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    const idStr = variantGdId.trim();
    if (!/^\d+$/.test(idStr)) {
      showToast('Vui lòng nhập GD Level ID hợp lệ.', 'error');
      return;
    }
    setSavingVariant(true);
    try {
      const res = await fetch('/api/admin/level-variants', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          levelId: level.id,
          gdLevelId: Number(idStr),
          label: variantLabel.trim() || 'LDM',
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Lỗi liên kết bản phụ.', 'error');
        return;
      }
      setVariants((prev) => [...prev, data.variant]);
      setVariantGdId('');
      setVariantLabel('LDM');
      setAddingVariant(false);
      showToast(
        data.mergedStubRecords > 0
          ? `Đã liên kết & gộp kỷ lục của ${data.mergedStubRecords} người chơi.`
          : 'Đã liên kết bản phụ thành công.',
        'success'
      );
      router.refresh();
    } catch {
      showToast('Lỗi kết nối máy chủ.', 'error');
    } finally {
      setSavingVariant(false);
    }
  };

  const handleDeleteVariant = (variantId: string) => {
    showConfirm('Gỡ liên kết bản phụ này?', async () => {
      try {
        const res = await fetch(`/api/admin/level-variants/${variantId}`, { method: 'DELETE' });
        const data = await res.json();
        if (!res.ok || !data.success) {
          showToast(data.error || 'Lỗi gỡ liên kết.', 'error');
          return;
        }
        setVariants((prev) => prev.filter((v) => v.id !== variantId));
        showToast('Đã gỡ liên kết bản phụ.', 'success');
        router.refresh();
      } catch {
        showToast('Lỗi kết nối máy chủ.', 'error');
      }
    });
  };

  useEffect(() => {
    const userStr = localStorage.getItem('gdvnc_user');
    if (userStr) {
      try { setCurrentUser(JSON.parse(userStr)); } catch {}
    }
  }, []);

  const records = level.records || [];
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const pageRecords = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const deleteRecord = (id: string) => {
    showConfirm(t('levelslist.delete_record_confirm'), async () => {
      const res = await fetch(`/api/admin/records/${id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || t('admin.action_fail'), 'error');
        return;
      }
      showToast(t('common.deleted'), 'success');
      router.refresh();
    });
  };

  return (
    <>
      <div className="w-full max-w-[1440px] mx-auto pb-20 space-y-5">
        <Link href={level.isChallenge ? '/challenges' : '/levels'} className="inline-flex items-center gap-1.5 text-xs font-bold ui-dim hover:opacity-100 transition-opacity">
          <ArrowLeft className="w-4 h-4" />
          {t('levelslist.back')}
        </Link>

        {/* Split Hero: Video (left 7/12) + Level Profile Card (right 5/12) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 flex flex-col">
            <div className="relative rounded-2xl overflow-hidden border aspect-video w-full h-full bg-black flex items-center justify-center" style={{ borderColor: 'var(--border-ui)' }}>
              {level.youtubeId ? (
                <iframe
                  src={`https://www.youtube.com/embed/${level.youtubeId}`}
                  className="w-full h-full border-0 absolute inset-0"
                  allow="encrypted-media"
                  allowFullScreen
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-red-500/10 to-purple-500/10 flex flex-col items-center justify-center text-center p-6">
                  <Video className="w-12 h-12 mb-4 opacity-30 text-white" />
                  <h2 className="text-lg font-bold text-white/60">{t('levelslist.no_showcase')}</h2>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col">
            <div className="ui-card p-5 flex-1 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                {/* Top badges + Staff edit button */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="px-2.5 py-1 rounded-lg text-xs font-black border"
                      style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                    >
                      {level.placement != null ? `#${level.placement}` : 'Unranked'}
                    </span>
                    {level.isVN && (
                      <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-red-600 text-white">
                        VN {level.vnPlacement != null ? `#${level.vnPlacement}` : '—'}
                      </span>
                    )}
                    <LevelTagChips level={level} hideVN={Boolean(level.isVN)} />
                  </div>
                  {isStaff && (
                    <button
                      type="button"
                      onClick={() => setEditOpen(true)}
                      className="p-1.5 rounded-lg border hover:opacity-80 ui-dim cursor-pointer shrink-0"
                      style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
                      title={t('levelslist.edit_level')}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Icon + Level Title + Creator */}
                <div className="flex items-center gap-3.5">
                  <DifficultyRatingIcon
                    difficultyFace={level.difficultyFace}
                    ratingType={level.ratingType}
                    className="w-14 h-14 shrink-0"
                  />
                  <div className="min-w-0">
                    <h1 className="text-2xl sm:text-3xl font-black ui-title tracking-tight leading-tight break-words">
                      {level.name}
                    </h1>
                    <div className="mt-1 text-xs ui-dim font-medium flex items-center gap-1.5 flex-wrap">
                      <span>{t('levelslist.created_by')}</span>
                      {level.verifiedCreator ? (
                        <Link
                          href={`/profile/${level.verifiedCreator.username}`}
                          className="inline-flex items-center gap-1 font-bold ui-title hover:underline"
                        >
                          <UserDisplayName
                            user={level.verifiedCreator}
                            fallbackName={level.creatorName || level.verifiedCreator.gdUsername || level.verifiedCreator.username}
                            linkClan={false}
                          />
                          <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        </Link>
                      ) : (
                        <span className="font-bold ui-title">{level.creatorName || t('common.unknown')}</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 2x2 Stat Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                    <div className="text-[10px] uppercase font-bold ui-dim">{t('leaderboard.points')} (100%)</div>
                    <div className="text-base font-black font-mono mt-0.5" style={{ color: 'var(--accent)' }}>
                      {Number(level.basePp).toFixed(2)} Pt
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                    {level.minPercent && level.minPercent < 100 ? (
                      <>
                        <div className="text-[10px] uppercase font-bold ui-dim">Điểm tối thiểu ({level.minPercent}%)</div>
                        <div className="text-base font-black font-mono ui-title mt-0.5">
                          {awardedPpForProgress(level.minPercent, level.minPercent, level.basePp).toFixed(2)} Pt
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[10px] uppercase font-bold ui-dim">Chế độ</div>
                        <div className="text-sm font-black ui-title mt-1">
                          {level.isChallenge ? 'Challenge' : level.mode}
                        </div>
                      </>
                    )}
                  </div>

                  <div className="p-2.5 rounded-xl border flex items-center justify-between gap-2" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold ui-dim">{t('levelslist.level_id')}</div>
                      <div className="text-sm font-bold font-mono ui-title mt-0.5 truncate">{level.gdLevelId}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(String(level.gdLevelId));
                        showToast(`Đã copy ID ${level.gdLevelId}`, 'success');
                      }}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 ui-dim cursor-pointer shrink-0"
                      title="Copy GD Level ID"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                    <div className="text-[10px] uppercase font-bold ui-dim">{t('levelslist.min_percent')}</div>
                    <div className="text-sm font-black mt-0.5 text-red-500">
                      {level.minPercent || 100}%
                    </div>
                  </div>
                </div>

                {/* Variants (LDM / Copy) */}
                {(variants.length > 0 || isStaff) && (
                  <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="text-[10px] uppercase font-bold ui-dim flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        Bản khác (LDM / Copy)
                      </div>
                      {isStaff && !addingVariant && (
                        <button
                          type="button"
                          onClick={() => setAddingVariant(true)}
                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border cursor-pointer hover:opacity-80"
                          style={{ borderColor: 'var(--border-ui)', color: 'var(--accent)' }}
                        >
                          <Plus className="w-3 h-3" /> Thêm
                        </button>
                      )}
                    </div>

                    {variants.length === 0 ? (
                      <div className="text-[11px] ui-dim italic">Chưa có bản phụ liên kết.</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {variants.map((v: any) => (
                          <div
                            key={v.id}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs"
                            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                          >
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-sky-500/15 text-sky-500 border border-sky-500/25">
                              {v.label || 'LDM'}
                            </span>
                            <span className="font-mono font-bold ui-title">{v.gdLevelId}</span>
                            {v.name && (
                              <span className="text-[11px] ui-dim max-w-[120px] truncate" title={v.name}>
                                · {v.name}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(String(v.gdLevelId));
                                showToast(`Đã copy ID ${v.gdLevelId}`, 'success');
                              }}
                              className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/5 ui-dim cursor-pointer"
                              title="Copy GD Level ID"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            {isStaff && (
                              <button
                                type="button"
                                onClick={() => handleDeleteVariant(v.id)}
                                className="p-0.5 rounded hover:bg-red-500/10 text-red-500 cursor-pointer"
                                title="Gỡ liên kết"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {isStaff && addingVariant && (
                      <form onSubmit={handleAddVariant} className="mt-2 p-2.5 rounded-lg border space-y-2" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="GD Level ID (LDM)"
                            value={variantGdId}
                            onChange={(e) => setVariantGdId(e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1 rounded text-xs ui-input font-mono"
                            required
                          />
                          <input
                            type="text"
                            placeholder="Nhãn (LDM)"
                            value={variantLabel}
                            onChange={(e) => setVariantLabel(e.target.value)}
                            className="w-20 px-2 py-1 rounded text-xs ui-input"
                          />
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAddingVariant(false)}
                            className="px-2 py-1 rounded text-[11px] font-semibold ui-dim border cursor-pointer"
                            style={{ borderColor: 'var(--border-ui)' }}
                          >
                            Hủy
                          </button>
                          <button
                            type="submit"
                            disabled={savingVariant}
                            className="px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                          >
                            {savingVariant ? 'Đang lưu...' : 'Liên kết'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {level.description && (
                  <p className="text-xs ui-dim italic line-clamp-3 pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    {level.description}
                  </p>
                )}
              </div>

              <Link
                href={`/submit?levelId=${level.id}`}
                className="w-full px-4 py-2.5 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] transition-all flex items-center justify-center gap-1.5 cursor-pointer hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {t('levelslist.submit_record')}
              </Link>
            </div>
          </div>
        </div>

        {/* Full-width Victors Table */}
        <div className="space-y-3">
          <h3 className="font-black text-base sm:text-lg ui-title flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-emerald-500" />
            {t('levelslist.victors_list', { n: records.length })}
          </h3>

            <div className="ui-card overflow-hidden">
              {records.length === 0 ? (
                <div className="p-12 text-center text-sm font-medium ui-dim italic">
                  {t('levelslist.no_victors')}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm border-collapse ui-zebra">
                    <thead>
                      <tr className="border-b" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}>
                        <th className="px-5 py-3.5 text-xs font-bold ui-dim uppercase tracking-wider w-16 text-center">{t('leaderboard.rank')}</th>
                        <th className="px-5 py-3.5 text-xs font-bold ui-dim uppercase tracking-wider">{t('levelslist.player')}</th>
                        <th className="px-4 py-3.5 text-xs font-bold ui-dim uppercase tracking-wider text-center w-28">{t('levelslist.device') || 'Thiết bị'}</th>
                        <th className="px-5 py-3.5 text-xs font-bold ui-dim uppercase tracking-wider text-right">{t('levelslist.achievement')}</th>
                        <th className="px-5 py-3.5 text-xs font-bold ui-dim uppercase tracking-wider text-right">{t('levelslist.video')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRecords.map((rec: any, idx: number) => {
                        const rank = (currentPage - 1) * PAGE_SIZE + idx + 1;
                        const displayName = rec.user
                          ? (rec.user.gdUsername || rec.user.username)
                          : (rec.legacyPlayerName || t('levelslist.legacy_player'));
                        const customRow = getUserListRowStyle(rec.user, isDark);
                        return (
                        <tr key={rec.id} className={`transition-colors ${customRow.hasCustomBg ? 'hover:brightness-110 shadow-xs' : 'hover:bg-black/5 dark:hover:bg-white/5'}`} style={customRow.style}>
                          <td className="px-5 py-3 text-center font-black" style={{ borderLeft: customRow.hasCustomBg ? `4px solid ${customRow.color}` : undefined, color: rank <= 3 ? 'var(--accent)' : customRow.hasCustomBg ? '#e2e8f0' : 'var(--text-dim)' }}>
                            #{rank}
                          </td>
                          <td className="px-5 py-3 font-bold ui-title">
                            {rec.user ? (
                              <Link href={`/profile/${rec.user.username}`} className="hover:underline flex items-center gap-2">
                                {rec.user.avatarUrl ? (
                                  <img src={rec.user.avatarUrl} alt="" className="w-6 h-6 rounded-full object-cover" />
                                ) : (
                                  <div className="w-6 h-6 rounded-full bg-red-500 text-white flex items-center justify-center text-[10px]">
                                    {displayName[0]}
                                  </div>
                                )}
                                <UserDisplayName user={rec.user} fallbackName={displayName} linkClan />
                                {rec.user?.supporterUntil && new Date(rec.user.supporterUntil) > new Date() && (
                                  <span
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0"
                                    style={{ backgroundColor: 'rgba(236, 72, 153, 0.15)', color: '#ec4899', border: '1px solid rgba(236, 72, 153, 0.3)' }}
                                    title="Supporter"
                                  >
                                    <Heart className="w-2.5 h-2.5 fill-pink-500 text-pink-500" /> Supporter
                                  </span>
                                )}
                              </Link>
                            ) : (
                              <span className="flex items-center gap-2">
                                <div className="w-6 h-6 rounded-full bg-black/10 dark:bg-white/10 flex items-center justify-center text-[10px] ui-dim">
                                  {(displayName || '?')[0]}
                                </div>
                                <span>{displayName}</span>
                                <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-dim)' }}>
                                  {t('levelslist.unclaimed')}
                                </span>
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <DeviceBadge device={rec.device} />
                          </td>
                          <td className="px-5 py-3 text-right font-semibold ui-dim">
                            {level.mode === 'PLATFORMER' ? (
                              <span className="flex items-center justify-end gap-1">
                                <Clock className="w-3.5 h-3.5" />
                                {rec.timeMs ? (rec.timeMs / 1000).toFixed(3) + 's' : '-'}
                              </span>
                            ) : (
                              `${rec.progress}%`
                            )}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1">
                              {rec.videoUrl && (
                                <a href={rec.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex p-1.5 rounded-lg bg-blue-500/10 text-blue-500 hover:bg-blue-500/20 transition-colors">
                                  <Video className="w-4 h-4" />
                                </a>
                              )}
                              {isStaff && (
                                <button
                                  type="button"
                                  title={t('levelslist.delete_record')}
                                  onClick={() => deleteRecord(rec.id)}
                                  className="inline-flex p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            {totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage(1)}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  «
                </button>
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold border disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  {t('common.page_prev')}
                </button>
                <span className="text-[11px] font-bold ui-dim px-1">
                  {currentPage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 rounded-xl text-[11px] font-bold border disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  {t('common.page_next')}
                </button>
                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage(totalPages)}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border disabled:opacity-40 cursor-pointer"
                  style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  »
                </button>
              </div>
            )}
        </div>
      </div>

      <LevelFormModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        initialData={level}
        onSaved={() => {
          setEditOpen(false);
          router.refresh();
        }}
      />

      <LevelNeighborNav
        currentPlacement={level.placement}
        prevLevel={prevLevel}
        nextLevel={nextLevel}
        firstLevel={firstLevel}
        lastLevel={lastLevel}
      />
    </>
  );
}
