'use client';

import React, { useEffect, useState } from 'react';
import { X, Flag, Goal, Layers, Search } from 'lucide-react';
import { useLanguage } from './LanguageContext';
import { DIFFICULTY_FILTER_OPTIONS, getDifficultyFaceUrl } from '@/lib/gdDifficulty';
import ColorToggle from './ColorToggle';

interface LevelFiltersModalProps {
  isOpen: boolean;
  onClose: () => void;
  filterModes: string[];
  setFilterModes: (next: string[]) => void;
  filterTiers: string[];
  setFilterTiers: (next: string[]) => void;
  filterFaces: number[];
  setFilterFaces: (next: number[]) => void;
  filterVN: boolean;
  setFilterVN: (next: boolean) => void;
  filterLdm?: boolean;
  setFilterLdm?: (next: boolean) => void;
  filterTagIds?: string[];
  setFilterTagIds?: (next: string[]) => void;
  filterChallenge?: boolean;
  setFilterChallenge?: (next: boolean) => void;
  filterUnranked?: boolean;
  setFilterUnranked?: (next: boolean) => void;
  showModeFilters?: boolean;
  showChallengeToggle?: boolean;
}

export default function LevelFiltersModal({
  isOpen,
  onClose,
  filterModes,
  setFilterModes,
  filterTiers,
  setFilterTiers,
  filterFaces,
  setFilterFaces,
  filterVN,
  setFilterVN,
  filterLdm = false,
  setFilterLdm,
  filterTagIds = [],
  setFilterTagIds,
  filterChallenge = false,
  setFilterChallenge,
  filterUnranked = false,
  setFilterUnranked,
  showModeFilters = true,
  showChallengeToggle = false,
}: LevelFiltersModalProps) {
  const { t } = useLanguage();
  const [availableTags, setAvailableTags] = useState<Array<{ id: string; name: string; color: string; group: string }>>([]);
  const [tagQuery, setTagQuery] = useState('');

  useEffect(() => {
    if (!isOpen || !setFilterTagIds || availableTags.length > 0) return;
    fetch('/api/level-tags')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && Array.isArray(data.tags)) {
          setAvailableTags(data.tags);
        }
      })
      .catch(() => {});
  }, [isOpen, setFilterTagIds, availableTags.length]);

  if (!isOpen) return null;

  const filteredCategoryTags = availableTags.filter((tag) =>
    !tagQuery.trim() || tag.name.toLowerCase().includes(tagQuery.trim().toLowerCase())
  );

  const toggle = <T,>(list: T[], value: T, setter: (next: T[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in" onClick={onClose}>
      <div className="ui-card w-full max-w-md p-6 space-y-6 shadow-2xl relative max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5"
        >
          <X className="w-5 h-5" />
        </button>
        <h2 className="text-xl font-black ui-title">{t('filters.title')}</h2>

        <div className="space-y-4">
          {showModeFilters && (
            <>
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">{t('filters.mode')}</label>
                <div className="flex flex-wrap gap-2">
                  {['CLASSIC', 'PLATFORMER'].map((m) => (
                    <ColorToggle
                      key={m}
                      pressed={filterModes.includes(m)}
                      onToggle={() => toggle(filterModes, m, setFilterModes)}
                    >
                      {m}
                    </ColorToggle>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase ui-dim">{t('filters.tier')}</label>
                <div className="flex flex-wrap gap-2">
                  {['MAIN', 'EXTENDED', 'LEGACY'].map((tierName) => (
                    <ColorToggle
                      key={tierName}
                      pressed={filterTiers.includes(tierName)}
                      onToggle={() => toggle(filterTiers, tierName, setFilterTiers)}
                    >
                      {t(`levelslist.${tierName.toLowerCase()}` as any)}
                    </ColorToggle>
                  ))}
                </div>
              </div>
            </>
          )}

          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase ui-dim">{t('filters.difficulty')}</label>
            <div className="flex flex-wrap gap-2">
              {DIFFICULTY_FILTER_OPTIONS.map((df) => (
                <ColorToggle
                  key={df.val}
                  pressed={filterFaces.includes(df.val)}
                  onToggle={() => toggle(filterFaces, df.val, setFilterFaces)}
                >
                  <img src={getDifficultyFaceUrl(df.val)} className="w-5 h-5 object-contain" alt="" />
                  {df.label}
                </ColorToggle>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase ui-dim">{t('filters.tags')}</label>
            <div className="flex flex-wrap gap-2">
              <ColorToggle pressed={filterVN} onToggle={() => setFilterVN(!filterVN)}>
                <Flag className="w-4 h-4 text-red-500" />
                {t('filters.vn_only')}
              </ColorToggle>
              {setFilterLdm && (
                <ColorToggle pressed={filterLdm} onToggle={() => setFilterLdm(!filterLdm)}>
                  <Layers className="w-4 h-4 text-sky-500" />
                  Có bản LDM
                </ColorToggle>
              )}
              {showChallengeToggle && setFilterChallenge && (
                <ColorToggle pressed={filterChallenge} onToggle={() => setFilterChallenge(!filterChallenge)}>
                  <Goal className="w-4 h-4" />
                  {t('filters.challenge')}
                </ColorToggle>
              )}
              {setFilterUnranked && (
                <ColorToggle pressed={filterUnranked} onToggle={() => setFilterUnranked(!filterUnranked)}>
                  Unranked Levels (có record)
                </ColorToggle>
              )}
            </div>
          </div>
          {setFilterTagIds && availableTags.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold uppercase ui-dim">
                  Category Tags {filterTagIds.length > 0 ? `(${filterTagIds.length})` : ''}
                </label>
                <div className="relative w-40">
                  <Search className="w-3 h-3 ui-dim absolute left-2 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={tagQuery}
                    onChange={(e) => setTagQuery(e.target.value)}
                    placeholder="Tìm tag..."
                    className="w-full pl-6 pr-2 py-1 rounded-lg text-[11px] ui-input"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-2 rounded-xl border" style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                {filteredCategoryTags.map((tag) => {
                  const selected = filterTagIds.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => toggle(filterTagIds, tag.id, setFilterTagIds)}
                      className="px-2 py-0.5 rounded text-[10px] font-black uppercase border transition-all cursor-pointer"
                      style={{
                        backgroundColor: selected ? tag.color : 'rgba(15, 17, 23, 0.85)',
                        borderColor: tag.color,
                        color: selected ? '#090a0f' : tag.color,
                      }}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-ui)]">
          <button
            onClick={() => {
              setFilterModes([]);
              setFilterTiers([]);
              setFilterFaces([]);
              setFilterVN(false);
              setFilterLdm?.(false);
              setFilterTagIds?.([]);
              setFilterChallenge?.(false);
              setFilterUnranked?.(false);
            }}
            className="flex-1 py-2.5 rounded-xl border text-xs font-bold transition-all ui-subtle hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 tsumiki-btn"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-ui)',
              color: 'var(--text-body)',
            }}
          >
            {t('filters.reset')}
          </button>
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer hover:opacity-90 active:scale-95 tsumiki-btn"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          >
            {t('filters.done')}
          </button>
        </div>
      </div>
    </div>
  );
}

