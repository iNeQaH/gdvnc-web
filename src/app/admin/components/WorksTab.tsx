
'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Search, 
  RefreshCw,
  X,
  Play,
  Check,
  ChevronDown,
  Heart,
  Pencil,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { DifficultyRatingIcon } from '@/components/DifficultyRatingIcon';
import BadgeIcon from '@/components/BadgeIcon';
import { useLanguage } from '@/components/LanguageContext';
import { useToast } from '@/components/GlobalToast';
import { type DictKey } from '@/lib/dictionaries';
import ReviewStatusBadge from '@/components/ReviewStatusBadge';
import { gdNamesEqual } from '@/lib/gdName';
import MediaExpandEmbed, { WorkImageEmbeds } from '@/components/MediaExpandEmbed';
import GdLevelMeta from '@/components/GdLevelMeta';
import BadgePickerModal from '@/components/BadgePickerModal';
import { isValidTagName, MAX_LEVEL_CATEGORY_TAGS, MAX_TAG_NAME_LENGTH, sanitizeTagName } from '@/lib/levelTagsCatalog';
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

function FnSection({
  title,
  icon,
  desc,
  children,
  danger,
}: {
  title: string;
  icon: React.ReactNode;
  desc?: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div
      className="ui-card transition-colors overflow-hidden"
      style={danger ? { borderColor: 'rgba(220, 38, 38, 0.45)' } : undefined}
    >
      <button 
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full p-4 flex items-center justify-between text-left cursor-pointer transition-colors"
        style={{ backgroundColor: open ? 'var(--bg-subtle)' : 'transparent' }}
      >
        <div className="space-y-1">
          <h3 className="font-bold text-sm ui-title flex items-center gap-2">
            {icon}
            {title}
          </h3>
          {desc && !open ? <p className="text-xs ui-dim line-clamp-1 opacity-70">{desc}</p> : null}
        </div>
        <ChevronDown className={`w-4 h-4 ui-dim transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      
      {open && (
        <div className="p-4 pt-0 border-t space-y-4" style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}>
          {desc ? <p className="text-xs ui-dim leading-relaxed pt-3">{desc}</p> : null}
          <div>{children}</div>
        </div>
      )}
    </div>
  );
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



export default function WorksTab({
  currentUser,
  onPendingCountChange,
}: {
  currentUser: any;
  onPendingCountChange?: (count: number) => void;
}) {
  const { t, language } = useLanguage();
  const { showToast, showConfirm } = useToast();
  
  const [badgesList, setBadgesList] = useState<any[]>([]);
  const [levelTagsCatalog, setLevelTagsCatalog] = useState<any[]>([]);
  const [tagSuggestions, setTagSuggestions] = useState<any[]>([]);
  const [tagColorDrafts, setTagColorDrafts] = useState<Record<string, string>>({});
  const [tagGroupDrafts, setTagGroupDrafts] = useState<Record<string, 'GAMEPLAY' | 'STYLE'>>({});
  useEffect(() => {
    fetch('/api/admin/badges')
      .then(res => res.json())
      .then(data => { if (data.success) setBadgesList(data.badges || []); })
      .catch(console.error);
    fetch('/api/level-tags')
      .then(res => res.json())
      .then(data => { if (data.success) setLevelTagsCatalog(data.tags || []); })
      .catch(console.error);
    fetchTagSuggestions();
  }, []);

  const fetchTagSuggestions = async () => {
    try {
      const res = await fetch('/api/admin/tag-suggestions?status=PENDING');
      const data = await res.json();
      if (data.success) setTagSuggestions(data.suggestions || []);
    } catch {}
  };

  const handleReviewTagSuggestion = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setActionLoading(id);
    try {
      const res = await fetch(`/api/admin/tag-suggestions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, tagColors: tagColorDrafts, tagGroups: tagGroupDrafts }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Lỗi xử lý gợi ý tag.', 'error');
        return;
      }
      showToast(action === 'APPROVE' ? 'Đã duyệt gợi ý tag!' : 'Đã từ chối gợi ý tag.', 'success');
      await fetchTagSuggestions();
    } catch {
      showToast('Lỗi kết nối server.', 'error');
    } finally {
      setActionLoading(null);
    }
  };

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState<{ [key: string]: string }>({});
  const [bulkConfirming, setBulkConfirming] = useState(false);
  const [workDecisions, setWorkDecisions] = useState<Record<string, ReviewDecision>>({});
  const [levelSubDecisions, setLevelSubDecisions] = useState<Record<string, ReviewDecision>>({});

