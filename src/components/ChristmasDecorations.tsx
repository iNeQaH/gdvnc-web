'use client';

import React, { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useTheme, ThemeType } from './ThemeProvider';

interface Particle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  phase: number;
  alpha: number;
  layer: 0 | 1 | 2;
}

/**
 * Seasonal decorations overlay:
 * - Default ('sky'): Outdoor snowy night/day with thick animated snowfall, fairy lights,
 *   decorated Christmas tree, gifts, reindeer, and snowy cabin grounded cleanly in snowbanks.
 * - Indoor ('sakura'): Warm indoor wood aesthetic with glowing fairy lights, floating hearth
 *   sparkles, and indoor tree + gifts.
 */
export function ChristmasDecorations({
  themeOverride,
  modeOverride,
}: {
  themeOverride?: ThemeType;
  modeOverride?: 'light' | 'dark';
} = {}) {
  const { theme: globalTheme, resolvedMode: globalMode } = useTheme();
  const pathname = usePathname();
  const isMapPage = pathname === '/map';
  const theme = themeOverride || globalTheme;
  const resolvedMode = modeOverride || globalMode;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isOutdoor = theme === 'sky';
  const isIndoor = theme === 'sakura';
  const active = isOutdoor || isIndoor;
  const isDark = resolvedMode === 'dark';

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const createParticle = (initialY?: number): Particle => {
      if (isIndoor) {
        return {
          x: Math.random() * width,
          y: initialY ?? height + 8,
          r: 1.2 + Math.random() * 2.2,
          vy: -(12 + Math.random() * 18),
          vx: -6 + Math.random() * 12,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.25 + Math.random() * 0.45,
          layer: Math.random() > 0.5 ? 1 : 0,
        };
      }
      const roll = Math.random();
      const layer: 0 | 1 | 2 = roll < 0.45 ? 0 : roll < 0.82 ? 1 : 2;
      const r = layer === 0 ? 1.1 + Math.random() * 1.1 : layer === 1 ? 2.0 + Math.random() * 1.4 : 3.2 + Math.random() * 1.8;
      const vy = layer === 0 ? 24 + Math.random() * 20 : layer === 1 ? 45 + Math.random() * 26 : 68 + Math.random() * 34;
      const vx = layer === 0 ? 6 + Math.random() * 10 : layer === 1 ? 10 + Math.random() * 14 : 14 + Math.random() * 18;
      const alpha = layer === 0 ? 0.38 + Math.random() * 0.28 : layer === 1 ? 0.55 + Math.random() * 0.3 : 0.65 + Math.random() * 0.3;
      return {
        x: Math.random() * width,
        y: initialY ?? -10,
        r,
        vy,
        vx,
        phase: Math.random() * Math.PI * 2,
        alpha,
        layer,
      };
    };

    const count = isIndoor ? (width < 640 ? 18 : 30) : width < 640 ? 68 : 120;
    const particles: Particle[] = Array.from({ length: count }, () =>
      createParticle(Math.random() * height)
    );

    let rafId = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        p.y += p.vy * dt;
        p.x += (p.vx + Math.sin(t * (0.8 + p.layer * 0.25) + p.phase) * (isIndoor ? 10 : 18)) * dt;

        if (isIndoor) {
          if (p.y < -10) {
            p.y = height + 8;
            p.x = Math.random() * width;
          }
        } else if (p.y > height + 10) {
          p.y = -10;
          p.x = Math.random() * width;
        }
        if (p.x > width + 10) p.x = -10;
        if (p.x < -10) p.x = width + 10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);

        if (isIndoor) {
          ctx.fillStyle = isDark
            ? `rgba(251, 191, 36, ${p.alpha})`
            : `rgba(217, 119, 6, ${p.alpha * 0.7})`;
          ctx.fill();
        } else if (isDark) {
          if (p.layer === 2) {
            const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2);
            g.addColorStop(0, `rgba(255, 255, 255, ${p.alpha})`);
            g.addColorStop(0.5, `rgba(219, 234, 254, ${p.alpha * 0.45})`);
            g.addColorStop(1, 'rgba(219, 234, 254, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r * 2, 0, Math.PI * 2);
            ctx.fill();
            continue;
          }
          ctx.fillStyle =
            p.layer === 0
              ? `rgba(191, 219, 254, ${p.alpha})`
              : `rgba(255, 255, 255, ${p.alpha})`;
          ctx.fill();
        } else {
          ctx.fillStyle =
            p.layer === 0
              ? `rgba(147, 197, 253, ${Math.min(0.6, p.alpha)})`
              : `rgba(255, 255, 255, ${Math.min(0.92, p.alpha + 0.12)})`;
          ctx.fill();
          ctx.strokeStyle = 'rgba(148, 197, 235, 0.42)';
          ctx.lineWidth = 0.75;
          ctx.stroke();
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active, isIndoor, isDark]);

  if (!active) return null;

  return (
    <>
      {/* Animated snowfall / hearth particles strictly in background layer behind all UI */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none select-none -z-10"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none overflow-hidden select-none z-[35]"
      >

      {/* Top fairy lights */}
      <div className="absolute top-0 left-0 md:left-64 right-0 h-9 opacity-90">
        <svg
          viewBox="0 0 1200 44"
          preserveAspectRatio="none"
          className="w-full h-9"
        >
          <path
            d="M0,4 Q150,24 300,6 T600,6 T900,6 T1200,4"
            fill="none"
            stroke={isIndoor ? (isDark ? '#784e32' : '#9a6847') : (isDark ? '#284a7a' : '#4a76a8')}
            strokeWidth="2.2"
          />
          {[70, 150, 230, 350, 450, 540, 660, 750, 840, 960, 1050, 1130].map((cx, idx) => {
            const cy = idx % 3 === 1 ? 15 : 11;
            const duration = (2.8 + (idx % 4) * 0.45).toFixed(2);
            const delay = (-idx * 0.65).toFixed(2);
            return (
              <g key={cx}>
                <rect x={cx - 2} y={cy - 4} width="4" height="4" rx="1" fill="#374151" />
                <circle
                  cx={cx}
                  cy={cy + 3}
                  r="4.2"
                  className={isIndoor ? 'gdvn-xmas-bulb gdvn-xmas-bulb-warm' : 'gdvn-xmas-bulb'}
                  style={{
                    animationDuration: `${duration}s`,
                    animationDelay: `${delay}s`,
                  }}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {!isMapPage && (isOutdoor ? (
        <>
          {/* Bottom-left outdoor cluster: grounded cleanly inside 260x145 viewBox */}
          <div className="hidden sm:block absolute bottom-0 left-3 md:left-[16.75rem] w-48 md:w-56 opacity-95">
            <svg viewBox="0 0 260 145" preserveAspectRatio="xMinYMax meet" className="w-full h-auto block">
              {/* Back snow ridge */}
              <path
                d="M6,145 Q6,120 40,115 Q100,106 165,115 Q225,112 254,132 L254,145 Z"
                fill={isDark ? '#1a3254' : '#e2eef8'}
              />

              {/* Christmas Tree (trunk rooted cleanly into snow at y=124) */}
              <rect x="52" y="96" width="12" height="28" rx="2" fill="#7c4a2d" />
              <polygon points="58,20 24,62 92,62" fill="#15803d" />
              <polygon points="58,40 17,82 99,82" fill="#166534" />
              <polygon points="58,59 10,105 106,105" fill="#14532d" />
              <path d="M58,20 L46,35 Q58,38 70,35 Z" fill="#f8fafc" opacity="0.92" />
              <path d="M41,62 Q58,66 75,62 L81,69 Q58,72 35,69 Z" fill="#f8fafc" opacity="0.5" />
              <polygon
                points="58,6 61.5,14 70,14 63,19.5 65.5,27 58,22.5 50.5,27 53,19.5 46,14 54.5,14"
                fill="#fbbf24"
                style={{ filter: isDark ? 'drop-shadow(0 0 6px rgba(251,191,36,0.9))' : 'drop-shadow(0 1px 2px rgba(217,119,6,0.45))' }}
              />
              <circle cx="50" cy="49" r="3.2" fill="#ef4444" />
              <circle cx="67" cy="53" r="3.2" fill="#fbbf24" />
              <circle cx="40" cy="75" r="3.4" fill="#38bdf8" />
              <circle cx="62" cy="73" r="3.4" fill="#ef4444" />
              <circle cx="76" cy="91" r="3.4" fill="#fbbf24" />
              <circle cx="38" cy="93" r="3.4" fill="#f43f5e" />

              {/* Gift boxes sitting firmly at y=122 */}
              <g transform="translate(88, 97)">
                <rect x="0" y="5" width="23" height="20" rx="2" fill="#dc2626" />
                <rect x="9.5" y="5" width="4" height="20" fill="#fbbf24" />
                <rect x="0" y="13" width="23" height="4" fill="#fbbf24" />
                <path d="M11.5,5 C7.5,0 4.5,3 8.5,5 M11.5,5 C15.5,0 18.5,3 14.5,5" fill="none" stroke="#fbbf24" strokeWidth="2" />
              </g>
              <g transform="translate(114, 105)">
                <rect x="0" y="4" width="17" height="14" rx="2" fill="#16a34a" />
                <rect x="7" y="4" width="3" height="14" fill="#ef4444" />
                <rect x="0" y="9.5" width="17" height="3" fill="#ef4444" />
              </g>

              {/* Reindeer with hooves planted into snow at y=126 */}
              <g transform="translate(150, 81)">
                <line x1="12" y1="26" x2="10" y2="45" stroke="#854d27" strokeWidth="3.2" strokeLinecap="round" />
                <line x1="20" y1="26" x2="22" y2="45" stroke="#854d27" strokeWidth="3.2" strokeLinecap="round" />
                <line x1="36" y1="26" x2="34" y2="45" stroke="#854d27" strokeWidth="3.2" strokeLinecap="round" />
                <line x1="42" y1="26" x2="45" y2="45" stroke="#854d27" strokeWidth="3.2" strokeLinecap="round" />
                <ellipse cx="28" cy="22" rx="19" ry="10.5" fill="#9a5b32" />
                <circle cx="9" cy="18" r="3" fill="#e7d3be" />
                <path d="M39,18 L47,6 L56,9 L51,22 Z" fill="#9a5b32" />
                <ellipse cx="52" cy="9" rx="9.5" ry="6.5" fill="#a66439" />
                <rect x="37" y="13" width="11" height="4.5" rx="2" fill="#dc2626" />
                <path d="M40,17 L35,25 L41,25 Z" fill="#dc2626" />
                <path d="M46,4 L41,-6 M43,-1 L38,-2 M44,-4 L47,-8" stroke="#5c361d" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                <path d="M51,3 L54,-7 M53,-2 L58,-4 M52,-5 L49,-9" stroke="#5c361d" strokeWidth="2.2" strokeLinecap="round" fill="none" />
                <circle cx="52" cy="7.5" r="1.3" fill="#1e293b" />
                <circle
                  cx="61.5"
                  cy="9.5"
                  r="2.6"
                  fill="#ef4444"
                  style={{ filter: isDark ? 'drop-shadow(0 0 5px #ef4444)' : undefined }}
                />
              </g>

              {/* Foreground snowbank overlapping bases smoothly inside viewBox */}
              <path
                d="M2,145 C18,123 65,116 115,121 C160,126 210,118 256,145 Z"
                fill={isDark ? '#24416b' : '#ffffff'}
                stroke={isDark ? '#3a6094' : '#bfd6ec'}
                strokeWidth="1.2"
              />
            </svg>
          </div>

          {/* Bottom-right outdoor cluster: Cozy cabin, pine tree & gift grounded inside 260x145 */}
          <div className="hidden md:block absolute bottom-0 right-3 w-48 lg:w-56 opacity-95">
            <svg viewBox="0 0 260 145" preserveAspectRatio="xMaxYMax meet" className="w-full h-auto block">
              {/* Back snow ridge */}
              <path
                d="M6,145 Q28,118 90,114 Q165,110 230,120 Q248,125 254,145 Z"
                fill={isDark ? '#1a3254' : '#e2eef8'}
              />

              {/* Small Pine Tree rooted cleanly at y=122 */}
              <rect x="37" y="98" width="9" height="24" rx="1.5" fill="#7c4a2d" />
              <polygon points="41.5,46 19,76 64,76" fill="#15803d" />
              <polygon points="41.5,62 12,102 71,102" fill="#14532d" />
              <circle cx="37" cy="68" r="2.5" fill="#fbbf24" />
              <circle cx="48" cy="84" r="2.5" fill="#ef4444" />

              {/* Chimney & rising smoke */}
              <rect x="172" y="36" width="15" height="28" rx="2" fill="#7f1d1d" />
              <circle cx="179" cy="26" r="4.5" fill="#e2e8f0" opacity="0.5" className="gdvn-xmas-smoke" />
              <circle cx="185" cy="16" r="5.5" fill="#e2e8f0" opacity="0.35" className="gdvn-xmas-smoke" style={{ animationDelay: '0.8s' }} />

              {/* Cozy Wooden House seated cleanly down to y=126 */}
              <rect x="98" y="66" width="96" height="60" rx="3" fill={isDark ? '#6b3e26' : '#9c5a37'} />
              <polygon points="88,68 146,28 204,68" fill="#b91c1c" />
              <path
                d="M84,68 L146,24 L208,68 Q198,75 188,69 Q172,75 158,68 L146,34 L134,68 Q118,75 104,69 Q94,75 84,68 Z"
                fill="#f8fafc"
                stroke="#cbd5e1"
                strokeWidth="1"
              />

              {/* Warm Glowing Windows */}
              <rect
                x="110"
                y="79"
                width="20"
                height="20"
                rx="2"
                fill="#fde047"
                stroke="#451a03"
                strokeWidth="2"
                style={{ filter: isDark ? 'drop-shadow(0 0 8px rgba(250,204,21,0.75))' : undefined }}
              />
              <line x1="120" y1="79" x2="120" y2="99" stroke="#451a03" strokeWidth="1.5" />
              <line x1="110" y1="89" x2="130" y2="89" stroke="#451a03" strokeWidth="1.5" />

              <rect
                x="162"
                y="79"
                width="20"
                height="20"
                rx="2"
                fill="#fde047"
                stroke="#451a03"
                strokeWidth="2"
                style={{ filter: isDark ? 'drop-shadow(0 0 8px rgba(250,204,21,0.75))' : undefined }}
              />
              <line x1="172" y1="79" x2="172" y2="99" stroke="#451a03" strokeWidth="1.5" />
              <line x1="162" y1="89" x2="182" y2="89" stroke="#451a03" strokeWidth="1.5" />

              {/* Door + Wreath */}
              <rect x="137" y="85" width="18" height="39" rx="2" fill="#991b1b" stroke="#451a03" strokeWidth="1.5" />
              <circle cx="146" cy="97" r="5" fill="none" stroke="#16a34a" strokeWidth="2.5" />
              <circle cx="146" cy="93" r="1.4" fill="#ef4444" />
              <circle cx="152" cy="105" r="1.5" fill="#fbbf24" />

              {/* Gift beside house seated inside mound at y=124 */}
              <g transform="translate(200, 102)">
                <rect x="0" y="4" width="19" height="17" rx="2" fill="#0284c7" />
                <rect x="8" y="4" width="3.5" height="17" fill="#fde047" />
                <rect x="0" y="10.5" width="19" height="3.5" fill="#fde047" />
              </g>

              {/* Foreground snowbank overlapping cabin & tree bases smoothly */}
              <path
                d="M4,145 C42,118 96,122 146,123 C198,124 235,118 256,145 Z"
                fill={isDark ? '#24416b' : '#ffffff'}
                stroke={isDark ? '#3a6094' : '#bfd6ec'}
                strokeWidth="1.2"
              />
            </svg>
          </div>
        </>
      ) : (
        /* Indoor Cozy Wood Corner Decor: Warm Christmas tree + gifts on wooden floor rug */
        <div className="hidden md:block absolute bottom-0 right-4 w-36 lg:w-44 opacity-90">
          <svg viewBox="0 0 180 128" preserveAspectRatio="xMaxYMax meet" className="w-full h-auto block">
            {/* Warm woven indoor rug */}
            <ellipse cx="95" cy="119" rx="76" ry="9" fill={isDark ? '#5c2418' : '#b91c1c'} opacity="0.85" />
            <ellipse cx="95" cy="119" rx="64" ry="6" fill={isDark ? '#7c3621' : '#d97706'} opacity="0.45" />

            {/* Tree Pot & Christmas Tree */}
            <polygon points="82,102 104,102 100,118 86,118" fill="#7c2d12" />
            <polygon points="93,16 62,56 124,56" fill="#15803d" />
            <polygon points="93,34 55,78 131,78" fill="#166534" />
            <polygon points="93,54 48,103 138,103" fill="#14532d" />
            <polygon
              points="93,4 96,11 104,11 97.5,15.5 100,23 93,18.5 86,23 88.5,15.5 82,11 90,11"
              fill="#fbbf24"
              style={{ filter: isDark ? 'drop-shadow(0 0 6px rgba(251,191,36,0.9))' : undefined }}
            />
            <circle cx="85" cy="46" r="3" fill="#fbbf24" />
            <circle cx="103" cy="50" r="3" fill="#ef4444" />
            <circle cx="75" cy="70" r="3" fill="#ef4444" />
            <circle cx="101" cy="68" r="3" fill="#fbbf24" />
            <circle cx="114" cy="88" r="3" fill="#ef4444" />
            <circle cx="72" cy="91" r="3" fill="#fbbf24" />

            {/* Gifts on rug */}
            <g transform="translate(36, 98)">
              <rect x="0" y="4" width="20" height="17" rx="2" fill="#dc2626" />
              <rect x="8" y="4" width="4" height="17" fill="#fde047" />
              <rect x="0" y="10.5" width="20" height="3.5" fill="#fde047" />
            </g>
            <g transform="translate(120, 102)">
              <rect x="0" y="3" width="16" height="14" rx="2" fill="#d97706" />
              <rect x="6.5" y="3" width="3" height="14" fill="#fef3c7" />
              <rect x="0" y="8" width="16" height="3" fill="#fef3c7" />
            </g>
          </svg>
        </div>
      ))}
    </div>
    </>
  );
}
