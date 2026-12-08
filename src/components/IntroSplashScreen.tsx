import { useEffect, useState } from 'react';
import { BRAND_LOGO_URL } from '../utils/brand';

interface IntroSplashScreenProps {
  onComplete: () => void;
}

const INTRO_HOLD_MS = 3800;
const INTRO_EXIT_MS = 700;

export function IntroSplashScreen({ onComplete }: IntroSplashScreenProps) {
  const [exiting, setExiting] = useState(false);
  const [imageReady, setImageReady] = useState(false);

  useEffect(() => {
    // Fallback so intro never stalls even if image onLoad fires synchronously or fails
    const fallbackReady = window.setTimeout(() => setImageReady(true), 250);
    return () => window.clearTimeout(fallbackReady);
  }, []);

  useEffect(() => {
    if (!imageReady) return;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, INTRO_HOLD_MS);

    const completeTimer = window.setTimeout(() => {
      onComplete();
    }, INTRO_HOLD_MS + INTRO_EXIT_MS);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(completeTimer);
    };
  }, [imageReady, onComplete]);

  function handleSkip() {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(() => {
      onComplete();
    }, 280);
  }

  return (
    <div
      role="region"
      aria-label="Siddhant Mathematics Class Welcome Intro"
      data-testid="intro-splash-screen"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-black text-white select-none px-4 py-6 transition-[opacity,transform] duration-700 ease-out ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Centered Cinematic Composition */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center max-w-2xl w-full">
        {/* WELCOME above the original logo */}
        <div className="relative z-20 mb-2 sm:mb-3 flex items-center justify-center gap-3 sm:gap-5 intro-welcome-fade">
          <span
            aria-hidden="true"
            className="h-px w-8 sm:w-16 bg-gradient-to-r from-transparent via-white/60 to-white/90"
          />
          <p
            className="font-display text-sm sm:text-base md:text-lg font-semibold tracking-[0.38em] text-white uppercase"
            style={{ textShadow: '0 0 24px rgba(255, 255, 255, 0.5)' }}
          >
            WELCOME
          </p>
          <span
            aria-hidden="true"
            className="h-px w-8 sm:w-16 bg-gradient-to-l from-transparent via-white/60 to-white/90"
          />
        </div>

        {/* Complete Original Uploaded Logo — Smooth Zoom-in & Zoom-out, Soft White Glow, Subtle 3D Depth */}
        <div
          className="relative flex flex-col items-center justify-center w-full"
          style={{ perspective: '1100px' }}
        >
          <div className="intro-logo-cinema relative flex flex-col items-center justify-center will-change-transform">
            {/* Soft diffused white studio backlight inside same stacking context so black edges blend seamlessly (zero bubbles, zero rectangular seam) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-24 sm:-inset-36 intro-white-glow"
            />
            <img
              src={BRAND_LOGO_URL}
              alt="SIDDHANT MATHEMATICS CLASSES"
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="sync"
              draggable={false}
              onLoad={() => setImageReady(true)}
              onError={() => setImageReady(true)}
              className="relative z-10 w-[min(86vw,360px)] sm:w-[min(68vw,440px)] md:w-[min(56vw,480px)] max-h-[56vh] h-auto object-contain mix-blend-lighten"
            />
          </div>
          {/* Subtle 3D studio floor depth shadow */}
          <div
            aria-hidden="true"
            className="pointer-events-none mt-1 h-3 w-3/5 max-w-[300px] rounded-full bg-white/[0.11] blur-xl"
          />
        </div>

        {/* SIDDHANT MATHEMATICS CLASS below the original logo */}
        <div className="relative z-20 mt-4 sm:mt-5 space-y-3 intro-title-fade">
          <h1
            className="font-display text-lg sm:text-2xl md:text-[1.8rem] font-extrabold tracking-[0.16em] sm:tracking-[0.2em] text-white uppercase leading-tight"
            style={{ textShadow: '0 2px 26px rgba(255, 255, 255, 0.35)' }}
          >
            SIDDHANT MATHEMATICS CLASS
          </h1>

          {/* Delicate luminous progress rule */}
          <div
            aria-hidden="true"
            className="mx-auto h-[2px] w-40 sm:w-52 overflow-hidden rounded-full bg-white/15"
          >
            <div className="h-full w-full bg-gradient-to-r from-white/45 via-white to-white/70 intro-progress-bar" />
          </div>
        </div>
      </div>

      {/* Unobtrusive Skip Intro button */}
      <button
        type="button"
        onClick={handleSkip}
        aria-label="Skip intro"
        className="fixed bottom-5 right-5 z-20 min-h-[44px] px-4 py-2 text-xs font-semibold tracking-[0.18em] uppercase text-white/75 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Skip →
      </button>
    </div>
  );
}