// Works moderation state
  const [pendingWorks, setPendingWorks] = useState<any[]>([]);
  const [levelSubs, setLevelSubs] = useState<any[]>([]);
  const [workFilter, setWorkFilter] = useState<QueueStatus>('PENDING');
  const [workPage, setWorkPage] = useState(1);
  const [workQuery, setWorkQuery] = useState('');
  const [workSort, setWorkSort] = useState<'newest' | 'oldest'>('newest');
  const [workChallengeFilter, setWorkChallengeFilter] = useState<'ALL' | 'CHALLENGE' | 'NON_CHALLENGE'>('ALL');
  const [workTagTypeFilter, setWorkTagTypeFilter] = useState<'ALL' | 'SLOP' | 'LDM' | 'DEMON_LIST' | 'VN' | 'NON_VN' | 'CHALLENGE' | 'CLASSIC' | 'PLATFORMER'>('ALL');
  const [workCategoryTagFilter, setWorkCategoryTagFilter] = useState<string[]>([]);
  const [isCreatorFiltersOpen, setIsCreatorFiltersOpen] = useState(false);
  const [creatorTagQuery, setCreatorTagQuery] = useState('');
  const [workCounts, setWorkCounts] = useState<QueueCounts>({ pending: 0, approved: 0, rejected: 0 });
  const [loadingWorks, setLoadingWorks] = useState(true);
  const [workReviewData, setWorkReviewData] = useState<Record<string, { badgeIds?: string[], cpAwarded?: string, rejectReason?: string }>>({});
  const [badgePickerWorkId, setBadgePickerWorkId] = useState<string | null>(null);
  const [editingRequest, setEditingRequest] = useState<{ kind: 'work' | 'sub'; item: any } | null>(null);
  const [editForm, setEditForm] = useState({
    gdLevelId: '',
    levelName: '',
    username: '',
    videoUrl: '',
    minPercent: '100',
    placement: '',
    vnPlacement: '',
    mode: 'CLASSIC',
    isVN: false,
    isChallenge: false,
    isDemonList: false,
    isSlop: false,
    isLdm: false,
    ldmParentGdId: '',
    categoryTags: [] as string[],
    difficultyFace: 10,
    ratingType: 'NONE',
  });
  const [editCustomTagInput, setEditCustomTagInput] = useState('');
  const [editTagSearch, setEditTagSearch] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [fetchingEditGd, setFetchingEditGd] = useState(false);

  const openEditRequest = (kind: 'work' | 'sub', item: any) => {
    setEditingRequest({ kind, item });
    setEditCustomTagInput('');
    setEditTagSearch('');
    setEditForm({
      gdLevelId: item.gdLevelId != null ? String(item.gdLevelId) : '',
      levelName: item.levelName || item.linkedLevel?.name || '',
      username: item.username || item.user?.gdUsername || item.user?.username || '',
      videoUrl: item.videoUrl || '',
      minPercent: item.minPercent != null ? String(item.minPercent) : '100',
      placement: item.placement != null ? String(item.placement) : '',
      vnPlacement: item.vnPlacement != null ? String(item.vnPlacement) : '',
      mode: item.mode || 'CLASSIC',
      isVN: Boolean(item.isVN),
      isChallenge: Boolean(item.isChallenge),
      isDemonList: Boolean(item.isDemonList),
      isSlop: Boolean(item.isSlop),
      isLdm: Boolean(item.isLdm),
      ldmParentGdId: item.ldmParentGdId != null ? String(item.ldmParentGdId) : '',
      categoryTags: Array.isArray(item.categoryTags) ? [...item.categoryTags] : [],
      difficultyFace: typeof item.difficultyFace === 'number' ? item.difficultyFace : 10,
      ratingType: item.ratingType || 'NONE',
    });
  };

  const fetchEditGdInfo = async () => {
    const id = editForm.gdLevelId.trim();
    if (!/^\d+$/.test(id)) {
      showToast('Nhập GD Level ID hợp lệ để lấy thông tin.', 'error');
      return;
    }
    setFetchingEditGd(true);
    try {
      const res = await fetch(`/api/gd/level/${id}`);
      const data = await res.json();
      if (data.success && data.level) {
        setEditForm((prev) => ({
          ...prev,
          levelName: data.level.name || prev.levelName,
          difficultyFace: data.level.difficultyFace > 0 ? data.level.difficultyFace : prev.difficultyFace,
          ratingType: data.level.ratingType && data.level.ratingType !== 'NONE' ? data.level.ratingType : prev.ratingType,
          mode: data.level.isPlatformer ? 'PLATFORMER' : prev.mode,
        }));
        showToast('Đã cập nhật thông tin từ GD server.', 'success');
      } else {
        showToast(data.error || 'Không lấy được thông tin level.', 'error');
      }
    } catch {
      showToast('Lỗi kết nối GD server.', 'error');
    } finally {
      setFetchingEditGd(false);
    }
  };

  const saveEditRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRequest) return;
    setSavingEdit(true);
    try {
      const endpoint =
        editingRequest.kind === 'work'
          ? `/api/admin/works/${editingRequest.item.id}`
          : `/api/admin/level-submissions/${editingRequest.item.id}`;
      const isSlopComputed =
        !editForm.isLdm && !editForm.isDemonList && !editForm.isVN && !editForm.isChallenge;
      const res = await fetch(endpoint, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'EDIT',
          ...editForm,
          isSlop: isSlopComputed,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        showToast(data.error || 'Lỗi lưu chỉnh sửa.', 'error');
        return;
      }
      showToast('Đã lưu chỉnh sửa request (không gửi thông báo).', 'success');
      setEditingRequest(null);
      await Promise.all([fetchWorks(workFilter, workPage), fetchLevelSubs(levelSubFilter, levelSubPage)]);
    } catch {
      showToast('Lỗi kết nối server.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  
const [pendingLevelSubs, setPendingLevelSubs] = useState<any[]>([]);
  const [levelSubFilter, setLevelSubFilter] = useState<QueueStatus>('PENDING');
  const [levelSubPage, setLevelSubPage] = useState(1);
  const [levelSubCounts, setLevelSubCounts] = useState<QueueCounts>({ pending: 0, approved: 0, rejected: 0 });
  const [loadingLevelSubs, setLoadingLevelSubs] = useState(true);

  

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchWorks(workFilter, 1);
      fetchLevelSubs(levelSubFilter, 1);
    }, 500);
    return () => clearTimeout(timer);
  }, [workQuery, workSort, workChallengeFilter]);

