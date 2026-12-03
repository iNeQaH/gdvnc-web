import React, { useState, useEffect, useRef } from 'react';
import { X, Check, Loader2, Tag, Image as ImageIcon, RefreshCw } from 'lucide-react';
import { useLanguage } from './LanguageContext';
import { useToast } from './GlobalToast';
import { DifficultyRatingIcon } from '@/components/DifficultyRatingIcon';
import ColorToggle from './ColorToggle';
import { uploadImagesToUt } from '@/lib/localUploadClient';
import { mapDifficultyFace, mapRatingType } from '@/lib/gdDifficulty';
import { isValidTagName, MAX_LEVEL_CATEGORY_TAGS, MAX_TAG_NAME_LENGTH, sanitizeTagName } from '@/lib/levelTagsCatalog';

interface LevelFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  initialData?: any; // If null, means Add new
  embedded?: boolean;
  submitUrl?: string;
  extraPayload?: Record<string, any>;
  title?: string;
  creatorSubmit?: boolean;
  editSource?: 'featured' | 'classic' | 'demonlist' | 'pemonlist' | 'challenge' | 'vn' | null;
}

export default function LevelFormModal({ isOpen, onClose, onSaved, initialData, embedded, submitUrl, extraPayload, title, creatorSubmit, editSource }: LevelFormModalProps) {
  const { t } = useLanguage();
  const { showToast } = useToast();
  
  const [form, setForm] = useState({
    gdLevelId: '',
    name: '',
    creatorName: '',
    description: '',
    videoUrl: '',
    minPercent: '100',
    placement: '',
    vnPlacement: '',
    classicRank: '',
    mode: 'CLASSIC',
    isVN: false,
    isChallenge: false,
    isDemonList: false,
    isLdm: false,
    ldmParentGdId: '',
    categoryTags: [] as string[],
    difficultyFace: 10,
    ratingType: 'NONE' as 'NONE' | 'RATE' | 'FEATURE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC'
  });
  const [saving, setSaving] = useState(false);
  const [fetchingLevel, setFetchingLevel] = useState(false);
  const fetchSeq = useRef(0);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [catalogTags, setCatalogTags] = useState<Array<{ id: string; name: string; color: string; group: string }>>([]);
  const [customTagInput, setCustomTagInput] = useState('');
  const [tagSearch, setTagSearch] = useState('');
  const [workDesc, setWorkDesc] = useState('');
  const [workImageUrls, setWorkImageUrls] = useState<string[]>([]);
  const [fetchedLevelName, setFetchedLevelName] = useState('');
  const [imageError, setImageError] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [hasFetchedGd, setHasFetchedGd] = useState(false);
  const [fetchedRatingType, setFetchedRatingType] = useState<'NONE' | 'RATE' | 'FEATURE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC'>('NONE');

  const fetchGdLevel = async (id: string, isInitialEdit = false) => {
    if (!id || !/^\d+$/.test(id)) return;
    const seq = ++fetchSeq.current;
    setFetchingLevel(true);
    try {
      const res = await fetch(`/api/gd/level/${id}`);
      const data = await res.json();
      if (seq !== fetchSeq.current) return;
      if (data.success && data.level) {
        setFetchedLevelName(String(data.level.name || ''));
        const fetchedFace = (data.level.difficultyFace && data.level.difficultyFace > 0)
          ? data.level.difficultyFace
          : (mapDifficultyFace(data.level) || 10);
        const fetchedRating = (data.level.ratingType && data.level.ratingType !== 'NONE')
          ? data.level.ratingType
          : (mapRatingType(data.level) || 'NONE');

        setHasFetchedGd(true);
        setFetchedRatingType(fetchedRating as any);

        setForm((prev) => {
          if (prev.gdLevelId.trim() !== id) return prev;
          const nextName = String(data.level.name || '').trim();
          const nextCreator = String(data.level.creatorName || '').trim();
          const nextDesc = typeof data.level.description === 'string' ? data.level.description : '';
          const hasCustomName = isInitialEdit && prev.name && !/^unknown$/i.test(prev.name);
          const hasCustomCreator = isInitialEdit && prev.creatorName && !/^unknown$/i.test(prev.creatorName);
          const keepExistingDesc = isInitialEdit && Boolean(prev.description && prev.description.trim());
          return {
            ...prev,
            name: hasCustomName ? prev.name : (nextName || prev.name),
            creatorName: hasCustomCreator ? prev.creatorName : (nextCreator || prev.creatorName),
            description: keepExistingDesc ? prev.description : nextDesc,
            difficultyFace: fetchedFace,
            ratingType: fetchedRating,
            mode: data.level.isPlatformer ? 'PLATFORMER' : (prev.mode || 'CLASSIC'),
          };
        });
      }
    } catch {
      // Keep manual values if GD lookup fails
    } finally {
      if (seq === fetchSeq.current) setFetchingLevel(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      fetchSeq.current++;
      setFetchingLevel(false);
      return;
    }

    if (initialData) {
      const gdId = initialData.gdLevelId?.toString() || '';
      const mappedFace = mapDifficultyFace(initialData);
      const initialFace = (initialData.difficultyFace && initialData.difficultyFace > 0)
        ? initialData.difficultyFace
        : (mappedFace || mapDifficultyFace(initialData.difficulty) || 10);
      const mappedRating = mapRatingType(initialData);
      const initialRating = mappedRating !== 'NONE'
        ? mappedRating
        : (initialData.ratingType || 'NONE');

      setHasFetchedGd(true);
      setFetchedRatingType(initialRating as any);

      setForm({
        gdLevelId: gdId,
        name: initialData.name || '',
        creatorName: initialData.creatorName || '',
        description: initialData.description || '',
        videoUrl: initialData.videoUrl || (initialData.youtubeId ? `https://youtube.com/watch?v=${initialData.youtubeId}` : ''),
        minPercent: initialData.minPercent?.toString() || '100',
        placement: initialData.placement?.toString() || '',
        vnPlacement: initialData.vnPlacement?.toString() || '',
        classicRank: initialData.classicRank?.toString() || '',
        mode: initialData.mode || 'CLASSIC',
        isVN: initialData.isVN || false,
        isChallenge: initialData.isChallenge || false,
        isDemonList: Boolean(initialData.placement),
        isLdm: false,
        ldmParentGdId: '',
        categoryTags: Array.isArray(initialData.categoryTags) ? initialData.categoryTags.map((t: any) => typeof t === 'string' ? t : t.name).filter(Boolean) : [],
        difficultyFace: initialFace,
        ratingType: initialRating,
      });
      setFetchedLevelName(initialData.name || '');
      if (gdId && /^\d+$/.test(gdId)) {
        void fetchGdLevel(gdId, true);
      }
    } else {
      setHasFetchedGd(false);
      setFetchedRatingType('NONE');
      setForm({
        gdLevelId: '',
        name: '',
        creatorName: '',
        description: '',
        videoUrl: '',
        minPercent: '100',
        placement: '',
        vnPlacement: '',
        classicRank: '',
        mode: 'CLASSIC',
        isVN: false,
        isChallenge: false,
        isDemonList: false,
        isLdm: false,
        ldmParentGdId: '',
        categoryTags: [],
        difficultyFace: 10,
        ratingType: 'NONE',
      });
      setWorkDesc('');
      setWorkImageUrls([]);
      setFetchedLevelName('');
      setImageError('');
    }
  }, [isOpen, initialData]);

  useEffect(() => {
    if (!isOpen) return;
    const id = form.gdLevelId.trim();
    if (!id || !/^\d+$/.test(id)) {
      setFetchedLevelName('');
      return;
    }
    // Skip auto-debounce fetch if initialEdit fetch has already been triggered for the same ID
    if (initialData && String(initialData.gdLevelId) === id && fetchSeq.current > 0) {
      return;
    }

    const timer = setTimeout(() => {
      void fetchGdLevel(id, false);
    }, 1000);

    return () => clearTimeout(timer);
  }, [form.gdLevelId, isOpen, initialData]);

  useEffect(() => {
    if (!isOpen || catalogTags.length > 0) return;
    fetch('/api/level-tags')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.tags)) setCatalogTags(data.tags);
      })
      .catch(() => {});
  }, [isOpen, catalogTags.length]);

  if (!isOpen) return null;

  const isSlopActive = creatorSubmit && !form.isLdm && !form.isDemonList && !form.isVN && !form.isChallenge;

  const addCustomCategoryTag = () => {
    const clean = sanitizeTagName(customTagInput);
    if (!clean) return;
    if (!isValidTagName(clean)) {
      showToast(`Tag tối đa ${MAX_TAG_NAME_LENGTH} ký tự (chữ, số, khoảng trắng, - + . / & ' ! ?).`, 'error');
      return;
    }
    if (form.categoryTags.length >= MAX_LEVEL_CATEGORY_TAGS) {
      showToast(`Tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag category / level.`, 'error');
      return;
    }
    if (form.categoryTags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      showToast('Tag này đã được chọn.', 'error');
      return;
    }
    setForm((prev) => ({ ...prev, categoryTags: [...prev.categoryTags, clean] }));
    setCustomTagInput('');
  };

  const cycleDifficulty = (delta: number) => {
    const sequence = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
    const idx = sequence.indexOf(form.difficultyFace);
    const current = idx >= 0 ? idx : 0;
    const next = Math.min(sequence.length - 1, Math.max(0, current + delta));
    setForm({ ...form, difficultyFace: sequence[next] });
  };

  const cycleRating = () => {
    const sequence: Array<'NONE' | 'RATE' | 'FEATURE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC'> = [
      'NONE',
      'RATE',
      'FEATURE',
      'EPIC',
      'LEGENDARY',
      'MYTHIC',
    ];
    const idx = sequence.indexOf(form.ratingType);
    setForm({ ...form, ratingType: sequence[(idx + 1) % sequence.length] });
  };

  const handleCreatorImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setImageError('');
    const room = 3 - workImageUrls.length;
    if (room <= 0) {
      setImageError('Tối đa 3 ảnh minh họa.');
      return;
    }
    const incoming = files.slice(0, room);
    if (incoming.find((file) => file.size > 16 * 1024 * 1024)) {
      setImageError('Mỗi ảnh tối đa 16MB.');
      return;
    }
    setUploadingImages(true);
    try {
      const urls = await uploadImagesToUt(incoming);
      setWorkImageUrls((prev) => [...prev, ...urls].slice(0, 3));
    } catch (err: any) {
      setImageError(err?.message || 'Không tải được ảnh lên UploadThing.');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleSave = async () => {
    if (!creatorSubmit && !form.gdLevelId) {
      showToast(t('admin.need_level_id'), 'error');
      return;
    }
    if (creatorSubmit && !form.gdLevelId.trim() && !workDesc.trim()) {
      showToast(t('submit.creator_need_content'), 'error');
      return;
    }

    const finalRatingType = creatorSubmit
      ? ((hasFetchedGd && form.ratingType === fetchedRatingType) ? form.ratingType : 'NONE')
      : form.ratingType;

    if (creatorSubmit && form.isLdm && (!form.ldmParentGdId.trim() || !/^\d+$/.test(form.ldmParentGdId.trim()))) {
      showToast('Vui lòng nhập ID Level gốc hợp lệ cho bản LDM.', 'error');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(submitUrl || '/api/admin/levels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(extraPayload || {}),
          ...form,
          isSlop: isSlopActive,
          ratingType: finalRatingType,
          ...(creatorSubmit
            ? {
                description: workDesc.trim(),
                imageUrls: [],
                levelName: form.name.trim() || fetchedLevelName || workDesc.trim().slice(0, 80),
                creatorName: form.creatorName.trim() || undefined,
              }
            : {}),
          ...(initialData?.id ? { id: initialData.id } : {}),
        })
      });
      const data = await res.json();
      if (data.success) {
        showToast(
          extraPayload?.type === 'LEVEL' || extraPayload?.type === 'CREATOR'
            ? t('submit.level_ok')
            : t('admin.add_ok', { name: data.level?.name || 'Level' }),
          'success'
        );
        onSaved();
        onClose();
      } else {
        showToast(data.error, 'error');
      }
    } catch (e) {
      showToast(t('common.network_error'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const formBody = (
    <>
      <div
        className={embedded ? 'w-full rounded-3xl border p-6 space-y-5' : 'w-full max-w-md rounded-3xl border shadow-2xl overflow-hidden p-6 space-y-5'}
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
      >
        <div className="flex items-center justify-between pb-3 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
          <h2 className="font-extrabold text-lg ui-title flex items-center gap-2">
            {title || (initialData ? t('editor.save') + ' Level' : t('admin.add_update'))}
          </h2>
          {!embedded && (
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl border hover:opacity-80 transition-colors"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
          >
            <X className="w-4 h-4" />
          </button>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex gap-4 items-center">
            {/* Difficulty + Rating cycler */}
            <div className="relative shrink-0 flex flex-col items-center gap-2">
              <div
                className="w-16 h-16 relative cursor-pointer"
                onClick={cycleRating}
                title="Click để đổi Rating (Feature, Epic...)"
              >
                {fetchingLevel && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center rounded-full bg-black/40">
                    <Loader2 className="w-6 h-6 animate-spin text-white" />
                  </div>
                )}
                <DifficultyRatingIcon
                  difficultyFace={form.difficultyFace}
                  ratingType={form.ratingType}
                  className="h-full w-full"
                />
              </div>
              
              <div className="flex items-center gap-2 bg-[var(--bg-subtle)] border border-[var(--border-ui)] rounded-lg p-1">
                <button 
                  onClick={() => cycleDifficulty(-1)}
                  className="px-2 font-black hover:bg-[var(--accent)] hover:text-[color:var(--accent-fg)] rounded"
                >-</button>
                <span className="text-[10px] font-bold min-w-4 text-center">{form.difficultyFace}</span>
                <button 
                  onClick={() => cycleDifficulty(1)}
                  className="px-2 font-black hover:bg-[var(--accent)] hover:text-[color:var(--accent-fg)] rounded"
                >+</button>
              </div>
            </div>

            <div className="flex-1 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold uppercase ui-dim flex items-center gap-1.5">
                    Level ID
                    {fetchingLevel && <Loader2 className="w-3 h-3 animate-spin text-[var(--accent)]" />}
                  </label>
                  {form.gdLevelId.trim() !== '' && (
                    <button
                      type="button"
                      onClick={() => void fetchGdLevel(form.gdLevelId.trim(), false)}
                      disabled={fetchingLevel}
                      className="text-[10px] font-bold text-[var(--accent)] hover:underline flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      title="Tải lại thông tin độ khó & rating từ máy chủ GD"
                    >
                      <RefreshCw className={`w-3 h-3 ${fetchingLevel ? 'animate-spin' : ''}`} />
                      <span>Fetch GD</span>
                    </button>
                  )}
                </div>
                <input 
                  type="number" 
                  value={form.gdLevelId}
                  onChange={e => setForm({...form, gdLevelId: e.target.value})}
                  className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  placeholder="VD: 10565740"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase ui-dim">{t('admin.level_name')}</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    setForm({ ...form, name: e.target.value });
                    setFetchedLevelName(e.target.value);
                  }}
                  className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  placeholder={t('admin.level_name_ph')}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase ui-dim">{t('admin.creator_name')}</label>
                <input
                  type="text"
                  value={form.creatorName}
                  onChange={(e) => setForm({ ...form, creatorName: e.target.value })}
                  className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  placeholder={t('admin.creator_name_ph')}
                />
              </div>

              {!creatorSubmit && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase ui-dim">Mô tả (Description)</label>
                  <textarea
                    rows={2}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full ui-input px-3 py-2 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-[var(--accent)] resize-y"
                    placeholder="Mô tả level từ GD..."
                  />
                </div>
              )}

              <div className="flex items-center justify-between p-2 rounded-xl border ui-subtle">
                <span className="text-[11px] font-bold uppercase ui-title">{t('filters.tags')}</span>
                <button
                  type="button"
                  onClick={() => setTagsOpen(true)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer"
                  style={{ borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
                >
                  <Tag className="w-3.5 h-3.5" />
                  {t('tags.button')}
                </button>
              </div>
              {(isSlopActive || form.isLdm || form.isDemonList || form.isVN || form.isChallenge || form.categoryTags.length > 0) && (
                <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                  {isSlopActive && (
                    <span className="px-2 py-0.5 rounded font-black uppercase bg-[#0c0a09] text-red-500 border border-red-800">
                      SLOP
                    </span>
                  )}
                  {form.isLdm && <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-500 border border-sky-500/25">LDM</span>}
                  {form.isDemonList && <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-500 border border-purple-500/25">Demon List</span>}
                  {form.isVN && <span className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-500 border border-red-500/20">VN</span>}
                  {form.isChallenge && <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 border border-amber-500/25">Challenge</span>}
                  {form.categoryTags.map((tagName) => (
                    <span key={tagName} className="px-1.5 py-0.5 rounded bg-black/20 border border-white/15 ui-title">
                      {tagName}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Rank Fields Ordering Logic */}
            {(() => {
              if (creatorSubmit) {
                const fields: React.ReactNode[] = [];
                if (form.isLdm) {
                  fields.push(
                    <div key="ldm-parent" className="space-y-1.5 col-span-2">
                      <label className="text-[11px] font-bold uppercase text-sky-500">ID Level gốc (cho bản LDM)</label>
                      <input
                        type="number"
                        value={form.ldmParentGdId}
                        onChange={(e) => setForm({ ...form, ldmParentGdId: e.target.value })}
                        className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold font-mono"
                        placeholder="VD: 10565740"
                      />
                    </div>
                  );
                } else if (form.isChallenge) {
                  fields.push(
                    <div key="challenge-rank" className="space-y-1.5">
                      <label className="text-[11px] font-bold uppercase text-amber-500">Hạng Challenge</label>
                      <input
                        type="number"
                        value={form.placement}
                        onChange={(e) => setForm({ ...form, placement: e.target.value })}
                        className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold"
                      />
                    </div>
                  );
                } else {
                  if (form.isDemonList) {
                    fields.push(
                      <div key="demon-top" className="space-y-1.5">
                        <label className="text-[11px] font-bold uppercase text-purple-500">Top list</label>
                        <input
                          type="number"
                          value={form.placement}
                          onChange={(e) => setForm({ ...form, placement: e.target.value })}
                          className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold"
                        />
                      </div>
                    );
                  }
                  if (form.isVN) {
                    fields.push(
                      <div key="vn-rank" className="space-y-1.5">
                        <label className="text-[11px] font-bold uppercase text-red-500">Hạng VN (Featured List)</label>
                        <input
                          type="number"
                          value={form.vnPlacement}
                          onChange={(e) => setForm({ ...form, vnPlacement: e.target.value })}
                          className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold"
                        />
                      </div>
                    );
                  }
                }
                return fields;
              }

              const vnField = form.isVN && !form.isChallenge && (
                <div key="vn" className="space-y-1.5">
                  <label className={`text-[11px] font-bold uppercase ${editSource === 'featured' || editSource === 'vn' ? 'text-[var(--accent)]' : 'ui-dim'}`}>
                    {editSource === 'featured' ? t('admin.featured_rank_label') : t('admin.vn_placement')}
                  </label>
                  <input 
                    type="number" 
                    value={form.vnPlacement}
                    onChange={e => setForm({...form, vnPlacement: e.target.value})}
                    className={`w-full ui-input px-3 py-2 rounded-xl text-xs font-bold ${editSource === 'featured' || editSource === 'vn' ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : ''}`}
                    autoFocus={editSource === 'featured' || editSource === 'vn'}
                  />
                </div>
              );

              const classicField = form.mode === 'CLASSIC' && !form.isChallenge && (
                <div key="classic" className="space-y-1.5">
                  <label className={`text-[11px] font-bold uppercase ${editSource === 'classic' ? 'text-[var(--accent)]' : 'ui-dim'}`}>
                    {t('admin.classic_rank_label')}
                  </label>
                  <input 
                    type="number" 
                    value={form.classicRank}
                    onChange={e => setForm({...form, classicRank: e.target.value})}
                    className={`w-full ui-input px-3 py-2 rounded-xl text-xs font-bold ${editSource === 'classic' ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : ''}`}
                    autoFocus={editSource === 'classic'}
                  />
                </div>
              );

              const placementField = (
                <div key="placement" className="space-y-1.5">
                  <label className={`text-[11px] font-bold uppercase ${['demonlist', 'pemonlist', 'challenge'].includes(editSource as string) ? 'text-[var(--accent)]' : 'ui-dim'}`}>
                    {editSource === 'demonlist' ? t('admin.demonlist_rank_label') : editSource === 'pemonlist' ? t('admin.pemonlist_rank_label') : editSource === 'challenge' ? t('admin.challenge_rank_label') : 'Top'}
                  </label>
                  <input 
                    type="number" 
                    value={form.placement}
                    onChange={e => setForm({...form, placement: e.target.value})}
                    className={`w-full ui-input px-3 py-2 rounded-xl text-xs font-bold ${['demonlist', 'pemonlist', 'challenge'].includes(editSource as string) ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : ''}`}
                    autoFocus={['demonlist', 'pemonlist', 'challenge'].includes(editSource as string)}
                  />
                </div>
              );

              const fields = [];
              if (editSource === 'featured' || editSource === 'vn') {
                if (vnField) fields.push(vnField);
                fields.push(placementField);
                if (classicField) fields.push(classicField);
              } else if (editSource === 'classic') {
                if (classicField) fields.push(classicField);
                fields.push(placementField);
                if (vnField) fields.push(vnField);
              } else {
                fields.push(placementField);
                if (vnField) fields.push(vnField);
                if (classicField) fields.push(classicField);
              }

              return fields;
            })()}

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase ui-dim">{t('admin.min_percent')}</label>
              <input 
                type="number" 
                value={form.minPercent}
                onChange={e => setForm({...form, minPercent: e.target.value})}
                className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold"
                placeholder={t('admin.min_percent_ph')}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase ui-dim">Link Video Showcase</label>
            <input 
              type="text" 
              value={form.videoUrl}
              onChange={e => setForm({...form, videoUrl: e.target.value})}
              className="w-full ui-input px-3 py-2 rounded-xl text-xs font-bold"
              placeholder="https://youtu.be/..."
            />
          </div>

          {creatorSubmit && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold uppercase ui-dim">{t('submit.staff_note')}</label>
              <textarea
                rows={3}
                value={workDesc}
                onChange={(e) => setWorkDesc(e.target.value)}
                placeholder={t('submit.staff_note_ph')}
                className="w-full ui-input px-3 py-2 rounded-xl text-xs resize-none"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-bold uppercase ui-dim">{t('admin.list_type')}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setForm({...form, mode: 'CLASSIC'})}
                className={`py-2 text-xs font-bold rounded-xl border transition-colors ${form.mode === 'CLASSIC' ? 'bg-[var(--accent)] text-[color:var(--accent-fg)] border-[var(--accent)]' : 'bg-[var(--bg-subtle)] border-[var(--border-ui)]'}`}
              >Classic</button>
              <button
                onClick={() => setForm({...form, mode: 'PLATFORMER'})}
                className={`py-2 text-xs font-bold rounded-xl border transition-colors ${form.mode === 'PLATFORMER' ? 'bg-[var(--accent)] text-[color:var(--accent-fg)] border-[var(--accent)]' : 'bg-[var(--bg-subtle)] border-[var(--border-ui)]'}`}
              >Platformer</button>
            </div>
          </div>

        </div>

        <div className="pt-3 border-t flex items-center justify-end gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
          {!embedded && (
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)', color: 'var(--text-title)' }}
          >
            {t('common.cancel')}
          </button>
          )}
          <button
            onClick={handleSave}
            disabled={saving || uploadingImages}
            className="px-4 py-2 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50" style={{ backgroundColor: "var(--accent)" }}
          >
            <Check className="w-3.5 h-3.5" />
            {saving ? t('common.saving') : (extraPayload?.type === 'LEVEL' || extraPayload?.type === 'CREATOR' ? t('submit.btn_level') : t('common.save'))}
          </button>
        </div>
      </div>
      {tagsOpen && (
        <div
          className="fixed inset-0 z-[100001] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTagsOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
            style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold ui-title">{t('tags.title')}</h3>
              <button type="button" onClick={() => setTagsOpen(false)} className="p-1.5 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase ui-dim">Tag hệ thống</div>
              <div className="flex flex-wrap gap-2">
                {creatorSubmit && (
                  <ColorToggle
                    pressed={form.isLdm}
                    onToggle={() =>
                      setForm((prev) => ({
                        ...prev,
                        isLdm: !prev.isLdm,
                      }))
                    }
                  >
                    LDM
                  </ColorToggle>
                )}
                {creatorSubmit && (
                  <ColorToggle
                    pressed={form.isDemonList}
                    onToggle={() =>
                      setForm((prev) => {
                        const next = !prev.isDemonList;
                        return {
                          ...prev,
                          isDemonList: next,
                          isChallenge: next ? false : prev.isChallenge,
                        };
                      })
                    }
                  >
                    Demon List
                  </ColorToggle>
                )}
                <ColorToggle
                  pressed={form.isVN}
                  onToggle={() =>
                    setForm((prev) => {
                      const next = !prev.isVN;
                      return {
                        ...prev,
                        isVN: next,
                        isChallenge: next ? false : prev.isChallenge,
                      };
                    })
                  }
                >
                  VN
                </ColorToggle>
                <ColorToggle
                  pressed={form.isChallenge}
                  onToggle={() =>
                    setForm((prev) => {
                      const next = !prev.isChallenge;
                      return {
                        ...prev,
                        isChallenge: next,
                        isDemonList: next ? false : prev.isDemonList,
                        isVN: next ? false : prev.isVN,
                        vnPlacement: next ? '' : prev.vnPlacement,
                      };
                    })
                  }
                >
                  Challenge
                </ColorToggle>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase ui-dim">
                  Category Tags ({form.categoryTags.length}/{MAX_LEVEL_CATEGORY_TAGS})
                </span>
                <input
                  type="text"
                  value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)}
                  placeholder="Tìm tag..."
                  className="w-32 px-2 py-1 rounded text-[11px] ui-input"
                />
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  maxLength={MAX_TAG_NAME_LENGTH}
                  value={customTagInput}
                  onChange={(e) => setCustomTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCustomCategoryTag();
                    }
                  }}
                  placeholder={`Tự điền tag mới (<= ${MAX_TAG_NAME_LENGTH} ký tự)...`}
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs ui-input"
                />
                <button
                  type="button"
                  onClick={addCustomCategoryTag}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold border ui-title cursor-pointer"
                  style={{ borderColor: 'var(--border-ui)', backgroundColor: 'var(--bg-subtle)' }}
                >
                  Thêm
                </button>
              </div>

              {form.categoryTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {form.categoryTags.map((tagName) => (
                    <span
                      key={tagName}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-black uppercase bg-sky-500/15 text-sky-500 border border-sky-500/30"
                    >
                      {tagName}
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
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

              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                {catalogTags
                  .filter((tag) => !tagSearch.trim() || tag.name.toLowerCase().includes(tagSearch.trim().toLowerCase()))
                  .map((tag) => {
                    const picked = form.categoryTags.some((s) => s.toLowerCase() === tag.name.toLowerCase());
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        onClick={() => {
                          if (picked) {
                            setForm((prev) => ({
                              ...prev,
                              categoryTags: prev.categoryTags.filter((s) => s.toLowerCase() !== tag.name.toLowerCase()),
                            }));
                          } else {
                            if (form.categoryTags.length >= MAX_LEVEL_CATEGORY_TAGS) {
                              showToast(`Tối đa ${MAX_LEVEL_CATEGORY_TAGS} tag category.`, 'error');
                              return;
                            }
                            setForm((prev) => ({ ...prev, categoryTags: [...prev.categoryTags, tag.name] }));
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

            <button
              type="button"
              onClick={() => setTagsOpen(false)}
              className="w-full py-2 rounded-xl text-xs font-bold text-[color:var(--accent-fg)]"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t('filters.done')}
            </button>
          </div>
        </div>
      )}
    </>
  );

  if (embedded) return (
    <>
      {formBody}
    </>
  );

  return (
    <div className="fixed inset-0 z-[100000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150">
      {formBody}
    </div>
  );
}
