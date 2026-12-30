import { useEffect, useRef } from 'react';

interface GlassBackdropProps {
  variant?: 'light' | 'dark';
}

/**
 * Animated 3D frosted-glass backdrop with gentle floating glass layers
 * and smooth pointer-driven parallax depth.
 */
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
      targetX = (e.clientX / window.innerWidth - 0.5) * -26;
      targetY = (e.clientY / window.innerHeight - 0.5) * -20;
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
      className="glass-backdrop-layer fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none"
      style={{
        background: isDark
          ? 'linear-gradient(135deg, #090d16 0%, #0f172a 50%, #0b1322 100%)'
          : 'linear-gradient(135deg, #e5eff8 0%, #eaf5f0 48%, #e6ecfa 100%)',
      }}
    >
      {/* Drifting soft ambient color washes */}
      <div className="anim-orb-a absolute -top-32 -left-24 w-[44vw] h-[44vw] max-w-[640px] max-h-[640px] rounded-full bg-sky-200/60 blur-[105px]" />
      <div className="anim-orb-b absolute top-[12%] -right-24 w-[40vw] h-[40vw] max-w-[580px] max-h-[580px] rounded-full bg-emerald-200/50 blur-[105px]" />
      <div className="anim-orb-c absolute -bottom-32 left-[28%] w-[46vw] h-[46vw] max-w-[660px] max-h-[660px] rounded-full bg-indigo-200/50 blur-[115px]" />

      {/* Pointer-parallax 3D floating frosted glass geometry */}
      <div ref={layerRef} className="absolute -inset-12 will-change-transform">
        {/* Top-right tilted glass slab */}
        <div
          className="anim-prism-a absolute top-[9%] right-[7%] w-52 h-52 sm:w-68 sm:h-68 rounded-[32px] bg-gradient-to-br from-white/65 via-white/25 to-emerald-100/20 border border-white/80"
          style={{
            backdropFilter: 'blur(16px) saturate(155%)',
            WebkitBackdropFilter: 'blur(16px) saturate(155%)',
            boxShadow:
              '0 28px 60px -22px rgba(15, 23, 42, 0.16), inset 0 1px 0 rgba(255, 255, 255, 0.92)',
          }}
        />

        {/* Bottom-left frosted glass cube slab */}
        <div
          className="anim-prism-b absolute bottom-[10%] left-[6%] w-44 h-44 sm:w-60 sm:h-60 rounded-[28px] bg-gradient-to-tr from-sky-100/50 via-white/45 to-white/15 border border-white/75"
          style={{
            backdropFilter: 'blur(14px) saturate(150%)',
            WebkitBackdropFilter: 'blur(14px) saturate(150%)',
            boxShadow:
              '0 24px 52px -20px rgba(30, 58, 138, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          }}
        />

        {/* Center-right floating diamond prism */}
        <div
          className="anim-prism-c absolute top-[54%] right-[22%] w-28 h-28 sm:w-40 sm:h-40 rounded-[24px] bg-gradient-to-br from-teal-100/45 via-white/50 to-indigo-100/25 border border-white/80"
          style={{
            backdropFilter: 'blur(12px) saturate(145%)',
            WebkitBackdropFilter: 'blur(12px) saturate(145%)',
            boxShadow:
              '0 20px 42px -18px rgba(15, 23, 42, 0.13), inset 0 1px 0 rgba(255, 255, 255, 0.9)',
          }}
        />

        {/* Slow rotating frosted glass halo ring */}
        <div
          className="anim-prism-ring absolute top-[18%] left-[22%] w-60 h-60 sm:w-76 sm:h-76 rounded-full border-[12px] border-white/50"
          style={{
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            boxShadow: '0 0 60px rgba(255, 255, 255, 0.55)',
          }}
        />
      </div>
    </div>
  );
}
