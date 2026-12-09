import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowLeft, Calculator } from 'lucide-react';
import { BRAND_LOGO_URL } from '../utils/brand';
import { LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';
import { evaluatePullGesture, getLampState } from '../utils/lampTheme';

interface CuteLampAuthLayoutProps {
  instituteName: string;
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  lampStateIndex: number;
  onToggleLamp: () => void;
  onBack?: () => void;
  onOpenCalculator?: () => void;
  children: ReactNode;
}

export function CuteLampAuthLayout({
  instituteName,
  language,
  onSelectLanguage,
  lampStateIndex,
  onToggleLamp,
  onBack,
  onOpenCalculator,
  children,
}: CuteLampAuthLayoutProps) {
  const uid = useId().replace(/:/g, '');
  const lightConeId = `lampLightConeGrad-${uid}`;
  const mouthClipId = `lampMouthClip-${uid}`;

  const [pullStage, setPullStage] = useState<'idle' | 'tug' | 'pulled'>('idle');
  const dragStartYRef = useRef<number | null>(null);
  const draggedEnoughRef = useRef(false);
  const resetTimerRef = useRef<number | null>(null);

  const lampConfig = getLampState(lampStateIndex);

  function triggerPullBounceAndToggle() {
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    setPullStage('pulled');
    onToggleLamp();
    resetTimerRef.current = window.setTimeout(() => {
      setPullStage('idle');
      resetTimerRef.current = null;
    }, 180);
  }

  function handlePointerDown(e: PointerEvent<SVGGElement>) {
    dragStartYRef.current = e.clientY;
    draggedEnoughRef.current = false;
    setPullStage('tug');
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unsupported
    }
  }

  function handlePointerMove(e: PointerEvent<SVGGElement>) {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    const evaluation = evaluatePullGesture(deltaY);
    if (evaluation.shouldToggle && !draggedEnoughRef.current) {
      draggedEnoughRef.current = true;
      setPullStage('pulled');
      onToggleLamp();
    } else if (!draggedEnoughRef.current) {
      setPullStage(evaluation.pullStage);
    }
  }

  function handlePointerUp(e: PointerEvent<SVGGElement>) {
    if (dragStartYRef.current === null) return;
    const alreadyToggled = draggedEnoughRef.current;
    dragStartYRef.current = null;
    draggedEnoughRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    if (alreadyToggled) {
      resetTimerRef.current = window.setTimeout(() => {
        setPullStage('idle');
        resetTimerRef.current = null;
      }, 150);
    } else {
      // A normal click or tap toggles the lamp smoothly with pull animation
      triggerPullBounceAndToggle();
    }
  }

  function handlePointerCancel() {
    dragStartYRef.current = null;
    draggedEnoughRef.current = false;
    setPullStage('idle');
  }

  function handleStringKeyDown(e: KeyboardEvent<SVGGElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerPullBounceAndToggle();
    }
  }

  return (
    <div
      data-lamp-state={lampConfig.variant}
      data-lamp-power={lampConfig.lamp}
      data-testid="cute-lamp-auth-shell"
      className="lamp-auth-shell min-h-screen w-full flex flex-col overflow-x-hidden"
    >
      {/* Clean Minimal Top Bar */}
      <header className="w-full border-b border-white/[0.07] bg-[#0b0f14]/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-3 min-w-0">
            {onBack && (
              <button
                type="button"
                data-ref-btn="continue"
                onClick={onBack}
                aria-label={t(language, 'backToWelcome')}
                className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:border-white/25 transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <img
              src={BRAND_LOGO_URL}
              alt={instituteName || t(language, 'brandName')}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover object-top bg-black ring-1 ring-white/15 shrink-0"
            />
            <span className="font-display text-sm sm:text-base font-semibold tracking-tight text-white truncate">
              {instituteName || t(language, 'brandName')}
            </span>
          </div>

          <div
            role="group"
            aria-label={t(language, 'selectLanguageLabel')}
            className="hidden sm:flex items-center gap-1 p-1 rounded-lg bg-white/[0.04] border border-white/[0.07] shrink-0"
          >
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = language === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  data-ref-btn="continue"
                  data-ref-active={active ? 'true' : undefined}
                  onClick={() => onSelectLanguage(opt.code)}
                  className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.nativeLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onOpenCalculator && (
              <button
                type="button"
                data-ref-btn="launch"
                onClick={onOpenCalculator}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-300 hover:text-white rounded-lg border border-white/10 hover:border-white/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span className="hidden md:inline">{t(language, 'navCalculator')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Compact mobile language selector strip */}
        <div className="sm:hidden border-t border-white/[0.06] px-4 py-2 flex items-center justify-center gap-1.5 overflow-x-auto">
          {LANGUAGE_OPTIONS.map((opt) => {
            const active = language === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                data-ref-btn="continue"
                data-ref-active={active ? 'true' : undefined}
                onClick={() => onSelectLanguage(opt.code)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'bg-white/15 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.nativeLabel}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Cute Lamp + Login Card Stage */}
      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:px-6 sm:py-10">
        <div className="w-full max-w-[1100px] flex flex-col md:flex-row items-center justify-center gap-8 md:gap-10 lg:gap-14">
          {/* Left: Interactive Cute Lamp SVG */}
          <section
            aria-label="Interactive Cute Lamp"
            className="flex-1 w-full flex flex-col items-center justify-center relative select-none"
          >
            <div
              aria-hidden="true"
              className="lamp-ambient-glow pointer-events-none absolute w-[260px] h-[260px] sm:w-[340px] sm:h-[340px] rounded-full top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
            />

            <svg
              className="lamp-svg relative z-10 w-[230px] sm:w-[290px] md:w-[330px] lg:w-[350px] h-auto"
              viewBox="0 0 300 450"
              xmlns="http://www.w3.org/2000/svg"
              aria-labelledby={`${uid}-lamp-title`}
            >
              <title id={`${uid}-lamp-title`}>
                Interactive Cute Lamp — {lampConfig.lamp === 'ON' ? 'Light On' : 'Light Off'}
              </title>
              <defs>
                <linearGradient id={lightConeId} x1="0%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.82" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </linearGradient>
                <clipPath id={mouthClipId}>
                  <path d="M 125 155 Q 150 190 175 155 Z" />
                </clipPath>
              </defs>

              {/* Soft light beam cone */}
              <polygon
                points="90,180 210,180 320,450 -20,450"
                fill={`url(#${lightConeId})`}
                className="lamp-light-cone"
              />

              {/* Lamp base */}
              <ellipse cx="150" cy="400" rx="60" ry="15" fill="#151515" />
              <ellipse cx="150" cy="395" rx="60" ry="15" fill="#3a3c40" />

              {/* Metallic stem + specular highlight */}
              <rect x="140" y="180" width="20" height="220" fill="#2a2c30" />
              <rect x="142" y="180" width="8" height="220" fill="#4a4c50" />

              {/* Underside glowing bulb ellipse */}
              <ellipse cx="150" cy="175" rx="90" ry="20" className="lamp-shade-inner" />

              {/* Interactive Pull String (supports tap, click, drag-down, and keyboard) */}
              <g
                role="button"
                tabIndex={0}
                aria-label={
                  lampConfig.lamp === 'ON'
                    ? 'Pull lamp string to turn light off'
                    : 'Pull lamp string to turn light on'
                }
                aria-pressed={lampConfig.lamp === 'ON'}
                data-testid="lamp-pull-string"
                data-pull-stage={pullStage}
                className="lamp-pull-string focus:outline-none"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
                onKeyDown={handleStringKeyDown}
              >
                {/* Invisible generous hit target for easy mobile touch & dragging */}
                <rect x="82" y="180" width="46" height="148" fill="transparent" />
                <line x1="105" y1="180" x2="105" y2="280" stroke="#62666e" strokeWidth="3" />
                <line
                  x1="105"
                  y1="280"
                  x2="105"
                  y2="310"
                  stroke="#9aa0aa"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  className="lamp-string-handle"
                />
              </g>

              {/* Lamp Shade */}
              <path
                d="M 95 60 Q 150 45 205 60 L 240 175 Q 150 195 60 175 Z"
                className="lamp-shade-main"
              />

              {/* Sleeping face (Lamp OFF) */}
              <g className="lamp-face-sleep" aria-hidden={lampConfig.lamp === 'ON'}>
                <path
                  d="M 115 130 Q 125 140 135 130"
                  stroke="#111111"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                />
                <path
                  d="M 165 130 Q 175 140 185 130"
                  stroke="#111111"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                />
              </g>

              {/* Awake smiling face with rosy tongue (Lamp ON) */}
              <g className="lamp-face-awake" aria-hidden={lampConfig.lamp === 'OFF'}>
                <path
                  d="M 115 130 Q 125 115 135 130"
                  stroke="#111111"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                />
                <path
                  d="M 165 130 Q 175 115 185 130"
                  stroke="#111111"
                  strokeWidth="4"
                  fill="none"
                  strokeLinecap="round"
                />
                <g>
                  <path d="M 125 155 Q 150 190 175 155 Z" fill="#111111" />
                  <path
                    d="M 140 165 Q 150 190 160 165 Z"
                    fill="#f87171"
                    clipPath={`url(#${mouthClipId})`}
                  />
                </g>
              </g>
            </svg>

            <button
              type="button"
              data-ref-btn="launch"
              onClick={triggerPullBounceAndToggle}
              className="mt-2 min-h-[42px] px-5 py-2 text-xs sm:text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70 rounded-lg"
            >
              {lampConfig.lamp === 'ON'
                ? 'Pull string to turn lamp OFF'
                : 'Pull the lamp string to turn light ON'}
            </button>
          </section>

          {/* Right: Glowing Interactive Login Card */}
          <section className="flex-1 w-full flex justify-center items-center">
            <div className="lamp-login-card w-full max-w-[430px] rounded-[20px] p-6 sm:p-9">
              {children}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
