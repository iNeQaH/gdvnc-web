'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  Search, 
  RefreshCw, 
  Heart,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useLanguage } from '@/components/LanguageContext';
import { useToast } from '@/components/GlobalToast';
import { type DictKey } from '@/lib/dictionaries';
import ReviewStatusBadge from '@/components/ReviewStatusBadge';
import MediaExpandEmbed from '@/components/MediaExpandEmbed';
import {
  QueueStatusFilters,
  queueFilterTotal,
  ReviewDecisionToggles,
  decisionCount,
  setDecisionInMap,
  type QueueStatus,
  type QueueCounts,
  type ReviewDecision,
} from './AdminQueueShared';
import { AdminListPager } from './SharedUI';
import { formatDifficultyLabel } from '@/lib/gdDifficulty';

function getDifficultyLabel(face?: number | null, difficulty?: string | null): string {
  const diffStr = (difficulty || '').trim();
  const faceNum = face ?? 0;
  if (faceNum > 0) {
    return formatDifficultyLabel(faceNum, diffStr);
  }
  if (diffStr && !/^unrated$/i.test(diffStr) && !/^n\/?a$/i.test(diffStr)) {
    return diffStr;
  }
  return formatDifficultyLabel(faceNum, diffStr);
}

function getRatingInfo(level?: {
  ratingType?: string | null;
  difficulty?: string | null;
  difficultyFace?: number | null;
  isChallenge?: boolean | null;
  placement?: number | null;
  classicRank?: number | null;
  vnPlacement?: number | null;
  isVN?: boolean | null;
} | null): { label: string; className: string } {
  let raw = String(level?.ratingType || '').trim().toUpperCase();

  // Nếu ratingType là NONE hoặc chưa được gán, kiểm tra xem level có phải là level đã được rate hay không:
  // (Trong GD, các màn Demon, có xếp hạng danh sách hoặc rank classic đều là level được rate)
  if (!raw || raw === 'NONE') {
    const isChallenge = Boolean(level?.isChallenge);
    const isDemon = (level?.difficultyFace ?? 0) >= 10 || /demon/i.test(level?.difficulty || '');
    const hasRank = level?.placement != null || level?.classicRank != null || level?.vnPlacement != null;
    if (!isChallenge && (isDemon || hasRank)) {
      raw = 'RATE';
    }
  }

  switch (raw) {
    case 'MYTHIC':
      return {
        label: 'Mythic',
        className: 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 border-cyan-500/30',
      };
    case 'LEGENDARY':
      return {
        label: 'Legendary',
        className: 'bg-pink-500/15 text-pink-600 dark:text-pink-400 border-pink-500/30',
      };
    case 'EPIC':
      return {
        label: 'Epic',
        className: 'bg-orange-500/15 text-orange-600 dark:text-orange-400 border-orange-500/30',
      };
    case 'FEATURE':
      return {
        label: 'Feature',
        className: 'bg-yellow-500/20 text-yellow-600 dark:text-yellow-400 border-yellow-500/40',
      };
    case 'RATE':
      return {
        label: 'Rate',
        className: 'bg-yellow-100/70 dark:bg-yellow-950/30 text-amber-600/80 dark:text-yellow-200/70 border-yellow-200/50 dark:border-yellow-700/30',
      };
    case 'UNRATED':
    default:
      if (level?.isChallenge) {
        return {
          label: 'Challenge',
          className: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30',
        };
      }
      return {
        label: 'Unrated',
        className: 'bg-stone-500/10 text-stone-600 dark:text-stone-400 border-stone-500/20',
      };
  }
}

function ReviewerLine({
  item,
  t,
}: {
  item: {
    status: string;
    reviewerName?: string | null;
    reviewer?: { username?: string | null; gdUsername?: string | null } | null;
  };
  t: (key: DictKey, vars?: Record<string, string | number>) => string;
}) {
  if (item.status !== 'APPROVED' && item.status !== 'REJECTED') return null;
  const name =
    (item.reviewerName || '').trim() ||
    (item.reviewer?.username || '').trim() ||
    (item.reviewer?.gdUsername || '').trim() ||
    '—';
  return (
    <div className="text-[10px] ui-dim">
      {t('admin.reviewed_by', { name })}
    </div>
  );
}

