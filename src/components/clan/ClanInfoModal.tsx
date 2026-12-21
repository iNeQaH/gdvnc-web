'use client';

import React from 'react';
import { X, Shield, Flame, Users, Palette, HelpCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useLanguage } from '@/components/LanguageContext';

interface ClanInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ClanInfoModal({ isOpen, onClose }: ClanInfoModalProps) {
  const { language } = useLanguage();
  const isEn = language === 'en';

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border shadow-2xl space-y-6 p-6 sm:p-7 animate-in zoom-in-95 duration-200"
        style={{
          backgroundColor: 'var(--bg-card)',
          borderColor: 'var(--border-ui)',
        }}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b pb-4" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-amber-500/10 text-amber-500 border border-amber-500/20 shrink-0">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black ui-title">
                {isEn ? 'Clan System & Tier Guide' : 'Giới thiệu Hệ thống Clan & Cấp bậc Tier'}
              </h2>
              <p className="text-xs ui-dim mt-0.5">
                {isEn
                  ? 'Overview of Clan creation, Activity Points progression, and inactivity rules.'
                  : 'Tổng quan chức năng, cơ chế thăng hạng bằng Điểm hoạt động và quy tắc duy trì Clan.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl border ui-dim hover:text-white transition-colors cursor-pointer shrink-0"
            style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-ui)' }}
            aria-label="Đóng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section 1: Overview */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider ui-dim flex items-center gap-2">
            <HelpCircle className="w-3.5 h-3.5 text-sky-400" />
            <span>{isEn ? '1. What is a Clan?' : '1. Chức năng Clan là gì?'}</span>
          </h3>
          <div className="p-4 rounded-2xl border text-xs leading-relaxed ui-title bg-slate-50 dark:bg-black/20 border-slate-200 dark:border-white/10">
            {isEn
              ? 'Clan is a community team in GDVN where players gather, compete together, conquer level lists (Classic, Platformer, Challenge), accumulate Activity Points, and climb the GDVN Clan Leaderboard.'
              : 'Clan là đội nhóm cộng đồng người chơi GDVN, nơi các thành viên gắn kết, cùng nhau chinh phục danh sách màn chơi (Classic, Platformer, Challenge), tích lũy Điểm hoạt động và khẳng định vị thế trên Bảng Xếp Hạng Clan.'}
          </div>
        </div>

