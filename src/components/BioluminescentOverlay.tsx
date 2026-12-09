import { useEffect, useRef } from 'react';
import {
  ALL_CREATURE_SPECIES,
  applyScrollParallax,
  createBioluminescentWorld,
  resizeBioluminescentWorld,
  stepBioluminescentWorld,
} from '../utils/bioluminescentCreatures';
import {
  createGlowSpriteBank,
  renderBioluminescentWorld,
} from '../utils/bioluminescentRenderer';
import { computeCanvasPerfProfile } from '../utils/perfProfile';

interface BioluminescentOverlayProps {
  darkMode: boolean;
}

export function BioluminescentOverlay({ darkMode }: BioluminescentOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkModeRef = useRef(darkMode);
  darkModeRef.current = darkMode;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const sprites = createGlowSpriteBank();
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMotionQuery.matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let isScrolling = false;
    let scrollIdleTimer: number | null = null;
    const hardwareConcurrency =
      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 4;

    let perfProfile = computeCanvasPerfProfile({
      viewportWidth: width,
      devicePixelRatio: window.devicePixelRatio || 1,
      hardwareConcurrency,
      prefersReducedMotion: reducedMotion,
      isScrolling: false,
    });

    const refreshPerfProfile = () => {
      perfProfile = computeCanvasPerfProfile({
        viewportWidth: width,
        devicePixelRatio: window.devicePixelRatio || 1,
        hardwareConcurrency,
        prefersReducedMotion: reducedMotion,
        isScrolling,
      });
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      refreshPerfProfile();
    };
    reducedMotionQuery.addEventListener?.('change', handleMotionChange);

    const applyCanvasSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      refreshPerfProfile();
      const dpr = perfProfile.dpr;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    applyCanvasSize();
    const world = createBioluminescentWorld(width, height);

    let lastScrollY = window.scrollY;
    const handleScroll = () => {
      const nextY = window.scrollY;
      const delta = nextY - lastScrollY;
      lastScrollY = nextY;
      applyScrollParallax(world, delta);

      if (!isScrolling) {
        isScrolling = true;
        refreshPerfProfile();
      }
      if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(() => {
        isScrolling = false;
        scrollIdleTimer = null;
        refreshPerfProfile();
      }, 140);
    };

    let resizeTimer: number | null = null;
    const handleResize = () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        applyCanvasSize();
        resizeBioluminescentWorld(world, width, height);
        resizeTimer = null;
      }, 140);
    };

    let rafId: number | null = null;
    let lastDrawTime = performance.now();

    const frame = (now: number) => {
      rafId = window.requestAnimationFrame(frame);

      const elapsedMs = now - lastDrawTime;
      // Adaptive frame pacing keeps scroll/UI crisp while keeping all 10 creatures silky smooth
      if (elapsedMs < perfProfile.frameIntervalMs - 1) {
        return;
      }

      const dt = Math.min(0.05, Math.max(0.004, elapsedMs / 1000));
      lastDrawTime = now;

      stepBioluminescentWorld(world, dt, { reducedMotion });
      renderBioluminescentWorld(ctx, world, sprites, darkModeRef.current);
    };

    const startLoop = () => {
      if (rafId !== null) return;
      lastDrawTime = performance.now() - perfProfile.frameIntervalMs;
      rafId = window.requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      if (rafId === null) return;
      window.cancelAnimationFrame(rafId);
      rafId = null;
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    startLoop();

    return () => {
      stopLoop();
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      if (scrollIdleTimer !== null) window.clearTimeout(scrollIdleTimer);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll);
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionQuery.removeEventListener?.('change', handleMotionChange);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-40 pointer-events-none select-none overflow-hidden no-print"
      style={{ contain: 'strict', transform: 'translate3d(0, 0, 0)', willChange: 'transform' }}
    >
      <canvas
        ref={canvasRef}
        data-testid="bioluminescent-creatures-overlay"
        data-creature-count={ALL_CREATURE_SPECIES.length}
        className="block w-full h-full pointer-events-none"
      />
    </div>
  );
}