export default function RecordsTab({
  currentUser,
  onPendingCountChange,
}: {
  currentUser: any;
  onPendingCountChange?: (count: number) => void;
}) {
  const { t } = useLanguage();
  const { showToast } = useToast();

  const [pendingRecords, setPendingRecords] = useState<any[]>([]);
  const [recordFilter, setRecordFilter] = useState<QueueStatus>('PENDING');
  const [recordPage, setRecordPage] = useState(1);
  const [recordQuery, setRecordQuery] = useState('');
  const [recordSortBy, setRecordSortBy] = useState<'time' | 'placement' | 'pt' | 'progress'>('time');
  const [recordOrder, setRecordOrder] = useState<'desc' | 'asc'>('desc');
  const [recordRole, setRecordRole] = useState('ALL');
  const [recordSource, setRecordSource] = useState<'ALL' | 'REVIEWED' | 'IMPORTED'>('ALL');
  const [recordTag, setRecordTag] = useState<'ALL' | 'SLOP' | 'LDM' | 'DEMON_LIST' | 'VN' | 'NON_VN' | 'CHALLENGE' | 'CLASSIC' | 'PLATFORMER'>('ALL');
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [recordCounts, setRecordCounts] = useState<QueueCounts>({ pending: 0, approved: 0, rejected: 0 });
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<{ [key: string]: string }>({});

  const [recordDecisions, setRecordDecisions] = useState<Record<string, ReviewDecision>>({});
  const [bulkConfirming, setBulkConfirming] = useState(false);

  const fetchPendingRecords = async (status: QueueStatus = recordFilter, page = 1) => {
    setLoadingRecords(true);
    try {
      const res = await fetch(`/api/admin/records/pending?status=${status}&page=${page}&q=${encodeURIComponent(recordQuery)}&sortBy=${recordSortBy}&order=${recordOrder}&role=${recordRole}&source=${recordSource}&tag=${recordTag}`);
      const data = await res.json();
      if (data.success) {
        setPendingRecords(data.records || []);
        if (data.counts) {
          setRecordCounts(data.counts);
          onPendingCountChange?.(data.counts.pending || 0);
        }
        setRecordPage(data.page || page);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingRecords(false);
    }
  };

  useEffect(() => {
    fetchPendingRecords('PENDING', 1);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPendingRecords(recordFilter, 1);
    }, 500);
    return () => clearTimeout(timer);
  }, [recordQuery, recordSortBy, recordOrder, recordRole, recordSource, recordTag]);

  const handleReview = async (recordId: string, action: 'APPROVE' | 'REJECT') => {
    setActionLoading(recordId);
    try {
      const res = await fetch(`/api/admin/records/${recordId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          rejectReason: (rejectReason[recordId] || '').trim() || (action === 'REJECT' ? t('admin.default_reject') : ''),
          reviewerId: currentUser?.id,
        }),
      });

      const data = await res.json();
      if (data.success) {
        return true;
      }
      showToast(data.error || t('admin.action_fail'), 'error');
      return false;
    } catch (e) {
      showToast(t('common.server_error'), 'error');
      return false;
    } finally {
      setActionLoading(null);
    }
  };

  const confirmRecordReviews = async () => {
    const entries = Object.entries(recordDecisions).filter(([, a]) => a === 'APPROVE' || a === 'REJECT') as Array<[string, 'APPROVE' | 'REJECT']>;
    if (entries.length === 0) return;
    setBulkConfirming(true);
    let ok = 0;
    for (const [id, action] of entries) {
      if (await handleReview(id, action)) ok++;
    }
    setRecordDecisions({});
    await fetchPendingRecords(recordFilter, recordPage);
    setBulkConfirming(false);
    if (ok > 0) showToast(t('common.confirm') + `: ${ok}`, 'success');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-bold ui-title">
        <div className="flex items-center gap-2">
          <span>{t('admin.queue_title', { n: queueFilterTotal(recordCounts, recordFilter) })}</span>
          <button
            type="button"
            disabled={bulkConfirming || decisionCount(recordDecisions) === 0}
            onClick={confirmRecordReviews}
            className="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-40"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {t('common.confirm')}
            {decisionCount(recordDecisions) > 0 ? ` (${decisionCount(recordDecisions)})` : ''}
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <QueueStatusFilters
            value={recordFilter}
            counts={recordCounts}
            onChange={(status) => {
              setRecordFilter(status);
              setRecordPage(1);
              setRecordDecisions({});
              fetchPendingRecords(status, 1);
            }}
            t={t}
          />
          <button
            onClick={() => fetchPendingRecords(recordFilter, recordPage)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold ui-dim hover:opacity-100 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" /> {t('admin.refresh')}
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 p-3 rounded-2xl border" style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}>
        <div className="relative flex-1">
          <Search className="w-4 h-4 ui-dim absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={t('admin.search_user')}
            value={recordQuery}
            onChange={(e) => setRecordQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl text-xs border focus:outline-none"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
          />
        </div>
        {(() => {
          const activeFilterCount =
            (recordSortBy !== 'time' || recordOrder !== 'desc' ? 1 : 0) +
            (recordRole !== 'ALL' ? 1 : 0) +
            (recordSource !== 'ALL' ? 1 : 0) +
            (recordTag !== 'ALL' ? 1 : 0);
          return (
            <button
              type="button"
              onClick={() => setIsFiltersOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all hover:opacity-90 cursor-pointer shrink-0"
              style={{
                backgroundColor: activeFilterCount > 0 ? 'var(--accent-bg)' : 'var(--bg-subtle)',
                borderColor: activeFilterCount > 0 ? 'var(--accent)' : 'var(--border-ui)',
                color: activeFilterCount > 0 ? 'var(--accent-text)' : 'var(--text-title)',
              }}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filters</span>
              {activeFilterCount > 0 && (
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                >
                  {activeFilterCount}
                </span>
              )}
            </button>
          );
        })()}
      </div>

      {isFiltersOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in"
          onClick={() => setIsFiltersOpen(false)}
        >
          <div
            className="ui-card w-full max-w-md p-6 space-y-5 shadow-2xl relative max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsFiltersOpen(false)}
              className="absolute top-4 right-4 p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-lg font-black ui-title">Filters</h2>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">Sắp xếp theo</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'time', label: 'Thời gian' },
                    { id: 'placement', label: 'Top / Hạng' },
                    { id: 'pt', label: 'Điểm (Pt)' },
                    { id: 'progress', label: 'Tiến độ (%)' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecordSortBy(opt.id as 'time' | 'placement' | 'pt' | 'progress')}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                      style={
                        recordSortBy === opt.id
                          ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-body)' }
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">Thứ tự</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'desc', label: recordSortBy === 'time' ? 'Giảm dần (Mới nhất)' : 'Giảm dần' },
                    { id: 'asc', label: recordSortBy === 'time' ? 'Tăng dần (Cũ nhất)' : 'Tăng dần' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecordOrder(opt.id as 'desc' | 'asc')}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                      style={
                        recordOrder === opt.id
                          ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-body)' }
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">Vai trò</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'ALL', label: t('admin.filter_all') },
                    { id: 'ADMIN', label: 'Admin' },
                    { id: 'MODERATOR', label: 'Moderator' },
                    { id: 'SUPPORTER', label: 'Supporter' },
                    { id: 'USER', label: t('admin.filter_user') },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecordRole(opt.id)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                      style={
                        recordRole === opt.id
                          ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-body)' }
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">Nguồn duyệt</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'ALL', label: 'Tất cả nguồn' },
                    { id: 'REVIEWED', label: 'Có người duyệt' },
                    { id: 'IMPORTED', label: 'Record import' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecordSource(opt.id as 'ALL' | 'REVIEWED' | 'IMPORTED')}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                      style={
                        recordSource === opt.id
                          ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-body)' }
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">Tag</label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'SLOP', label: 'SLOP' },
                    { id: 'LDM', label: 'LDM' },
                    { id: 'DEMON_LIST', label: 'Demon List' },
                    { id: 'VN', label: '🇻🇳 VN' },
                    { id: 'NON_VN', label: 'Không có VN' },
                    { id: 'CHALLENGE', label: 'Challenge' },
                    { id: 'CLASSIC', label: 'Classic' },
                    { id: 'PLATFORMER', label: 'Platformer' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRecordTag(opt.id as any)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                      style={
                        recordTag === opt.id
                          ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                          : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-body)' }
                      }
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => {
                  setRecordSortBy('time');
                  setRecordOrder('desc');
                  setRecordRole('ALL');
                  setRecordSource('ALL');
                  setRecordTag('ALL');
                }}
                className="text-xs font-bold ui-dim hover:opacity-100 cursor-pointer"
              >
                Đặt lại mặc định
              </button>
              <button
                type="button"
                onClick={() => setIsFiltersOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                Áp dụng
              </button>
            </div>
          </div>
        </div>
      )}

      {loadingRecords ? (
        <div className="p-8 text-center ui-dim text-xs">{t('admin.loading')}</div>
      ) : pendingRecords.length === 0 ? (
        <div className="ui-card p-8 text-center space-y-1">
          <div className="font-bold ui-title text-xs">{t('admin.queue_empty')}</div>
          <div className="text-[11px] ui-dim">{t('admin.queue_empty_hint')}</div>
        </div>
      ) : (
        <div className="space-y-3">
          {pendingRecords.map((rec) => {
            const diffLabel = getDifficultyLabel(rec.level?.difficultyFace, rec.level?.difficulty);
            const ratingInfo = getRatingInfo(rec.level);

            return (
              <div
                key={rec.id}
                className="ui-card p-4 sm:p-5 space-y-3"
              >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="flex items-center gap-2.5">
                  {rec.user ? (
                    <Link href={`/profile/${rec.user.username}`} className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs overflow-hidden shrink-0" style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-text)' }}>
                      {rec.user.avatarUrl ? (
                        <img src={rec.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        rec.user.gdUsername?.[0] || rec.user.username[0]
                      )}
                    </Link>
                  ) : (
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs shrink-0" style={{ backgroundColor: 'var(--bg-subtle)', color: 'var(--text-dim)' }}>
                      {(rec.legacyPlayerName || '?')[0]}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {rec.user ? (
                        <Link href={`/profile/${rec.user.username}`} className="font-bold ui-title text-xs hover:underline" style={{ color: 'var(--accent)' }}>
                          {rec.user.gdUsername || rec.user.username}
                        </Link>
                      ) : (
                        <div className="font-bold ui-title text-xs">
                          {rec.legacyPlayerName || t('levelslist.legacy_player')}
                          <span className="ml-1.5 text-[9px] font-bold uppercase ui-dim">{t('levelslist.unclaimed')}</span>
                        </div>
                      )}
                      {rec.user?.supporterUntil && new Date(rec.user.supporterUntil) > new Date() && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0"
                          style={{ backgroundColor: 'rgba(236, 72, 153, 0.15)', color: '#ec4899', border: '1px solid rgba(236, 72, 153, 0.3)' }}
                          title="Supporter"
                        >
                          <Heart className="w-3 h-3 fill-pink-500 text-pink-500" /> Supporter
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] ui-dim flex items-center gap-1.5 flex-wrap">
                      <span>
                        {t('admin.level_label', { name: rec.level.name, placement: rec.level.placement || '-', mode: rec.level.mode })}
                        {rec.level?.gdLevelId ? (
                          <span className="ml-1.5 font-mono text-[10px] opacity-80">(ID: {rec.level.gdLevelId})</span>
                        ) : null}
                      </span>
                      {rec.level?.isVN && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-black bg-red-500/10 text-red-500 border border-red-500/20 shrink-0">
                          🇻🇳 VN{rec.level.vnPlacement ? ` #${rec.level.vnPlacement}` : ''}
                        </span>
                      )}
                      <span>·</span>
                      <span className="font-semibold ui-title">{diffLabel}</span>
                      <span>·</span>
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold border ${ratingInfo.className}`}>
                        {ratingInfo.label}
                      </span>
                      <span className="ml-1 font-bold px-1.5 py-0.5 rounded text-[10px]" style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' }}>
                        {rec.level.classicRank === null && rec.level.placement === null && rec.level.vnPlacement === null
                          ? 'Level chưa được xếp hạng'
                          : `Hiện có ${rec.level._count?.records || 0} record`}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 text-xs">
                  <ReviewStatusBadge status={rec.status} t={t} />
                  <ReviewerLine item={rec} t={t} />
                  {rec.progress && (
                    <span className="px-2 py-0.5 rounded font-black text-xs" style={{ backgroundColor: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' }}>
                      {rec.progress}%
                    </span>
                  )}
                  {rec.timeMs && (
                    <span className="px-2 py-0.5 rounded font-mono font-bold text-xs" style={{ backgroundColor: 'var(--badge-green-bg)', color: 'var(--badge-green-text)' }}>
                      {(rec.timeMs / 1000).toFixed(3)}s
                    </span>
                  )}
                  {rec.hz && (
                    <span className="px-2 py-0.5 rounded ui-subtle font-semibold text-[10px] ui-dim">
                      {rec.hz}Hz • {rec.fps != null ? `${rec.fps} FPS • ` : ''}{rec.device || 'PC'}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <MediaExpandEmbed
                  url={rec.videoUrl}
                  label="Video"
                  expandLabel={t('admin.expand_media')}
                  collapseLabel={t('admin.collapse_media')}
                />
                {rec.rawProofUrl ? (
                  <MediaExpandEmbed
                    url={rec.rawProofUrl}
                    label="Raw Footage"
                    expandLabel={t('admin.expand_media')}
                    collapseLabel={t('admin.collapse_media')}
                  />
                ) : null}
              </div>

              {rec.comment && (
                <div className="p-2.5 rounded-xl ui-subtle text-[11px] ui-dim">
                  <span className="font-semibold ui-title">{t('admin.comment')}</span> "{rec.comment}"
                </div>
              )}

              {rec.status === 'REJECTED' && rec.rejectReason && (
                <div className="p-2.5 rounded-xl text-[11px]" style={{ backgroundColor: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' }}>
                  <span className="font-semibold">{t('admin.reject')}:</span> {rec.rejectReason}
                </div>
              )}
              {rec.status === 'APPROVED' && rec.rejectReason && (
                <div className="p-2.5 rounded-xl text-[11px] bg-emerald-500/10 text-emerald-500">
                  <span className="font-semibold">{t('admin.review_note')}:</span> {rec.rejectReason}
                </div>
              )}

              {rec.status === 'PENDING' && (
              <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                <input
                  type="text"
                  placeholder={t('admin.review_note_ph')}
                  value={rejectReason[rec.id] || ''}
                  onChange={(e) => setRejectReason({ ...rejectReason, [rec.id]: e.target.value })}
                  className="flex-1 px-3 py-1.5 rounded-xl text-xs border focus:outline-none"
                  style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                />
                <ReviewDecisionToggles
                  value={recordDecisions[rec.id] || null}
                  onChange={(v) => setRecordDecisions((prev) => setDecisionInMap(prev, rec.id, v))}
                  t={t}
                  disabled={bulkConfirming}
                />
              </div>
              )}
            </div>
            );
          })}
          <AdminListPager
            page={recordPage}
            total={queueFilterTotal(recordCounts, recordFilter)}
            onPage={(p) => {
              setRecordDecisions({});
              fetchPendingRecords(recordFilter, p);
            }}
            t={t}
          />
        </div>
      )}
    </div>
  );
}