const fetchWorks = async (
    status: QueueStatus = workFilter,
    page = 1,
    q = workQuery,
    sort = workSort,
    challengeFilter = workChallengeFilter
  ) => {
    setLoadingWorks(true);
    setLoadingLevelSubs(true);
    try {
      const challengeParam = challengeFilter === 'CHALLENGE' ? '&isChallenge=true' : challengeFilter === 'NON_CHALLENGE' ? '&isChallenge=false' : '';
      const [wRes, lRes] = await Promise.all([
        fetch(`/api/admin/works?status=${status}&page=${page}&q=${encodeURIComponent(q)}&sort=${sort}${challengeParam}`),
        fetch(`/api/admin/level-submissions?status=${status}&page=${page}${challengeParam}`)
      ]);
      const data = await wRes.json();
      const lData = await lRes.json();
      if (data.success) {
        setPendingWorks(data.works || []);
        if (data.counts) {
          setWorkCounts(data.counts);
          onPendingCountChange?.(data.counts.pending || 0);
        }
        setWorkPage(data.page || page);
      }
      if (lData.success) {
        setLevelSubs(lData.submissions || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingWorks(false);
      setLoadingLevelSubs(false);
    }
  };


const fetchLevelSubs = async (status: QueueStatus = levelSubFilter, page = 1) => {
    setLoadingLevelSubs(true);
    try {
      const res = await fetch(`/api/admin/level-submissions?status=${status}&page=${page}`);
      const data = await res.json();
      if (data.success) {
        setPendingLevelSubs(data.submissions || []);
        if (data.counts) setLevelSubCounts(data.counts);
        setLevelSubPage(data.page || page);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoadingLevelSubs(false);
    }
  };


const handleReviewWork = async (workId: string, action: 'APPROVE' | 'REJECT') => {
    const data = workReviewData[workId] || {};
    setActionLoading(workId);
    try {
      const selectedBadges = data.badgeIds || [];
      const res = await fetch(`/api/admin/works/${workId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          badgeId: selectedBadges.join(','),
          cpAwarded: data.cpAwarded || '0',
          rejectReason: (data.rejectReason || '').trim() || (action === 'REJECT' ? 'Không đạt quy chuẩn Creator' : ''),
          reviewerId: currentUser?.id,
          tagColors: tagColorDrafts,
        }),
      });
      const resData = await res.json();
      if (resData.success) {
        return true;
      }
      showToast(resData.error || 'Lỗi duyệt Work', 'error');
      return false;
    } catch (e) {
      showToast('Lỗi kết nối server', 'error');
      return false;
    } finally {
      setActionLoading(null);
    }
  };


const handleReviewLevelSub = async (id: string, action: 'APPROVE' | 'REJECT') => {
    setActionLoading(id);
    try {
      const res = await fetch(`/api/admin/level-submissions/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          rejectReason: (rejectReason[id] || '').trim() || (action === 'REJECT' ? t('admin.default_reject') : ''),
          reviewerId: currentUser?.id,
          tagColors: tagColorDrafts,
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


const confirmWorkReviews = async () => {
    const workEntries = Object.entries(workDecisions).filter(([, a]) => a === 'APPROVE' || a === 'REJECT') as Array<[string, 'APPROVE' | 'REJECT']>;
    const subEntries = Object.entries(levelSubDecisions).filter(([, a]) => a === 'APPROVE' || a === 'REJECT') as Array<[string, 'APPROVE' | 'REJECT']>;
    if (workEntries.length === 0 && subEntries.length === 0) return;
    setBulkConfirming(true);
    let ok = 0;
    for (const [id, action] of workEntries) {
      if (await handleReviewWork(id, action)) ok++;
    }
    for (const [id, action] of subEntries) {
      if (await handleReviewLevelSub(id, action)) ok++;
    }
    setWorkDecisions({});
    setLevelSubDecisions({});
    await Promise.all([fetchWorks(workFilter, workPage), fetchLevelSubs(workFilter, workPage)]);
    setBulkConfirming(false);
    if (ok > 0) showToast(t('common.confirm') + `: ${ok}`, 'success');
  };



  const creatorCounts = {
    pending: workCounts.pending + levelSubCounts.pending,
    approved: workCounts.approved + levelSubCounts.approved,
    rejected: workCounts.rejected + levelSubCounts.rejected,
  };

  const getEntryTagNames = (entryItem: any): string[] => {
    const direct = Array.isArray(entryItem?.categoryTags) ? entryItem.categoryTags : [];
    const linked = Array.isArray(entryItem?.linkedLevel?.tagAssignments)
      ? entryItem.linkedLevel.tagAssignments.map((a: any) => a?.tag?.name).filter(Boolean)
      : [];
    return Array.from(new Set([...direct, ...linked]));
  };

  const creatorQueue = [
    ...pendingWorks.map((item) => ({ kind: 'work' as const, at: item.submittedAt, item })),
    ...pendingLevelSubs.map((item) => ({ kind: 'sub' as const, at: item.submittedAt, item })),
  ]
    .filter(({ item }) => {
      if (workTagTypeFilter === 'SLOP' && !item.isSlop) return false;
      if (workTagTypeFilter === 'LDM' && !item.isLdm) return false;
      if (workTagTypeFilter === 'DEMON_LIST' && !item.isDemonList && !item.placement && !item.linkedLevel?.placement) return false;
      if (workTagTypeFilter === 'VN' && !item.isVN && !item.linkedLevel?.isVN) return false;
      if (workTagTypeFilter === 'NON_VN' && (item.isVN || item.linkedLevel?.isVN)) return false;
      if (workTagTypeFilter === 'CHALLENGE' && !item.isChallenge && !item.linkedLevel?.isChallenge) return false;
      if (workTagTypeFilter === 'CLASSIC' && (item.mode || item.linkedLevel?.mode) !== 'CLASSIC') return false;
      if (workTagTypeFilter === 'PLATFORMER' && (item.mode || item.linkedLevel?.mode) !== 'PLATFORMER') return false;
      if (workCategoryTagFilter.length > 0) {
        const names = getEntryTagNames(item).map((n) => n.toLowerCase());
        if (!workCategoryTagFilter.every((wanted) => names.includes(wanted.toLowerCase()))) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const da = new Date(a.at || 0).getTime();
      const db = new Date(b.at || 0).getTime();
      return workSort === 'newest' ? db - da : da - db;
    });

  const renderSubmissionTags = (item: any) => {
    const tagNames = getEntryTagNames(item);
    const hasVN = Boolean(item.isVN || item.linkedLevel?.isVN);
    const hasChallenge = Boolean(item.isChallenge || item.linkedLevel?.isChallenge);
    const hasDemonList = Boolean(item.isDemonList || (!hasChallenge && (item.placement || item.linkedLevel?.placement)));
    const hasAny = Boolean(item.isSlop || item.isLdm || hasDemonList || hasVN || hasChallenge || tagNames.length > 0);
    if (!hasAny) return null;

    return (
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[10px] font-bold">
        {item.isSlop && (
          <span className="px-2 py-0.5 rounded font-black uppercase bg-[#0c0a09] text-red-500 border border-red-800">
            SLOP
          </span>
        )}
        {item.isLdm && (
          <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-500 border border-sky-500/25">
            LDM → Gốc #{item.ldmParentGdId || '?'}
          </span>
        )}
        {hasDemonList && (
          <span className="px-2 py-0.5 rounded bg-purple-500/15 text-purple-500 border border-purple-500/25">
            Demon List
          </span>
        )}
        {hasVN && (
          <span className="px-2 py-0.5 rounded bg-red-500/15 text-red-500 border border-red-500/25">
            🇻🇳 VN
          </span>
        )}
        {hasChallenge && (
          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/25">
            Challenge
          </span>
        )}
        {tagNames.map((tagName: string) => {
          const existingTag = levelTagsCatalog.find((tg: any) => tg.name.toLowerCase() === tagName.toLowerCase());
          const pickedColor = tagColorDrafts[tagName] || existingTag?.color || '#3b82f6';
          return (
            <span
              key={tagName}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-black uppercase"
              style={{ backgroundColor: '#0c0e14', borderColor: pickedColor, color: '#f8fafc' }}
            >
              {tagName}
              {!existingTag && item.status === 'PENDING' && (
                <input
                  type="color"
                  value={pickedColor}
                  onChange={(e) => setTagColorDrafts((prev) => ({ ...prev, [tagName]: e.target.value }))}
                  className="w-3.5 h-3.5 p-0 border-0 bg-transparent cursor-pointer"
                  title="Chọn màu cho tag mới này"
                />
              )}
            </span>
          );
        })}
      </div>
    );
  };

  const creatorDecisionCount = decisionCount(workDecisions) + decisionCount(levelSubDecisions);

  return (
    <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-bold ui-title">
            <div className="flex items-center gap-2">
              <span>{t('admin.creator_queue', { n: queueFilterTotal(creatorCounts, workFilter) })}</span>
              <button
                type="button"
                disabled={bulkConfirming || creatorDecisionCount === 0}
                onClick={confirmWorkReviews}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-40"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              >
                {t('common.confirm')}
                {creatorDecisionCount > 0 ? ` (${creatorDecisionCount})` : ''}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <QueueStatusFilters
                value={workFilter}
                counts={creatorCounts}
                onChange={(status) => {
                  setWorkFilter(status);
                  setLevelSubFilter(status);
                  setWorkPage(1);
                  setLevelSubPage(1);
                  setWorkDecisions({});
                  setLevelSubDecisions({});
                  fetchWorks(status, 1);
                  fetchLevelSubs(status, 1);
                }}
                t={t}
              />
              <button
                onClick={() => {
                  fetchWorks(workFilter, workPage);
                  fetchLevelSubs(workFilter, workPage);
                }}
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
                value={workQuery}
                onChange={(e) => setWorkQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl text-xs border focus:outline-none"
                style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
              />
            </div>
            {(() => {
              const activeCreatorFilters =
                (workSort !== 'newest' ? 1 : 0) +
                (workChallengeFilter !== 'ALL' ? 1 : 0) +
                (workTagTypeFilter !== 'ALL' ? 1 : 0) +
                workCategoryTagFilter.length;
              return (
                <button
                  type="button"
                  onClick={() => setIsCreatorFiltersOpen(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-bold border transition-all hover:opacity-90 cursor-pointer shrink-0"
                  style={{
                    backgroundColor: activeCreatorFilters > 0 ? 'var(--accent-bg)' : 'var(--bg-subtle)',
                    borderColor: activeCreatorFilters > 0 ? 'var(--accent)' : 'var(--border-ui)',
                    color: activeCreatorFilters > 0 ? 'var(--accent-text)' : 'var(--text-title)',
                  }}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Filters</span>
                  {activeCreatorFilters > 0 && (
                    <span
                      className="px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none"
                      style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                    >
                      {activeCreatorFilters}
                    </span>
                  )}
                </button>
              );
            })()}
          </div>

          {isCreatorFiltersOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in"
              onClick={() => setIsCreatorFiltersOpen(false)}
            >
              <div
                className="ui-card w-full max-w-md p-6 space-y-5 shadow-2xl relative max-h-[90vh] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setIsCreatorFiltersOpen(false)}
                  className="absolute top-4 right-4 p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <h2 className="text-lg font-black ui-title">Filters</h2>

                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[11px] font-bold uppercase ui-dim">Sắp xếp</label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'newest', label: 'Mới nhất' },
                        { id: 'oldest', label: 'Cũ nhất' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const val = opt.id as 'newest' | 'oldest';
                            setWorkSort(val);
                            fetchWorks(workFilter, workPage, workQuery, val, workChallengeFilter);
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                          style={
                            workSort === opt.id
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
                    <label className="text-[11px] font-bold uppercase ui-dim">Loại Challenge</label>
                    <div className="flex flex-wrap gap-2">
                      {[
                        { id: 'ALL', label: 'Tất cả' },
                        { id: 'CHALLENGE', label: 'Có tag Challenge' },
                        { id: 'NON_CHALLENGE', label: 'Không có Challenge' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const val = opt.id as 'ALL' | 'CHALLENGE' | 'NON_CHALLENGE';
                            setWorkChallengeFilter(val);
                            fetchWorks(workFilter, 1, workQuery, workSort, val);
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                          style={
                            workChallengeFilter === opt.id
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
                          onClick={() => setWorkTagTypeFilter(opt.id as any)}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer transition-all"
                          style={
                            workTagTypeFilter === opt.id
                              ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: 'var(--accent-fg)' }
                              : { backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-body)' }
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {levelTagsCatalog.length > 0 && (
                    <div className="space-y-2">
                      <label className="text-[11px] font-bold uppercase ui-dim">Category Tags</label>
                      <input
                        type="text"
                        placeholder="Tìm category tag..."
                        value={creatorTagQuery}
                        onChange={(e) => setCreatorTagQuery(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl text-xs border focus:outline-none"
                        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                      />
                      <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto pt-1">
                        {levelTagsCatalog
                          .filter((tg: any) => !creatorTagQuery.trim() || tg.name.toLowerCase().includes(creatorTagQuery.trim().toLowerCase()))
                          .map((tg: any) => {
                            const selected = workCategoryTagFilter.includes(tg.name);
                            return (
                              <button
                                key={tg.id || tg.name}
                                type="button"
                                onClick={() =>
                                  setWorkCategoryTagFilter((prev) =>
                                    prev.includes(tg.name) ? prev.filter((x) => x !== tg.name) : [...prev, tg.name]
                                  )
                                }
                                className="px-2 py-1 rounded text-[10px] font-black uppercase border cursor-pointer transition-all"
                                style={{
                                  backgroundColor: selected ? tg.color : '#0c0e14',
                                  borderColor: tg.color || 'var(--border-ui)',
                                  color: selected ? '#0b0c10' : '#f8fafc',
                                }}
                              >
                                {tg.name}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    onClick={() => {
                      setWorkSort('newest');
                      setWorkChallengeFilter('ALL');
                      setWorkTagTypeFilter('ALL');
                      setWorkCategoryTagFilter([]);
                      fetchWorks(workFilter, 1, workQuery, 'newest', 'ALL');
                    }}
                    className="text-xs font-bold ui-dim hover:opacity-100 cursor-pointer"
                  >
                    Đặt lại mặc định
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreatorFiltersOpen(false)}
                    className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    Áp dụng
                  </button>
                </div>
              </div>
            </div>
          )}

          {loadingWorks || loadingLevelSubs ? (
            <div className="p-8 text-center ui-dim text-xs">{t('admin.loading')}</div>
          ) : creatorQueue.length === 0 ? (
            <div className="ui-card p-8 text-center space-y-1">
              <div className="font-bold ui-title text-xs">{t('admin.queue_empty')}</div>
              <div className="text-[11px] ui-dim">{t('admin.creator_empty')}</div>
            </div>
          ) : (
            <div className="space-y-3">
              {creatorQueue.map((entry) => {
                if (entry.kind === 'work') {
                  const work = entry.item;
                  return (
                <div key={`work-${work.id}`} className="ui-card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center gap-2.5">
                      <Link href={`/profile/${work.user.username}`} className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs overflow-hidden shrink-0" style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-text)' }}>
                        {work.user.avatarUrl ? (
                          <img src={work.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          work.user.username[0]
                        )}
                      </Link>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link href={`/profile/${work.user.username}`} className="font-bold ui-title text-xs hover:underline" style={{ color: 'var(--accent)' }}>
                            {work.user.gdUsername || work.user.username}
                          </Link>
                          {work.user?.supporterUntil && new Date(work.user.supporterUntil) > new Date() && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0"
                              style={{ backgroundColor: 'rgba(236, 72, 153, 0.15)', color: '#ec4899', border: '1px solid rgba(236, 72, 153, 0.3)' }}
                              title="Supporter"
                            >
                              <Heart className="w-3 h-3 fill-pink-500 text-pink-500" /> Supporter
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] ui-dim">
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-violet-500/15 text-violet-500 border border-violet-500/25 mr-1.5">Tác phẩm</span>
                          {work.levelName || 'Untitled'} {work.gdLevelId ? `(ID: ${work.gdLevelId})` : ''}
                          {work.username ? ` · GD: ${work.username}` : ''}
                          {work.submittedAt ? ` · ${new Date(work.submittedAt).toLocaleString()}` : ''}
                        </div>
                        <div className="mt-1.5">
                          <GdLevelMeta
                            gdLevelId={work.gdLevelId}
                            linked={work.linkedLevel || {
                              name: work.levelName,
                              difficultyFace: work.difficultyFace,
                              ratingType: work.ratingType,
                              mode: work.mode,
                              isVN: work.isVN,
                              isChallenge: work.isChallenge,
                              placement: work.placement,
                              vnPlacement: work.vnPlacement,
                            }}
                          />
                        </div>
                        {renderSubmissionTags(work)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-1.5">
                        {work.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => openEditRequest('work', work)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border hover:opacity-80 cursor-pointer"
                            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                            title="Chỉnh sửa thông tin level của request trước khi duyệt"
                          >
                            <Pencil className="w-3 h-3" /> Sửa
                          </button>
                        )}
                        <ReviewStatusBadge status={work.status} t={t} />
                      </div>
                      <ReviewerLine item={work} t={t} />
                    </div>
                  </div>

                  <div className="space-y-2">
                    {work.videoUrl ? (
                      <MediaExpandEmbed
                        url={work.videoUrl}
                        label="Video"
                        expandLabel={t('admin.expand_media')}
                        collapseLabel={t('admin.collapse_media')}
                      />
                    ) : null}
                    {work.imageUrl && work.status === 'PENDING' ? (
                      <WorkImageEmbeds
                        imageUrl={work.imageUrl}
                        label="Ảnh"
                        expandLabel={t('admin.expand_media')}
                        collapseLabel={t('admin.collapse_media')}
                      />
                    ) : null}
                  </div>

                  {work.description && (
                    <div className="p-2.5 rounded-xl ui-subtle text-[11px] ui-dim">
                      <span className="font-semibold ui-title">Mô tả:</span> "{work.description}"
                    </div>
                  )}

                  {work.status === 'REJECTED' && work.rejectReason && (
                    <div className="p-2.5 rounded-xl text-[11px]" style={{ backgroundColor: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' }}>
                      <span className="font-semibold">{t('admin.reject')}:</span> {work.rejectReason}
                    </div>
                  )}
                  {work.status === 'APPROVED' && work.rejectReason && (
                    <div className="p-2.5 rounded-xl text-[11px] bg-emerald-500/10 text-emerald-500">
                      <span className="font-semibold">{t('admin.review_note')}:</span> {work.rejectReason}
                    </div>
                  )}

                  {work.status === 'APPROVED' && (work.badgeGranted || work.cpGranted) && (
                    <div className="p-2.5 rounded-xl text-[11px] ui-subtle ui-dim">
                      {work.badgeGranted ? <span>Badge: {work.badgeGranted}</span> : null}
                      {work.cpGranted ? <span>{work.badgeGranted ? ' · ' : ''}CP: {work.cpGranted}</span> : null}
                    </div>
                  )}

                  {work.status === 'PENDING' && (
                  <div className="pt-2 flex flex-col gap-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    {gdNamesEqual(work.username, work.user?.gdUsername) ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setBadgePickerWorkId(work.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border cursor-pointer"
                        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                      >
                        {t('admin.assign_badges')}
                        {(workReviewData[work.id]?.badgeIds || []).length > 0
                          ? ` (${(workReviewData[work.id]?.badgeIds || []).length})`
                          : ''}
                      </button>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {badgesList
                          .filter((b: any) => (workReviewData[work.id]?.badgeIds || []).includes(b.id))
                          .map((b: any) => (
                            <BadgeIcon
                              key={b.id}
                              icon={b.icon || 'Star'}
                              color={b.color}
                              glow={b.glowColor}
                              className="w-5 h-5"
                              title={b.name}
                            />
                          ))}
                      </div>
                      <input
                        type="number"
                        placeholder="CP (+)"
                        value={workReviewData[work.id]?.cpAwarded || ''}
                        onChange={(e) => setWorkReviewData({ ...workReviewData, [work.id]: { ...workReviewData[work.id], cpAwarded: e.target.value } })}
                        className="w-20 px-2 py-1.5 rounded-xl text-xs border focus:outline-none"
                        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                        title="Cộng CP thủ công (huy hiệu không cộng điểm)"
                      />
                    </div>
                    ) : (
                      <p className="text-[11px] ui-dim">GD username nộp không trùng profile — không trao huy hiệu / CP.</p>
                    )}
                    <input
                      type="text"
                      placeholder={t('admin.review_note_ph')}
                      value={workReviewData[work.id]?.rejectReason || ''}
                      onChange={(e) => setWorkReviewData({ ...workReviewData, [work.id]: { ...workReviewData[work.id], rejectReason: e.target.value } })}
                      className="w-full px-3 py-1.5 rounded-xl text-xs border focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                    />
                    <div className="flex justify-end">
                      <ReviewDecisionToggles
                        value={workDecisions[work.id] || null}
                        onChange={(v) => setWorkDecisions((prev) => setDecisionInMap(prev, work.id, v))}
                        t={t}
                        disabled={bulkConfirming}
                      />
                    </div>
                  </div>
                  )}
                </div>
                  );
                }
                const sub = entry.item;
                return (
                <div key={`sub-${sub.id}`} className="ui-card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center gap-2.5">
                      <Link href={`/profile/${sub.user?.username}`} className="w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs overflow-hidden shrink-0" style={{ backgroundColor: 'var(--accent-bg)', color: 'var(--accent-text)' }}>
                        {sub.user?.avatarUrl ? (
                          <img src={sub.user.avatarUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          sub.user?.username?.[0] || 'L'
                        )}
                      </Link>
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Link href={`/profile/${sub.user?.username}`} className="font-bold ui-title text-xs hover:underline" style={{ color: 'var(--accent)' }}>
                            {sub.user?.gdUsername || sub.user?.username}
                          </Link>
                          {sub.user?.supporterUntil && new Date(sub.user.supporterUntil) > new Date() && (
                            <span
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0"
                              style={{ backgroundColor: 'rgba(236, 72, 153, 0.15)', color: '#ec4899', border: '1px solid rgba(236, 72, 153, 0.3)' }}
                              title="Supporter"
                            >
                              <Heart className="w-3 h-3 fill-pink-500 text-pink-500" /> Supporter
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] ui-dim">
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-black bg-sky-500/15 text-sky-500 border border-sky-500/25 mr-1.5">Submit Level</span>
                          GD ID {sub.gdLevelId} · {sub.mode} {sub.placement ? `· #${sub.placement}` : '· Unranked'} {sub.isVN ? `· VN${sub.vnPlacement ? ` #${sub.vnPlacement}` : ''}` : ''}
                          {sub.isChallenge ? ' · Challenge' : ''}
                          {sub.submittedAt ? ` · ${new Date(sub.submittedAt).toLocaleString()}` : ''}
                        </div>
                        <div className="mt-1.5">
                          <GdLevelMeta
                            gdLevelId={sub.gdLevelId}
                            linked={{
                              difficultyFace: sub.difficultyFace,
                              ratingType: sub.ratingType,
                              mode: sub.mode,
                              isVN: sub.isVN,
                              isChallenge: sub.isChallenge,
                              placement: sub.placement,
                              vnPlacement: sub.vnPlacement,
                            }}
                          />
                        </div>
                        {renderSubmissionTags(sub)}
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <div className="flex items-center gap-1.5">
                        {sub.status === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => openEditRequest('sub', sub)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border hover:opacity-80 cursor-pointer"
                            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                            title="Chỉnh sửa thông tin level của request trước khi duyệt"
                          >
                            <Pencil className="w-3 h-3" /> Sửa
                          </button>
                        )}
                        <ReviewStatusBadge status={sub.status} t={t} />
                      </div>
                      <ReviewerLine item={sub} t={t} />
                    </div>
                  </div>
                  {sub.videoUrl ? (
                    <MediaExpandEmbed
                      url={sub.videoUrl}
                      label="Video"
                      expandLabel={t('admin.expand_media')}
                      collapseLabel={t('admin.collapse_media')}
                    />
                  ) : null}
                  {sub.status === 'REJECTED' && sub.rejectReason && (
                    <div className="p-2.5 rounded-xl text-[11px]" style={{ backgroundColor: 'var(--badge-red-bg)', color: 'var(--badge-red-text)' }}>
                      <span className="font-semibold">{t('admin.reject')}:</span> {sub.rejectReason}
                    </div>
                  )}
                  {sub.status === 'APPROVED' && sub.rejectReason && (
                    <div className="p-2.5 rounded-xl text-[11px] bg-emerald-500/10 text-emerald-500">
                      <span className="font-semibold">{t('admin.review_note')}:</span> {sub.rejectReason}
                    </div>
                  )}
                  {sub.status === 'PENDING' && (
                  <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <input
                      placeholder={t('admin.review_note_ph')}
                      value={rejectReason[sub.id] || ''}
                      onChange={(e) => setRejectReason({ ...rejectReason, [sub.id]: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-xl text-xs border focus:outline-none"
                      style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                    />
                    <ReviewDecisionToggles
                      value={levelSubDecisions[sub.id] || null}
                      onChange={(v) => setLevelSubDecisions((prev) => setDecisionInMap(prev, sub.id, v))}
                      t={t}
                      disabled={bulkConfirming}
                    />
                  </div>
                  )}
                </div>
                );
              })}
              <AdminListPager
                page={workPage}
                total={queueFilterTotal(creatorCounts, workFilter)}
                onPage={(p) => {
                  setWorkDecisions({});
                  setLevelSubDecisions({});
                  fetchWorks(workFilter, p);
                  fetchLevelSubs(workFilter, p);
                }}
                t={t}
              />
            </div>
          )}

          {tagSuggestions.length > 0 && (
            <div className="space-y-2.5 pt-4 border-t" style={{ borderColor: 'var(--border-ui)' }}>
              <div className="text-xs font-black ui-title uppercase tracking-wide">
                Gợi ý Category Tag chờ duyệt ({tagSuggestions.length})
              </div>
              <div className="space-y-2">
                {tagSuggestions.map((sug: any) => (
                  <div key={sug.id} className="ui-card p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-bold ui-title">
                        <Link href={`/levels/${sug.level?.gdLevelId}`} className="hover:underline" style={{ color: 'var(--accent)' }}>
                          {sug.level?.name || `Level ${sug.level?.gdLevelId}`}
                        </Link>
                        <span className="ui-dim font-normal"> · gợi ý bởi </span>
                        <span>{sug.user?.gdUsername || sug.user?.username}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(sug.tagNames || []).map((tagName: string) => {
                          const existingTag = levelTagsCatalog.find((t: any) => t.name.toLowerCase() === tagName.toLowerCase());
                          const pickedColor = tagColorDrafts[tagName] || existingTag?.color || '#3b82f6';
                          const suggestedGroup =
                            sug.tagGroups && typeof sug.tagGroups === 'object'
                              ? (sug.tagGroups[tagName] || sug.tagGroups[tagName.toLowerCase()])
                              : undefined;
                          const pickedGroup: 'GAMEPLAY' | 'STYLE' =
                            tagGroupDrafts[tagName] ||
                            (existingTag?.group === 'STYLE' || existingTag?.group === 'GAMEPLAY' ? existingTag.group : undefined) ||
                            (suggestedGroup === 'STYLE' || suggestedGroup === 'GAMEPLAY' ? suggestedGroup : 'GAMEPLAY');
                          return (
                            <span
                              key={tagName}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-black uppercase"
                              style={{ backgroundColor: '#0c0e14', borderColor: pickedColor, color: '#f8fafc' }}
                            >
                              {tagName}
                              {existingTag ? (
                                <span className="text-[9px] opacity-75 normal-case">
                                  ({existingTag.group === 'STYLE' ? 'Style' : existingTag.group === 'GAMEPLAY' ? 'Skill set' : existingTag.group})
                                </span>
                              ) : (
                                <>
                                  <select
                                    value={pickedGroup}
                                    onChange={(e) =>
                                      setTagGroupDrafts((prev) => ({
                                        ...prev,
                                        [tagName]: e.target.value === 'STYLE' ? 'STYLE' : 'GAMEPLAY',
                                      }))
                                    }
                                    className="bg-slate-900 text-[9px] font-bold px-1 py-0 rounded border border-slate-700 text-slate-200 cursor-pointer"
                                    title="Chọn loại tag mới"
                                  >
                                    <option value="GAMEPLAY">Skill set</option>
                                    <option value="STYLE">Style</option>
                                  </select>
                                  <input
                                    type="color"
                                    value={pickedColor}
                                    onChange={(e) => setTagColorDrafts((prev) => ({ ...prev, [tagName]: e.target.value }))}
                                    className="w-3.5 h-3.5 p-0 border-0 bg-transparent cursor-pointer"
                                    title="Chọn màu cho tag mới"
                                  />
                                </>
                              )}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={actionLoading === sug.id}
                        onClick={() => handleReviewTagSuggestion(sug.id, 'APPROVE')}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer disabled:opacity-50"
                      >
                        Duyệt
                      </button>
                      <button
                        type="button"
                        disabled={actionLoading === sug.id}
                        onClick={() => handleReviewTagSuggestion(sug.id, 'REJECT')}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-600 text-white hover:bg-red-500 cursor-pointer disabled:opacity-50"
                      >
                        Từ chối
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          <BadgePickerModal
            isOpen={!!badgePickerWorkId}
            onClose={() => setBadgePickerWorkId(null)}
            badges={badgesList}
            selectedIds={badgePickerWorkId ? (workReviewData[badgePickerWorkId]?.badgeIds || []) : []}
            onConfirm={(ids) => {
              if (badgePickerWorkId) {
                setWorkReviewData((prev) => ({
                  ...prev,
                  [badgePickerWorkId]: { ...prev[badgePickerWorkId], badgeIds: ids },
                }));
              }
              setBadgePickerWorkId(null);
            }}
          />

          {editingRequest && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
              <form
                onSubmit={saveEditRequest}
                className="w-full max-w-lg rounded-2xl border shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
                style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
              >
                <div className="flex items-center justify-between border-b pb-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  <div>
                    <h3 className="font-extrabold text-sm ui-title">
                      Chỉnh sửa thông tin Request ({editingRequest.kind === 'work' ? 'Tác phẩm' : 'Submit Level'})
                    </h3>
                    <p className="text-[11px] ui-dim">Lưu âm thầm vào request trước khi duyệt, không gửi thông báo cho người nộp.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRequest(null)}
                    className="p-1.5 rounded-lg border cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-bold ui-title">GD Level ID</label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={editForm.gdLevelId}
                        onChange={(e) => setEditForm({ ...editForm, gdLevelId: e.target.value })}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg ui-input font-mono"
                        placeholder="ID level..."
                      />
                      <button
                        type="button"
                        onClick={fetchEditGdInfo}
                        disabled={fetchingEditGd}
                        className="px-2.5 py-1.5 rounded-lg border font-bold cursor-pointer disabled:opacity-50"
                        style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                      >
                        {fetchingEditGd ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'GD'}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold ui-title">Mode</label>
                    <select
                      value={editForm.mode}
                      onChange={(e) => setEditForm({ ...editForm, mode: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                    >
                      <option value="CLASSIC">CLASSIC</option>
                      <option value="PLATFORMER">PLATFORMER</option>
                    </select>
                  </div>

                  {editingRequest.kind === 'work' && (
                    <>
                      <div className="space-y-1">
                        <label className="font-bold ui-title">Tên Level</label>
                        <input
                          type="text"
                          value={editForm.levelName}
                          onChange={(e) => setEditForm({ ...editForm, levelName: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="font-bold ui-title">Creator (GD Username)</label>
                        <input
                          type="text"
                          value={editForm.username}
                          onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                        />
                      </div>
                    </>
                  )}

                  <div className="space-y-1 sm:col-span-2">
                    <label className="font-bold ui-title">Video URL (YouTube)</label>
                    <input
                      type="text"
                      value={editForm.videoUrl}
                      onChange={(e) => setEditForm({ ...editForm, videoUrl: e.target.value })}
                      placeholder="https://youtube.com/..."
                      className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold ui-title">Tiến độ tối thiểu (%)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={editForm.minPercent}
                      onChange={(e) => setEditForm({ ...editForm, minPercent: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold ui-title">Placement (Top)</label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Để trống nếu Unranked"
                      value={editForm.placement}
                      onChange={(e) => setEditForm({ ...editForm, placement: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold ui-title">VN Placement</label>
                    <input
                      type="number"
                      min={1}
                      placeholder="Để trống nếu không có"
                      value={editForm.vnPlacement}
                      onChange={(e) => setEditForm({ ...editForm, vnPlacement: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-bold ui-title">Rating</label>
                    <select
                      value={editForm.ratingType}
                      onChange={(e) => setEditForm({ ...editForm, ratingType: e.target.value })}
                      className="w-full px-2.5 py-1.5 rounded-lg ui-input"
                    >
                      <option value="NONE">NONE</option>
                      <option value="RATE">RATE</option>
                      <option value="FEATURE">FEATURE</option>
                      <option value="EPIC">EPIC</option>
                      <option value="LEGENDARY">LEGENDARY</option>
                      <option value="MYTHIC">MYTHIC</option>
                    </select>
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <label className="font-bold ui-title flex items-center gap-2">
                      Độ khó (Face: {editForm.difficultyFace})
                      <DifficultyRatingIcon
                        difficultyFace={editForm.difficultyFace}
                        ratingType={editForm.ratingType}
                        className="w-6 h-6"
                      />
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={14}
                      value={editForm.difficultyFace}
                      onChange={(e) => setEditForm({ ...editForm, difficultyFace: Number(e.target.value) })}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-2 sm:col-span-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between">
                      <label className="font-bold ui-title">Tag hệ thống</label>
                      {!editForm.isLdm && !editForm.isDemonList && !editForm.isVN && !editForm.isChallenge && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-[#0c0a09] text-red-500 border border-red-800">
                          SLOP
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 font-bold ui-title cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.isLdm}
                          onChange={(e) => setEditForm({ ...editForm, isLdm: e.target.checked })}
                        />
                        LDM
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-bold ui-title cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.isDemonList}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setEditForm({
                              ...editForm,
                              isDemonList: next,
                              isChallenge: next ? false : editForm.isChallenge,
                            });
                          }}
                        />
                        Demon List
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-bold ui-title cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.isVN}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setEditForm({
                              ...editForm,
                              isVN: next,
                              isChallenge: next ? false : editForm.isChallenge,
                            });
                          }}
                        />
                        VN Level
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-bold ui-title cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editForm.isChallenge}
                          onChange={(e) => {
                            const next = e.target.checked;
                            setEditForm({
                              ...editForm,
                              isChallenge: next,
                              isDemonList: next ? false : editForm.isDemonList,
                              isVN: next ? false : editForm.isVN,
                              vnPlacement: next ? '' : editForm.vnPlacement,
                            });
                          }}
                        />
                        Challenge
                      </label>
                    </div>
                    {editForm.isLdm && (
                      <div className="space-y-1 pt-1">
                        <label className="font-bold text-sky-500">ID Level gốc (cho bản LDM)</label>
                        <input
                          type="number"
                          value={editForm.ldmParentGdId}
                          onChange={(e) => setEditForm({ ...editForm, ldmParentGdId: e.target.value })}
                          placeholder="VD: 10565740"
                          className="w-full px-2.5 py-1.5 rounded-lg ui-input font-mono"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 sm:col-span-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-bold ui-title">
                        Category Tags ({editForm.categoryTags.length}/{MAX_LEVEL_CATEGORY_TAGS})
                      </label>
                      <input
                        type="text"
                        value={editTagSearch}
                        onChange={(e) => setEditTagSearch(e.target.value)}
                        placeholder="Tìm tag..."
                        className="w-36 px-2 py-1 rounded-lg ui-input text-[11px]"
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={MAX_TAG_NAME_LENGTH}
                        value={editCustomTagInput}
                        onChange={(e) => setEditCustomTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const clean = sanitizeTagName(editCustomTagInput);
                            if (!clean) return;
                            if (!isValidTagName(clean)) {
                              showToast(`Tag tối đa ${MAX_TAG_NAME_LENGTH} ký tự.`, 'error');
                              return;
                            }
                            if (editForm.categoryTags.length >= MAX_LEVEL_CATEGORY_TAGS) {
                              showToast(`Tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag.`, 'error');
                              return;
                            }
                            if (!editForm.categoryTags.some((tg) => tg.toLowerCase() === clean.toLowerCase())) {
                              setEditForm((prev) => ({ ...prev, categoryTags: [...prev.categoryTags, clean] }));
                            }
                            setEditCustomTagInput('');
                          }
                        }}
                        placeholder={`Nhập tag mới (<= ${MAX_TAG_NAME_LENGTH} ký tự)...`}
                        className="flex-1 px-2.5 py-1.5 rounded-lg ui-input"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const clean = sanitizeTagName(editCustomTagInput);
                          if (!clean) return;
                          if (!isValidTagName(clean)) {
                            showToast(`Tag tối đa ${MAX_TAG_NAME_LENGTH} ký tự.`, 'error');
                            return;
                          }
                          if (editForm.categoryTags.length >= MAX_LEVEL_CATEGORY_TAGS) {
                            showToast(`Tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag.`, 'error');
                            return;
                          }
                          if (!editForm.categoryTags.some((tg) => tg.toLowerCase() === clean.toLowerCase())) {
                            setEditForm((prev) => ({ ...prev, categoryTags: [...prev.categoryTags, clean] }));
                          }
                          setEditCustomTagInput('');
                        }}
                        className="px-3 py-1.5 rounded-lg font-bold border ui-title cursor-pointer"
                        style={{ borderColor: 'var(--border-ui)', backgroundColor: 'var(--bg-subtle)' }}
                      >
                        Thêm
                      </button>
                    </div>
                    {editForm.categoryTags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {editForm.categoryTags.map((tagName) => (
                          <span
                            key={tagName}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-sky-500/15 text-sky-500 border border-sky-500/30"
                          >
                            {tagName}
                            <button
                              type="button"
                              onClick={() =>
                                setEditForm((prev) => ({
                                  ...prev,
                                  categoryTags: prev.categoryTags.filter((x) => x !== tagName),
                                }))
                              }
                              className="hover:text-red-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    {levelTagsCatalog.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                        {levelTagsCatalog
                          .filter((tg: any) => !editTagSearch.trim() || tg.name.toLowerCase().includes(editTagSearch.trim().toLowerCase()))
                          .map((tg: any) => {
                            const picked = editForm.categoryTags.some((s) => s.toLowerCase() === tg.name.toLowerCase());
                            return (
                              <button
                                key={tg.id || tg.name}
                                type="button"
                                onClick={() => {
                                  if (picked) {
                                    setEditForm((prev) => ({
                                      ...prev,
                                      categoryTags: prev.categoryTags.filter((s) => s.toLowerCase() !== tg.name.toLowerCase()),
                                    }));
                                  } else {
                                    if (editForm.categoryTags.length >= MAX_LEVEL_CATEGORY_TAGS) {
                                      showToast(`Tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag.`, 'error');
                                      return;
                                    }
                                    setEditForm((prev) => ({ ...prev, categoryTags: [...prev.categoryTags, tg.name] }));
                                  }
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-black uppercase border cursor-pointer transition-all"
                                style={{
                                  backgroundColor: picked ? tg.color : '#0c0e14',
                                  borderColor: tg.color || '#3b82f6',
                                  color: picked ? '#090a0f' : '#f8fafc',
                                }}
                              >
                                {tg.name}
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    onClick={() => setEditingRequest(null)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold border ui-dim cursor-pointer"
                    style={{ borderColor: 'var(--border-ui)' }}
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
                    style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
                  >
                    {savingEdit ? 'Đang lưu...' : 'Lưu request'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
  );
}