        {/* Section 2: Creation & Activity Points */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider ui-dim flex items-center gap-2">
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            <span>{isEn ? '2. Creation & Activity Points' : '2. Khởi tạo Clan & Điểm hoạt động'}</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl border space-y-1.5 bg-slate-50 dark:bg-black/20 border-slate-200 dark:border-white/10">
              <span className="text-[11px] font-bold text-amber-500 uppercase tracking-wider block">
                {isEn ? 'Free Creation' : 'Tạo Clan miễn phí'}
              </span>
              <p className="text-xs ui-dim leading-relaxed">
                {isEn
                  ? 'Any GD-verified member (not currently in a Clan) can create a Clan for free.'
                  : 'Bất kỳ thành viên nào đã xác minh tài khoản GD (GD Verified) đều có thể tạo Clan miễn phí.'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl border space-y-1.5 bg-slate-50 dark:bg-black/20 border-slate-200 dark:border-white/10">
              <span className="text-[11px] font-bold text-sky-500 uppercase tracking-wider block">
                {isEn ? '100 Members Default' : 'Mặc định 100 thành viên'}
              </span>
              <p className="text-xs ui-dim leading-relaxed">
                {isEn
                  ? 'Every newly created Clan starts with a 100-member capacity regardless of Tier.'
                  : 'Mỗi Clan khi tạo mặc định có sức chứa tối đa 100 thành viên, không bị giới hạn theo Tier.'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl border space-y-1.5 bg-slate-50 dark:bg-black/20 border-slate-200 dark:border-white/10">
              <span className="text-[11px] font-bold text-emerald-500 uppercase tracking-wider block">
                {isEn ? 'Weekly Activity' : 'Điểm hoạt động tuần'}
              </span>
              <p className="text-xs ui-dim leading-relaxed">
                {isEn
                  ? '+1 Star, +1 Moon, +10 Demon. Clan weekly score = sum of Top 5 members, accumulated into Total Activity.'
                  : '+1 Star, +1 Moon, +10 Demon. Điểm tuần của Clan = tổng Top 5 thành viên, được cộng dồn vào Điểm tích lũy.'}
              </p>
            </div>
          </div>
        </div>

        {/* Section 3: Tier System & Benefits */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider ui-dim flex items-center gap-2">
            <Palette className="w-3.5 h-3.5 text-purple-400" />
            <span>{isEn ? '3. Tier Ranks & Visual Perks' : '3. Cấp bậc Tier theo Điểm hoạt động'}</span>
          </h3>

          <div className="space-y-3">
            {/* Tier 1 */}
            <div className="p-4 rounded-2xl border bg-amber-500/5 border-amber-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider bg-amber-500/15 text-amber-500 border border-amber-500/30">
                  Tier 1 (0 - 499 Điểm)
                </span>
                <span className="text-xs font-bold text-amber-500 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>{isEn ? '100 members' : '100 thành viên'}</span>
                </span>
              </div>
              <ul className="text-xs ui-dim space-y-1 pl-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>{isEn ? 'Solid Color Clan Tag customization.' : 'Tùy chỉnh màu Tag Clan dạng đơn sắc (Solid Color).'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>{isEn ? 'Clan profile page, victor showcase, member roster & 100-member capacity.' : 'Trang hồ sơ Clan riêng, bảng vinh danh Top thành tích và sức chứa 100 thành viên.'}</span>
                </li>
              </ul>
            </div>

            {/* Tier 2 */}
            <div className="p-4 rounded-2xl border bg-sky-500/5 border-sky-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider bg-sky-500/15 text-sky-400 border border-sky-500/30">
                  Tier 2 (500 - 1,999 Điểm)
                </span>
                <span className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>{isEn ? '100 members' : '100 thành viên'}</span>
                </span>
              </div>
              <ul className="text-xs ui-dim space-y-1 pl-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>{isEn ? 'Unlock 2-color Gradient Clan Tag with custom rotation angle.' : 'Mở khóa dải màu Gradient 2 màu và góc xoay tùy chỉnh cho Tag Clan.'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span>{isEn ? 'Customizable Clan Page Theme Color & Theme Gradient.' : 'Tùy biến màu chủ đạo và Theme Gradient riêng cho trang Clan.'}</span>
                </li>
              </ul>
            </div>

            {/* Tier 3 */}
            <div className="p-4 rounded-2xl border bg-purple-500/5 border-purple-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider bg-purple-500/15 text-purple-400 border border-purple-500/30">
                  Tier 3 (2,000 - 4,999 Điểm)
                </span>
                <span className="text-xs font-bold text-purple-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>{isEn ? '100 members' : '100 thành viên'}</span>
                </span>
              </div>
              <ul className="text-xs ui-dim space-y-1 pl-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span>{isEn ? 'Rotating Conic Glow border effect with adjustable opacity (10% - 100%).' : 'Mở khóa hiệu ứng hào quang phát sáng xoay (Glow Conic) cho viền thẻ Clan kèm thanh trượt độ mờ (10% - 100%).'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span>{isEn ? 'Unlock full UI Themes (iNeQaH, Cozy, Christmas, RGB, Mono, ???) with special Clan card wrapper.' : 'Mở khóa giao diện Theme đặc biệt (iNeQaH, Ấm cúng, Giáng sinh, RGB, Mono, ???) kèm khung nút bọc nổi bật ngoài danh sách Clan.'}</span>
                </li>
              </ul>
            </div>

            {/* Tier 4 */}
            <div className="p-4 rounded-2xl border bg-rose-500/5 border-rose-500/30 space-y-2">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-0.5 rounded-md text-[11px] font-black uppercase tracking-wider bg-rose-500/15 text-rose-400 border border-rose-500/30">
                  Tier 4 (Từ 5,000 Điểm trở lên)
                </span>
                <span className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  <span>{isEn ? '100 members' : '100 thành viên'}</span>
                </span>
              </div>
              <ul className="text-xs ui-dim space-y-1 pl-1">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{isEn ? 'Special Animated Shimmer & Mythic Glow frame on Clan Card.' : 'Khung thẻ Clan phát sáng đặc biệt (Animated Mythic Glow + Gradient lấp lánh).'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{isEn ? 'Exclusive Mythic Tier 4 Badge.' : 'Huy hiệu Tối thượng Mythic Clan Tier 4.'}</span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Section 4: Inactivity Freeze & Deletion */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-rose-500 dark:text-rose-400 flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span>{isEn ? '4. Clan Maintenance & Inactivity Rules' : '4. Quy tắc Duy trì & Đóng băng Clan'}</span>
          </h3>

          <div className="p-4 rounded-2xl border bg-rose-500/5 border-rose-500/25 space-y-3">
            <p className="text-xs ui-dim leading-relaxed">
              {isEn
                ? 'Clans must stay active by earning weekly Activity Points (by syncing Stars, Moons, or Demons on member profiles).'
                : 'Clan cần duy trì hoạt động hàng tuần thông qua Điểm hoạt động của các thành viên (tự động cập nhật khi thành viên vào xem trang cá nhân của mình).'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl border space-y-1 bg-black/10 dark:bg-black/30 border-rose-500/20">
                <span className="font-bold text-sky-400 block text-[11px] uppercase tracking-wider">
                  {isEn ? '3 Weeks 0 Points → Frozen' : '0 điểm 3 tuần liên tiếp → Đóng băng'}
                </span>
                <p className="text-[11px] ui-dim leading-relaxed">
                  {isEn
                    ? 'If a Clan has 0 activity points for 3 consecutive weeks, it is frozen and new players cannot join. Earning > 0 points before week 6 automatically unfreezes it.'
                    : 'Nếu Clan có 0 điểm hoạt động trong 3 tuần liên tiếp, Clan sẽ bị đóng băng (không thể tham gia thêm). Nếu cày có điểm trở lại trước tuần thứ 6, Clan sẽ tự động mở băng.'}
                </p>
              </div>

              <div className="p-3 rounded-xl border space-y-1 bg-black/10 dark:bg-black/30 border-rose-500/20">
                <span className="font-bold text-rose-400 block text-[11px] uppercase tracking-wider">
                  {isEn ? '6 Weeks 0 Points → Deleted' : '0 điểm 6 tuần liên tiếp → Huỷ Clan'}
                </span>
                <p className="text-[11px] ui-dim leading-relaxed">
                  {isEn
                    ? 'If a Clan remains at 0 activity points for 6 consecutive weeks, it is permanently deleted from the list and all members lose that Clan.'
                    : 'Nếu tiếp tục 0 điểm hoạt động đủ 6 tuần liên tiếp, Clan sẽ bị huỷ và xoá khỏi danh sách; toàn bộ thành viên sẽ mất Clan đó.'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ui-title hover:bg-black/5 dark:hover:bg-white/5"
            style={{ borderColor: 'var(--border-ui)' }}
          >
            {isEn ? 'Close' : 'Đã hiểu'}
          </button>
        </div>
      </div>
    </div>
  );
}
