import { useEffect, useRef } from 'react';

interface GlassBackdropProps {
  variant?: 'light' | 'dark';
}

export function GlassBackdrop({ variant = 'light' }: GlassBackdropProps) {
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;

    const tick = () => {
      currentX += (targetX - currentX) * 0.06;
      currentY += (targetY - currentY) * 0.06;
      if (layerRef.current) {
        layerRef.current.style.transform = `translate3d(${currentX.toFixed(2)}px, ${currentY.toFixed(2)}px, 0)`;
      }
      if (Math.abs(targetX - currentX) > 0.05 || Math.abs(targetY - currentY) > 0.05) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * -28;
      const ny = (e.clientY / window.innerHeight - 0.5) * -22;
      targetX = nx;
      targetY = ny;
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const isDark = variant === 'dark';

  return (
    <div
      aria-hidden="true"
      className={`glass-backdrop-layer fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none ${
        isDark
          ? 'bg-gradient-to-br from-[#061019] via-[#0A1A24] to-[#081520]'
          : 'bg-gradient-to-br from-[#DCEAF3] via-[#E8F2EE] to-[#DCE4F5]'
      }`}
    >
      {/* Subtle Perspective Spatial Grid */}
      <div
        className="absolute inset-0 opacity-45"
        style={{
          backgroundImage: isDark
            ? 'linear-gradient(rgba(148, 210, 190, 0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148, 210, 190, 0.06) 1px, transparent 1px)'
            : 'linear-gradient(rgba(15, 81, 50, 0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(37, 99, 235, 0.035) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
        }}
      />

      {/* Ambient Refractive Color Orbs */}
      <div
        className={`anim-orb-a absolute -top-32 -left-24 w-[44vw] h-[44vw] max-w-[680px] max-h-[680px] rounded-full blur-[90px] ${
          isDark
            ? 'bg-emerald-500/22'
            : 'bg-gradient-to-br from-emerald-300/55 via-teal-200/45 to-sky-300/40'
        }`}
      />
      <div
        className={`anim-orb-b absolute -bottom-36 -right-24 w-[46vw] h-[46vw] max-w-[720px] max-h-[720px] rounded-full blur-[96px] ${
          isDark
            ? 'bg-sky-500/20'
            : 'bg-gradient-to-tr from-sky-300/55 via-indigo-200/48 to-cyan-200/45'
        }`}
      />
      <div
        className={`anim-orb-c absolute top-[28%] left-[36%] w-[34vw] h-[34vw] max-w-[520px] max-h-[520px] rounded-full blur-[100px] ${
          isDark
            ? 'bg-teal-400/14'
            : 'bg-gradient-to-r from-amber-100/45 via-emerald-200/38 to-blue-200/40'
        }`}
      />

      {/* Pointer-Parallax 3D Frosted Glass Planes & Prisms */}
      <div ref={layerRef} className="absolute -inset-12 will-change-transform">
        {/* Large tilted glass slab (top-right) */}
        <div
          className={`anim-prism-a absolute top-[8%] right-[6%] w-56 h-56 sm:w-72 sm:h-72 rounded-[36px] ${
            isDark
              ? 'bg-gradient-to-br from-white/14 via-emerald-300/8 to-transparent border border-white/20'
              : 'bg-gradient-to-br from-white/62 via-white/24 to-emerald-100/20 border border-white/80'
          }`}
          style={{
            backdropFilter: 'blur(18px) saturate(160%)',
            WebkitBackdropFilter: 'blur(18px) saturate(160%)',
            boxShadow: isDark
              ? '0 30px 70px -20px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.25)'
              : '0 32px 64px -22px rgba(15, 35, 52, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
          }}
        />

        {/* Floating frosted glass cube slab (bottom-left) */}
        <div
          className={`anim-prism-b absolute bottom-[10%] left-[5%] w-48 h-48 sm:w-64 sm:h-64 rounded-[32px] ${
            isDark
              ? 'bg-gradient-to-tr from-sky-400/12 via-white/8 to-transparent border border-white/18'
              : 'bg-gradient-to-tr from-sky-100/45 via-white/48 to-white/18 border border-white/75'
          }`}
          style={{
            backdropFilter: 'blur(16px) saturate(155%)',
            WebkitBackdropFilter: 'blur(16px) saturate(155%)',
            boxShadow: isDark
              ? '0 28px 65px -18px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.2)'
              : '0 28px 56px -20px rgba(30, 64, 125, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          }}
        />

        {/* Mid-depth diamond prism (center-right lower) */}
        <div
          className={`anim-prism-c absolute top-[54%] right-[24%] w-32 h-32 sm:w-44 sm:h-44 rounded-[26px] ${
            isDark
              ? 'bg-gradient-to-br from-teal-300/14 via-white/6 to-transparent border border-white/18'
              : 'bg-gradient-to-br from-teal-100/42 via-white/50 to-indigo-100/24 border border-white/80'
          }`}
          style={{
            backdropFilter: 'blur(14px) saturate(150%)',
            WebkitBackdropFilter: 'blur(14px) saturate(150%)',
            boxShadow: isDark
              ? '0 24px 50px -16px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
              : '0 22px 44px -18px rgba(15, 81, 50, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.92)',
          }}
        />

        {/* Rotating 3D Glass Halo Ring (top-left depth anchor) */}
        <div
          className={`anim-prism-ring absolute top-[18%] left-[24%] w-64 h-64 sm:w-80 sm:h-80 rounded-full border-[14px] ${
            isDark
              ? 'border-white/10 shadow-[0_0_80px_rgba(52,211,153,0.12)]'
              : 'border-white/45 shadow-[0_0_70px_rgba(255,255,255,0.65)]'
          }`}
          style={{
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
          }}
        />
      </div>
    </div>
  );
}
