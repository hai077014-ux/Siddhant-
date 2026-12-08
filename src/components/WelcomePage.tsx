import { motion } from 'motion/react';
import {
  ArrowRight,
  Calculator,
  Calendar,
  CheckCircle2,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCheck,
} from 'lucide-react';
import { BRAND_LOGO_URL } from '../utils/brand';
import { LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';

interface WelcomePageProps {
  language: Language;
  onSelectLanguage: (lang: Language) => void;
  onContinueParent: () => void;
  onOpenOwnerLogin: () => void;
  onOpenCalculator: () => void;
  instituteName: string;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function WelcomePage({
  language,
  onSelectLanguage,
  onContinueParent,
  onOpenOwnerLogin,
  onOpenCalculator,
  instituteName,
  darkMode,
  onToggleDarkMode,
}: WelcomePageProps) {
  return (
    <div className="min-h-screen bg-[#F6F7FB] dark:bg-[#050811] hero-atmosphere text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 on desktop */}
      <header className="sticky top-0 z-30 bg-[#F6F7FB]/80 dark:bg-[#050811]/80 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <a
            href="#welcome-top"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-950 dark:text-white min-w-0 flex items-center gap-3"
          >
            <img
              src={BRAND_LOGO_URL}
              alt={instituteName || t(language, 'brandName')}
              className="w-10 h-10 rounded-xl object-cover object-top bg-black ring-1 ring-sky-400/50 dark:ring-sky-300/40 shrink-0 shadow-[0_0_18px_-4px_rgba(56,189,248,0.45)]"
            />
            <span className="truncate font-display tracking-tight">
              {instituteName || t(language, 'brandName')}
            </span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300 shrink-0"
          >
            <a
              href="#language-picker"
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              {t(language, 'selectLanguageLabel')}
            </a>
            <a
              href="#how-it-works"
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
            >
              {t(language, 'btnPayFees')}
            </a>
            <button
              type="button"
              onClick={onOpenCalculator}
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'navCalculator')}
            </button>
            <button
              type="button"
              onClick={onOpenOwnerLogin}
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'ownerPortalBtn')}
            </button>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenCalculator}
              aria-label={t(language, 'navCalculator')}
              title={t(language, 'navCalculator')}
              className="md:hidden p-2 rounded-xl border border-slate-200/90 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:border-sky-400 transition-colors shrink-0 cursor-pointer"
            >
              <Calculator className="w-4 h-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onContinueParent}
              className="px-3.5 py-2 sm:px-5 sm:py-2.5 text-xs sm:text-sm font-semibold text-white bg-slate-950 hover:bg-slate-800 dark:bg-sky-500 dark:hover:bg-sky-400 dark:text-slate-950 rounded-xl border border-white/10 dark:border-sky-300/40 transition-all duration-150 shadow-sm dark:shadow-[0_0_24px_-6px_rgba(56,189,248,0.55)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(language, 'parentPortalBtn')}
            </button>
          </div>
        </div>
      </header>

      <main id="welcome-top" className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-14 lg:pt-14 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left Column: Welcome Greeting + Language Selector + Primary Continue CTA */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-between gap-7"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-[2px] bg-gradient-to-r from-sky-500 to-amber-400 shrink-0 rounded-full"
                      aria-hidden="true"
                    />
                    <p className="text-xs sm:text-sm font-semibold tracking-wide text-sky-800 dark:text-sky-300 truncate">
                      {instituteName || t(language, 'brandName')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleDarkMode}
                    aria-label={darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200/90 dark:border-white/[0.12] bg-white/85 dark:bg-white/[0.05] text-slate-700 dark:text-slate-200 hover:border-sky-400 dark:hover:border-sky-400/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {darkMode ? (
                      <Sun className="w-3.5 h-3.5 text-amber-300" />
                    ) : (
                      <Moon className="w-3.5 h-3.5 text-sky-700" />
                    )}
                    <span>{darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}</span>
                  </button>
                </div>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.65rem] font-extrabold tracking-tight text-slate-950 dark:bg-gradient-to-b dark:from-white dark:via-slate-100 dark:to-slate-300 dark:bg-clip-text dark:text-transparent leading-[1.1]">
                  {t(language, 'welcomeHeading')}
                </h1>

                <p className="font-display text-xl sm:text-2xl font-semibold text-sky-900 dark:text-amber-300/95 leading-snug">
                  “{t(language, 'welcomeQuote')}”
                </p>

                <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300/90 leading-relaxed max-w-xl">
                  {t(language, 'welcomeSubtext')}
                </p>
              </div>

              {/* Elevated Futuristic Language Selection Deck */}
              <div
                id="language-picker"
                className="glass-panel border border-slate-200/90 dark:border-white/[0.10] rounded-2xl overflow-hidden card-elevated"
              >
                <div className="h-[2px] bg-gradient-to-r from-sky-500 via-amber-400 to-sky-400" />
                <div className="p-5 sm:p-6 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-white tracking-tight">
                      {t(language, 'selectLanguageLabel')}
                    </h2>
                    <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      हिंदी · English · भोजपुरी · मैथिली
                    </span>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label={t(language, 'selectLanguageLabel')}
                    className="grid grid-cols-2 gap-3"
                  >
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const selected = language === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => onSelectLanguage(opt.code)}
                          className={`min-h-[62px] px-4 py-3 rounded-xl border text-left transition-all duration-150 flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 ${
                            selected
                              ? 'bg-gradient-to-br from-slate-950 via-slate-900 to-sky-950 dark:from-sky-500/22 dark:via-indigo-500/14 dark:to-slate-900/95 border-sky-500/80 dark:border-sky-400/70 text-white shadow-[0_10px_28px_-10px_rgba(14,165,233,0.48)] -translate-y-0.5'
                              : 'bg-white/80 dark:bg-white/[0.03] border-slate-200/90 dark:border-white/[0.09] text-slate-900 dark:text-slate-100 hover:border-sky-400/70 dark:hover:border-sky-400/40 hover:bg-white dark:hover:bg-white/[0.06]'
                          }`}
                        >
                          <div>
                            <div className="text-lg font-bold leading-tight">{opt.nativeLabel}</div>
                            <div
                              className={`text-xs mt-0.5 ${
                                selected ? 'text-sky-200/90' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {opt.subLabel}
                            </div>
                          </div>
                          {selected && (
                            <CheckCircle2 className="w-5 h-5 shrink-0 text-sky-300" aria-hidden="true" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {/* Prominent Luminous CONTINUE CTA */}
                  <div className="pt-1 space-y-3.5">
                    <button
                      type="button"
                      onClick={onContinueParent}
                      className="group w-full min-h-[58px] px-6 py-4 rounded-xl bg-gradient-to-r from-amber-500 via-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-500 active:scale-[0.99] text-slate-950 text-lg font-extrabold tracking-tight border border-amber-300/50 transition-all duration-150 flex items-center justify-center gap-3 cursor-pointer shadow-[0_12px_32px_-8px_rgba(245,158,11,0.5)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
                    >
                      <span>{t(language, 'continueBtn')}</span>
                      <ArrowRight
                        className="w-5 h-5 shrink-0 transition-transform duration-150 group-hover:translate-x-1"
                        aria-hidden="true"
                      />
                    </button>

                    <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08] text-xs sm:text-sm">
                      <span className="text-slate-500 dark:text-slate-400">
                        {t(language, 'parentPrivacyNote')}
                      </span>
                      <button
                        type="button"
                        onClick={onOpenOwnerLogin}
                        className="inline-flex items-center gap-1.5 font-semibold text-sky-800 dark:text-sky-300 hover:text-sky-600 dark:hover:text-sky-200 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <UserCheck className="w-4 h-4" aria-hidden="true" />
                        <span>{t(language, 'ownerPortalBtn')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Right Column: Precision Obsidian Halo Emblem Showcase + Glass Feature Deck */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.48, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col gap-5"
            >
              <div className="group relative flex-1 min-h-[340px] sm:min-h-[400px] rounded-2xl overflow-hidden border border-slate-300/80 dark:border-white/[0.12] bg-[#040712] card-elevated flex items-center justify-center">
                {/* Ambient Halo Aura behind the emblem (compositor-only opacity/scale) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 halo-breathe bg-[radial-gradient(circle_at_50%_46%,rgba(56,189,248,0.22),rgba(245,158,11,0.08)_38%,transparent_68%)]"
                />

                {/* Precision architectural corner brackets */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 left-3.5 w-5 h-5 border-t border-l border-sky-400/55 rounded-tl-md z-20"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-3.5 right-3.5 w-5 h-5 border-t border-r border-sky-400/55 rounded-tr-md z-20"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-3.5 left-3.5 w-5 h-5 border-b border-l border-amber-400/55 rounded-bl-md z-20"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-3.5 right-3.5 w-5 h-5 border-b border-r border-amber-400/55 rounded-br-md z-20"
                />

                <img
                  src={BRAND_LOGO_URL}
                  alt={instituteName || t(language, 'brandName')}
                  className="relative z-10 w-full h-full max-h-[430px] object-contain p-4 sm:p-5 mix-blend-lighten transition-transform duration-500 group-hover:scale-[1.03]"
                />

                <div className="pointer-events-none absolute inset-x-0 top-0 z-20 bg-gradient-to-b from-[#040712]/85 via-[#040712]/30 to-transparent px-5 pt-4 pb-8 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="w-6 h-[2px] bg-gradient-to-r from-sky-400 to-amber-400" aria-hidden="true" />
                    <span className="text-xs font-semibold text-amber-200/95 tracking-wide">
                      {t(language, 'welcomeQuote')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="glass-panel rounded-2xl border border-slate-200/90 dark:border-white/[0.10] p-4 sm:p-5 card-elevated flex items-start gap-3.5 transition-transform duration-150 hover:-translate-y-0.5">
                  <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-500/12 border border-sky-200/80 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                      {t(language, 'btnFeeCalendar')}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {t(language, 'admissionDate')} · {t(language, 'monthlyFee')}
                    </p>
                  </div>
                </div>

                <div className="glass-panel rounded-2xl border border-slate-200/90 dark:border-white/[0.10] p-4 sm:p-5 card-elevated flex items-start gap-3.5 transition-transform duration-150 hover:-translate-y-0.5">
                  <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-200/80 dark:border-emerald-400/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-sm font-bold text-slate-950 dark:text-white">
                      {t(language, 'btnPayPhonePe')}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                      {t(language, 'btnPaymentHistory')} · {t(language, 'btnDownloadReceipt')}
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Architectural 3-Step Strip */}
        <section
          id="how-it-works"
          className="border-t border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#080D1B]/85 backdrop-blur-md"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-0 md:divide-x divide-slate-200/80 dark:divide-white/[0.08]">
              <div className="flex items-start gap-4 md:pr-8">
                <div className="w-11 h-11 rounded-xl bg-sky-50 dark:bg-sky-500/12 border border-sky-200/80 dark:border-sky-400/25 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <span className="font-mono-num text-xs font-bold tracking-wider text-sky-700 dark:text-sky-400">
                    01
                  </span>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-white mt-0.5">
                    {t(language, 'parentLoginTitle')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {t(language, 'parentLoginSubtitle')}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 md:px-8">
                <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-500/12 border border-amber-200/80 dark:border-amber-400/25 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <span className="font-mono-num text-xs font-bold tracking-wider text-amber-700 dark:text-amber-400">
                    02
                  </span>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-white mt-0.5">
                    {t(language, 'btnPayPhonePe')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {t(language, 'phonePeSubtitle')}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-4 md:pl-8">
                <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-200/80 dark:border-emerald-400/25 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <span className="font-mono-num text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">
                    03
                  </span>
                  <h3 className="font-display text-base font-bold text-slate-950 dark:text-white mt-0.5">
                    {t(language, 'btnDownloadReceipt')}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {t(language, 'manualVerifyNotice')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 dark:border-white/[0.08] bg-[#F6F7FB]/90 dark:bg-[#050811]/90 py-6">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2.5">
            <img
              src={BRAND_LOGO_URL}
              alt={instituteName || t(language, 'brandName')}
              className="w-7 h-7 rounded-lg object-cover object-top bg-black ring-1 ring-sky-400/40 shrink-0"
            />
            <p className="font-medium">
              © {new Date().getFullYear()} {instituteName || t(language, 'brandName')}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6">
            <button
              type="button"
              onClick={onOpenCalculator}
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
            >
              {t(language, 'navCalculator')}
            </button>
            <button
              type="button"
              onClick={onContinueParent}
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
            >
              {t(language, 'parentPortalBtn')}
            </button>
            <button
              type="button"
              onClick={onOpenOwnerLogin}
              className="hover:text-sky-700 dark:hover:text-sky-300 transition-colors cursor-pointer"
            >
              {t(language, 'ownerPortalBtn')}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
