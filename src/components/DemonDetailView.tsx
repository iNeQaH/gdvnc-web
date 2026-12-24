'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle, Video, Clock, Trash2, Pencil, Heart, BadgeCheck, Copy, Plus, X, Layers, Music, Download, ExternalLink, Disc3, ChevronDown, ChevronUp } from 'lucide-react';
import { IconGlyph } from '@/components/BadgeIcon';
import { isValidTagName, MAX_LEVEL_CATEGORY_TAGS, MAX_TAG_NAME_LENGTH, sanitizeTagName } from '@/lib/levelTagsCatalog';
import LevelTagChips from '@/components/LevelTagChips';
import LevelStarRating from '@/components/LevelStarRating';
import { useLanguage } from '@/components/LanguageContext';
import { useToast } from '@/components/GlobalToast';
import LevelNeighborNav from '@/components/LevelNeighborNav';
import { awardedPtForProgress } from '@/lib/ScoringEngine';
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
  const [selectedVariant, setSelectedVariant] = useState<any>(null);
  const [showAllTags, setShowAllTags] = useState(false);
  const [suggestTagOpen, setSuggestTagOpen] = useState(false);
  const [catalogTags, setCatalogTags] = useState<any[]>([]);
  const [suggestSelected, setSuggestSelected] = useState<string[]>([]);
  const [suggestTagGroups, setSuggestTagGroups] = useState<Record<string, 'GAMEPLAY' | 'STYLE'>>({});
  const [customTagInput, setCustomTagInput] = useState('');
  const [customTagGroup, setCustomTagGroup] = useState<'GAMEPLAY' | 'STYLE'>('GAMEPLAY');
  const [submittingSuggest, setSubmittingSuggest] = useState(false);
  const [musicLoading, setMusicLoading] = useState(true);
  const [originalSong, setOriginalSong] = useState<any>(null);
  const [jukeboxSongs, setJukeboxSongs] = useState<any[]>([]);
  const isStaff = currentUser?.role === 'ADMIN' || currentUser?.role === 'MODERATOR';
  const canSuggestTag = Boolean(currentUser && (currentUser.gdVerified || isStaff));
  const categoryTags: any[] = Array.isArray(level.categoryTags) ? level.categoryTags : [];

  useEffect(() => {
    setMusicLoading(true);
    fetch(`/api/levels/${level.gdLevelId}/music`)
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setOriginalSong(data.originalSong || null);
          setJukeboxSongs(Array.isArray(data.jukeboxSongs) ? data.jukeboxSongs : []);
        }
      })
      .catch(() => {})
      .finally(() => setMusicLoading(false));
  }, [level.gdLevelId]);

  const openSuggestTagModal = () => {
    setSuggestSelected([]);
    setSuggestTagGroups({});
    setCustomTagInput('');
    setCustomTagGroup('GAMEPLAY');
    setSuggestTagOpen(true);
    if (catalogTags.length === 0) {
      fetch('/api/level-tags')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.tags)) setCatalogTags(data.tags);
        })
        .catch(() => {});
    }
  };

  const addCustomSuggestTag = () => {
    const clean = sanitizeTagName(customTagInput);
    if (!clean) return;
    if (!isValidTagName(clean)) {
      showToast(`Tag tối đa ${MAX_TAG_NAME_LENGTH} ký tự (chữ, số, khoảng trắng, - + . / & ' ! ?).`, 'error');
      return;
    }
    if (categoryTags.length + suggestSelected.length >= MAX_LEVEL_CATEGORY_TAGS) {
      showToast(`Mỗi level chỉ có tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag category.`, 'error');
      return;
    }
    if (
      categoryTags.some((t) => t.name.toLowerCase() === clean.toLowerCase()) ||
      suggestSelected.some((s) => s.toLowerCase() === clean.toLowerCase())
    ) {
      showToast('Tag này đã có hoặc đã chọn.', 'error');
      return;
    }
    setSuggestSelected((prev) => [...prev, clean]);
    setSuggestTagGroups((prev) => ({ ...prev, [clean]: customTagGroup }));
    setCustomTagInput('');
  };

  const handleSubmitTagSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestSelected.length === 0) {
      showToast('Vui lòng chọn hoặc nhập ít nhất 1 tag.', 'error');
      return;
    }
    setSubmittingSuggest(true);
    try {
      const res = await fetch(`/api/levels/${level.id}/suggest-tags`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tagNames: suggestSelected, tagGroups: suggestTagGroups }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Lỗi gửi gợi ý tag.', 'error');
        return;
      }
      showToast('Đã gửi gợi ý tag cho Mod/Admin duyệt!', 'success');
      setSuggestTagOpen(false);
    } catch {
      showToast('Lỗi kết nối máy chủ.', 'error');
    } finally {
      setSubmittingSuggest(false);
    }
  };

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
                    {level.classicRank != null && !level.isChallenge && (
                      <span
                        className="px-2.5 py-1 rounded-lg text-xs font-black border"
                        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                      >
                        Classic: #{level.classicRank}
                      </span>
                    )}
                    {level.isVN && (
                      <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-red-600 text-white">
                        VN {level.vnPlacement != null ? `#${level.vnPlacement}` : '—'}
                      </span>
                    )}
                    <LevelTagChips level={{ ...level, hasLdm: variants.length > 0 }} hideVN={Boolean(level.isVN)} />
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
                      {Number(level.basePt).toFixed(2)} Pt
                    </div>
                  </div>

                  <div className="p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                    {level.minPercent && level.minPercent < 100 ? (
                      <>
                        <div className="text-[10px] uppercase font-bold ui-dim">Điểm tối thiểu ({level.minPercent}%)</div>
                        <div className="text-base font-black font-mono ui-title mt-0.5">
                          {awardedPtForProgress(level.minPercent, level.minPercent, level.basePt).toFixed(2)} Pt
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

                {/* Category Tags (GD Style) + Suggest '+' */}
                {(categoryTags.length > 0 || canSuggestTag) && (
                  <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(showAllTags ? categoryTags : categoryTags.slice(0, 5)).map((tag: any) => (
                        <span
                          key={tag.id}
                          title={tag.description || tag.name}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-black uppercase tracking-wide shadow-xs"
                          style={{
                            backgroundColor: '#0c0e14',
                            borderColor: tag.color || '#3b82f6',
                            color: '#f8fafc',
                            boxShadow: tag.effect === 'glow' ? `0 0 8px ${tag.color}66` : undefined,
                          }}
                        >
                          <span style={{ color: tag.color || '#3b82f6' }} className="inline-flex items-center">
                            <IconGlyph icon={tag.icon || 'Tag'} className="w-3 h-3" />
                          </span>
                          <span>{tag.name}</span>
                        </span>
                      ))}
                      {categoryTags.length > 5 && (
                        <button
                          type="button"
                          onClick={() => setShowAllTags((v) => !v)}
                          className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border text-[10px] font-black uppercase cursor-pointer"
                          style={{
                            backgroundColor: '#171923',
                            borderColor: '#64748b',
                            color: '#e2e8f0',
                          }}
                        >
                          {showAllTags ? (
                            <>
                              <ChevronUp className="w-3 h-3" /> LESS
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3 h-3" /> MORE (+{categoryTags.length - 5})
                            </>
                          )}
                        </button>
                      )}
                      {canSuggestTag && (
                        <button
                          type="button"
                          onClick={openSuggestTagModal}
                          className="inline-flex items-center justify-center w-6 h-6 rounded border text-xs font-black cursor-pointer hover:opacity-80"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-ui)',
                            color: 'var(--accent)',
                          }}
                          title="Gợi ý thêm Category Tag"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Variants (LDM / Copy) */}
                {(variants.length > 0 || isStaff) && (
                  <div className="pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="text-[10px] uppercase font-bold ui-dim flex items-center gap-1">
                        <Layers className="w-3 h-3" />
                        Bản LDM được chấp nhận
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
                      <div className="text-[11px] ui-dim italic">Chưa có bản LDM liên kết.</div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {variants.map((v: any) => (
                          <div
                            key={v.id}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs"
                            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedVariant(v)}
                              className="inline-flex items-center gap-1.5 text-left cursor-pointer hover:opacity-80"
                              title="Bấm để xem chi tiết & copy ID"
                            >
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-sky-500/15 text-sky-500 border border-sky-500/25">
                                {v.label || 'LDM'}
                              </span>
                              <span className="font-mono font-bold ui-title">{v.gdLevelId}</span>
                              {v.name && (
                                <span className="text-[11px] ui-dim max-w-[120px] truncate">
                                  · {v.name}
                                </span>
                              )}
                            </button>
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

        {/* Level 1-10 Star Rating */}
        <LevelStarRating levelId={level.id} />

        {/* Original Music & SongFileHub Jukebox */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 ui-card p-5 space-y-3">
            <h3 className="font-black text-sm ui-title flex items-center gap-2">
              <Music className="w-4 h-4 text-sky-500" />
              Thông tin Nhạc gốc
            </h3>
            {musicLoading ? (
              <p className="text-xs ui-dim">Đang tải thông tin nhạc...</p>
            ) : !originalSong ? (
              <p className="text-xs ui-dim italic">Không lấy được thông tin nhạc của level.</p>
            ) : (
              <div className="p-3 rounded-xl border space-y-2" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sm ui-title truncate">{originalSong.songName}</div>
                    <div className="text-xs ui-dim truncate">Tác giả: {originalSong.songAuthor}</div>
                  </div>
                  {originalSong.isOfficial ? (
                    <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-500/15 text-emerald-500 border border-emerald-500/25 shrink-0">
                      Official
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold ui-dim border shrink-0" style={{ borderColor: 'var(--border-ui)' }}>
                      ID: {originalSong.songId}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {originalSong.sizeMb && (
                    <span className="text-[11px] ui-dim font-mono">{originalSong.sizeMb} MB</span>
                  )}
                  {originalSong.downloadUrl && (
                    <a
                      href={originalSong.downloadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      <Download className="w-3 h-3" /> Tải nhạc
                    </a>
                  )}
                  {originalSong.newgroundsUrl && (
                    <a
                      href={originalSong.newgroundsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ui-title hover:opacity-80"
                      style={{ borderColor: 'var(--border-ui)' }}
                    >
                      <ExternalLink className="w-3 h-3" /> Newgrounds
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 ui-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-black text-sm ui-title flex items-center gap-2">
                <Disc3 className="w-4 h-4 text-violet-500" />
                Jukebox (SongFileHub)
              </h3>
              <a
                href={`https://songfilehub.com/songs?levelID=${level.gdLevelId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] font-bold hover:underline ui-dim flex items-center gap-1"
              >
                <span>songfilehub.com</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {musicLoading ? (
              <p className="text-xs ui-dim">Đang tải danh sách Jukebox...</p>
            ) : jukeboxSongs.length === 0 ? (
              <p className="text-xs ui-dim italic">Chưa có bản nhạc NONG/Mashup nào trên SongFileHub cho ID {level.gdLevelId}.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {jukeboxSongs.map((song: any) => (
                  <div
                    key={song.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl border text-xs"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {song.state && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-violet-500/15 text-violet-500 border border-violet-500/25 shrink-0">
                            {song.state}
                          </span>
                        )}
                        <span className="font-bold ui-title truncate">{song.songName}</span>
                      </div>
                      <div className="text-[11px] ui-dim flex items-center gap-2 flex-wrap">
                        {song.createdBy && <span>Đăng bởi: {song.createdBy}</span>}
                        <span>· {Number(song.downloads || 0).toLocaleString()} lượt tải</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(song.ytVideoID || song.songURL) && (
                        <a
                          href={song.ytVideoID ? `https://youtu.be/${song.ytVideoID}` : song.songURL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg border ui-dim hover:opacity-80"
                          style={{ borderColor: 'var(--border-ui)' }}
                          title="Nghe nguồn gốc"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {song.downloadUrl && (
                        <a
                          href={song.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold"
                          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                        >
                          <Download className="w-3 h-3" /> {song.filetype ? song.filetype.toUpperCase() : 'Tải'}
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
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
                                <UserDisplayName user={rec.user} fallbackName={displayName} linkClan={false} />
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

      {selectedVariant && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setSelectedVariant(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-sky-500/15 text-sky-500 border border-sky-500/25">
                  {selectedVariant.label || 'LDM'}
                </span>
                <h3 className="font-extrabold text-sm ui-title">Chi tiết bản LDM</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVariant(null)}
                className="p-1 rounded-lg border ui-dim cursor-pointer"
                style={{ borderColor: 'var(--border-ui)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <div className="text-[10px] uppercase font-bold ui-dim">Tên bản LDM</div>
                <div className="font-bold text-sm ui-title">{selectedVariant.name || `Level ${selectedVariant.gdLevelId}`}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold ui-dim">Creator bản LDM</div>
                <div className="font-semibold ui-title">{selectedVariant.creatorName || 'Không rõ'}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase font-bold ui-dim">GD Level ID</div>
                <div className="font-mono font-bold text-sm ui-title">{selectedVariant.gdLevelId}</div>
              </div>
              {selectedVariant.notes && (
                <div>
                  <div className="text-[10px] uppercase font-bold ui-dim">Ghi chú (Notes)</div>
                  <div className="text-xs ui-title">{selectedVariant.notes}</div>
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(String(selectedVariant.gdLevelId));
                  showToast(`Đã copy ID ${selectedVariant.gdLevelId}`, 'success');
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                <Copy className="w-3.5 h-3.5" /> Copy ID
              </button>
              <a
                href={`https://gdbrowser.com/${selectedVariant.gdLevelId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-bold border ui-title hover:opacity-80"
                style={{ borderColor: 'var(--border-ui)' }}
              >
                <ExternalLink className="w-3.5 h-3.5" /> GDBrowser
              </a>
            </div>
          </div>
        </div>
      )}

      {suggestTagOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          onClick={() => setSuggestTagOpen(false)}
        >
          <form
            onSubmit={handleSubmitTagSuggestion}
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
              <div>
                <h3 className="font-extrabold text-sm ui-title">Gợi ý Category Tag</h3>
                <p className="text-[11px] ui-dim">
                  Tối đa {MAX_LEVEL_CATEGORY_TAGS} tag / level (đã có {categoryTags.length}, tối đa {MAX_TAG_NAME_LENGTH} ký tự/tag).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSuggestTagOpen(false)}
                className="p-1 rounded-lg border ui-dim cursor-pointer"
                style={{ borderColor: 'var(--border-ui)' }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap gap-2">
              <input
                type="text"
                maxLength={MAX_TAG_NAME_LENGTH}
                value={customTagInput}
                onChange={(e) => setCustomTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomSuggestTag();
                  }
                }}
                placeholder="Tự nhập tag mới (<= 15 ký tự)..."
                className="flex-1 min-w-0 px-3 py-1.5 rounded-lg text-xs ui-input"
              />
              <select
                value={customTagGroup}
                onChange={(e) => setCustomTagGroup(e.target.value === 'STYLE' ? 'STYLE' : 'GAMEPLAY')}
                className="px-2.5 py-1.5 rounded-lg text-xs font-bold ui-input shrink-0"
                title="Phân loại tag mới"
              >
                <option value="GAMEPLAY">Skill set</option>
                <option value="STYLE">Style</option>
              </select>
              <button
                type="button"
                onClick={addCustomSuggestTag}
                className="px-3 py-1.5 rounded-lg text-xs font-bold border ui-title cursor-pointer shrink-0"
                style={{ borderColor: 'var(--border-ui)', backgroundColor: 'var(--bg-subtle)' }}
              >
                Thêm
              </button>
            </div>

            {suggestSelected.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-bold uppercase ui-dim">Đã chọn ({suggestSelected.length})</div>
                <div className="flex flex-wrap gap-1.5">
                  {suggestSelected.map((name) => {
                    const matchedCatalog = catalogTags.find((t) => t.name.toLowerCase() === name.toLowerCase());
                    const groupCode = suggestTagGroups[name] || matchedCatalog?.group;
                    const groupLabel = groupCode === 'STYLE' ? 'Style' : groupCode === 'GAMEPLAY' ? 'Skill set' : null;
                    return (
                      <span
                        key={name}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-sky-500/15 text-sky-500 border border-sky-500/30"
                      >
                        {name}
                        {groupLabel && (
                          <span className="text-[9px] opacity-75 font-bold normal-case">({groupLabel})</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setSuggestSelected((prev) => prev.filter((x) => x !== name));
                            setSuggestTagGroups((prev) => {
                              const next = { ...prev };
                              delete next[name];
                              return next;
                            });
                          }}
                          className="hover:text-red-500 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-[10px] font-bold uppercase ui-dim">Hoặc chọn từ danh mục có sẵn</div>
              <div className="space-y-2.5 max-h-56 overflow-y-auto p-2.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                {[
                  { key: 'GAMEPLAY', title: 'Skill set', items: catalogTags.filter((tag) => tag.group === 'GAMEPLAY' && !categoryTags.some((c) => c.name.toLowerCase() === tag.name.toLowerCase())) },
                  { key: 'STYLE', title: 'Style', items: catalogTags.filter((tag) => tag.group === 'STYLE' && !categoryTags.some((c) => c.name.toLowerCase() === tag.name.toLowerCase())) },
                  { key: 'OTHER', title: 'Khác', items: catalogTags.filter((tag) => tag.group !== 'GAMEPLAY' && tag.group !== 'STYLE' && !categoryTags.some((c) => c.name.toLowerCase() === tag.name.toLowerCase())) },
                ]
                  .filter((section) => section.items.length > 0)
                  .map((section) => (
                    <div key={section.key} className="space-y-1">
                      <div className="text-[10px] font-black uppercase tracking-wider ui-dim">{section.title}</div>
                      <div className="flex flex-wrap gap-1.5">
                        {section.items.map((tag) => {
                          const picked = suggestSelected.some((s) => s.toLowerCase() === tag.name.toLowerCase());
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() => {
                                if (picked) {
                                  setSuggestSelected((prev) => prev.filter((s) => s.toLowerCase() !== tag.name.toLowerCase()));
                                } else {
                                  if (categoryTags.length + suggestSelected.length >= MAX_LEVEL_CATEGORY_TAGS) {
                                    showToast(`Tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag / level.`, 'error');
                                    return;
                                  }
                                  setSuggestSelected((prev) => [...prev, tag.name]);
                                }
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-black uppercase border cursor-pointer transition-all"
                              style={{
                                backgroundColor: picked ? tag.color : '#0c0e14',
                                borderColor: tag.color || '#3b82f6',
                                color: picked ? '#090a0f' : '#f8fafc',
                              }}
                            >
                              {tag.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => setSuggestTagOpen(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold border ui-dim cursor-pointer"
                style={{ borderColor: 'var(--border-ui)' }}
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={submittingSuggest || suggestSelected.length === 0}
                className="px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {submittingSuggest ? 'Đang gửi...' : 'Gửi gợi ý'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
