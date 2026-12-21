'use client';

import React, { useState } from 'react';
import { X, Shield, Sparkles, Flame, AlertCircle, Loader2 } from 'lucide-react';
import { useToast } from '@/components/GlobalToast';

interface CreateClanModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (clan: any) => void;
  isGdVerified?: boolean;
}

export default function CreateClanModal({
  isOpen,
  onClose,
  onCreated,
  isGdVerified = false,
}: CreateClanModalProps) {
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleTagChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    setTag(val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isGdVerified) {
      setError('Chỉ tài khoản đã xác minh Geometry Dash (GD Verified) mới có thể tạo Clan.');
      return;
    }
    if (!name.trim() || name.trim().length < 2) {
      setError('Tên Clan phải từ 2 đến 40 ký tự.');
      return;
    }
    if (!tag.trim() || tag.trim().length < 2 || tag.trim().length > 4) {
      setError('Tag Clan phải từ 2 đến 4 ký tự chữ hoặc số.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/clans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          tag: tag.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Tạo Clan thất bại.');
        return;
      }

      showToast('Đã tạo Clan thành công!', 'success');
      if (data.user) {
        try {
          const current = JSON.parse(localStorage.getItem('gdvnc_user') || '{}');
          const updated = { ...current, ...data.user };
          localStorage.setItem('gdvnc_user', JSON.stringify(updated));
          window.dispatchEvent(new Event('gdvnc_user_update'));
        } catch {}
      }
      onCreated(data.clan);
      onClose();
    } catch {
      setError('Lỗi kết nối máy chủ.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-md rounded-2xl border shadow-2xl flex flex-col max-h-[90vh] overflow-hidden"
        style={{ backgroundColor: 'var(--bg-card)', borderColor: 'var(--border-ui)' }}
      >
        {/* Header */}
        <div
          className="px-6 py-4 border-b flex items-center justify-between"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold ui-title">Tạo Clan mới</h2>
              <p className="text-xs ui-dim">Miễn phí • Mặc định 100 thành viên</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg ui-dim hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl text-xs font-medium flex items-center gap-2 border border-red-500/20 bg-red-500/10 text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!isGdVerified && (
            <div className="p-3 rounded-xl text-xs font-medium flex items-center gap-2 border border-amber-500/30 bg-amber-500/10 text-amber-500">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Bạn cần xác minh tài khoản Geometry Dash (GD Verified) trước khi tạo Clan.</span>
            </div>
          )}

          {/* Name & Tag */}
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">Tên Clan *</label>
              <input
                type="text"
                required
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nhập tên Clan"
                className="w-full px-3 py-2 rounded-xl text-xs ui-input"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-bold ui-title">Tag viết tắt *</label>
              <input
                type="text"
                required
                maxLength={4}
                value={tag}
                onChange={handleTagChange}
                placeholder="Nhập tag (2-4 ký tự)"
                className="w-full px-3 py-2 rounded-xl text-xs font-mono font-bold uppercase ui-input"
              />
              <span className="text-[10px] ui-dim">Từ 2 đến 4 ký tự chữ hoặc số</span>
            </div>
          </div>

          {/* Tag Preview */}
          {tag && (
            <div
              className="p-3 rounded-xl border flex items-center justify-between"
              style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
            >
              <span className="text-[11px] ui-dim">Xem trước hiển thị:</span>
              <span className="text-sm font-bold">
                <span className="text-amber-400 font-black mr-1.5 font-mono">[{tag}]</span>
                <span className="ui-title">{name || 'Clan Name'}</span>
              </span>
            </div>
          )}

          <div
            className="p-3 rounded-xl border text-xs ui-dim space-y-1.5"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="flex items-center gap-1.5 font-semibold ui-title">
              <Flame className="w-3.5 h-3.5 text-amber-500" />
              <span>Quy tắc duy trì bằng Điểm hoạt động:</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              • Sức chứa mặc định <strong>100 thành viên</strong> ngay khi tạo (Tier 1).<br />
              • Tích lũy Điểm hoạt động để thăng hạng Tier 2 (500), Tier 3 (2,000), Tier 4 (5,000).<br />
              • Nếu <strong>0 điểm hoạt động trong 3 tuần liên tiếp</strong>, Clan sẽ bị <strong>đóng băng</strong> (không thể gia nhập). Sau <strong>6 tuần</strong> liên tiếp 0 điểm, Clan sẽ bị huỷ và xoá khỏi danh sách.
            </p>
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t flex justify-end gap-2" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 rounded-xl text-xs font-bold ui-dim border hover:opacity-80 transition-opacity cursor-pointer"
              style={{ borderColor: 'var(--border-ui)' }}
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={loading || !isGdVerified}
              className="px-5 py-2 rounded-xl text-xs font-bold text-[color:var(--accent-fg)] flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-md"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {loading ? 'Đang tạo...' : 'Tạo Clan'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
