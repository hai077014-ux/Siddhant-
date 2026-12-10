import { useEffect, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, type PanInfo } from 'motion/react';
import { LogOut, Moon, Sun, X } from 'lucide-react';
import { BRAND_LOGO_URL } from '../utils/brand';
import { LANGUAGE_OPTIONS, t, type Language } from '../utils/i18n';

export interface MobileDrawerItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  active?: boolean;
  count?: number;
  accent?: 'amber' | 'emerald' | 'sky';
  onClick: () => void;
}

export interface MobileDrawerSection {
  id: string;
  title?: string;
  items: MobileDrawerItem[];
}

interface MobileSideDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  sections: MobileDrawerSection[];
  language: Language;
  onSelectLanguage?: (lang: Language) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  onLogout?: () => void;
  logoutLabel?: string;
  /** Force dark liquid glass appearance (e.g. on Welcome/Login screens) */
  forceDark?: boolean;
  /** Optional custom block rendered near top of drawer (e.g., child switcher for parents) */
  topSlot?: ReactNode;
  /** Hide breakpoint class (default lg:hidden) */
  hideClassName?: string;
}

export function MobileSideDrawer({
  open,
  onClose,
  title,
  subtitle,
  sections,
  language,
  onSelectLanguage,
  darkMode,
  onToggleDarkMode,
  onLogout,
  logoutLabel,
  forceDark = false,
  topSlot,
  hideClassName = 'lg:hidden',
}: MobileSideDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  function handleDragEnd(_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) {
    if (info.offset.x < -70 || info.velocity.x < -380) {
      onClose();
    }
  }

  const drawerContent = (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          data-drawer="true"
          data-testid="mobile-side-drawer"
          className={`fixed inset-0 z-50 flex no-print ${hideClassName}`}
        >
          {/* Translucent Frosted Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            aria-hidden="true"
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-sm"
          />

          {/* Slide-Out Liquid Glass Drawer Panel */}
          <motion.aside
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 380, damping: 36, mass: 0.9 }}
            drag="x"
            dragConstraints={{ left: -280, right: 0 }}
            dragElastic={{ left: 0.12, right: 0.04 }}
            onDragEnd={handleDragEnd}
            className={`relative z-10 w-[84vw] max-w-[312px] h-full rounded-r-[28px] flex flex-col overflow-hidden lg-mobile-drawer pt-safe pb-safe ${
              forceDark
                ? 'lg-mobile-drawer-dark text-slate-100'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {/* Top Specular Glossy Accent Line */}
            <div
              aria-hidden="true"
              className="h-[2px] w-full bg-gradient-to-r from-sky-400 via-indigo-400 to-amber-400 shrink-0"
            />

            {/* Header: Brand Logo + Institute + Close */}
            <div
              className={`px-4 py-4 flex items-center justify-between gap-3 border-b shrink-0 ${
                forceDark
                  ? 'border-white/[0.10]'
                  : 'border-slate-200/70 dark:border-white/[0.10]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={BRAND_LOGO_URL}
                  alt={title}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover object-top bg-black ring-1 ring-sky-400/50 shadow-[0_0_16px_-4px_rgba(56,189,248,0.5)] shrink-0"
                />
                <div className="min-w-0">
                  <p
                    className={`font-display text-sm font-bold tracking-tight truncate ${
                      forceDark ? 'text-white' : 'text-slate-950 dark:text-white'
                    }`}
                  >
                    {title}
                  </p>
                  {subtitle && (
                    <p
                      className={`text-xs truncate ${
                        forceDark ? 'text-sky-300/80' : 'text-slate-500 dark:text-sky-300/80'
                      }`}
                    >
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="button"
                data-ref-btn="none"
                onClick={onClose}
                aria-label="Close navigation menu"
                className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center transition-colors active:scale-[0.94] cursor-pointer shrink-0 ${
                  forceDark
                    ? 'bg-white/[0.08] text-slate-200 hover:bg-white/[0.15]'
                    : 'bg-slate-900/[0.05] dark:bg-white/[0.08] text-slate-700 dark:text-slate-200 hover:bg-slate-900/[0.10] dark:hover:bg-white/[0.15]'
                }`}
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
              {topSlot && <div>{topSlot}</div>}

              {sections.map((section) => (
                <div key={section.id} className="space-y-1">
                  {section.title && (
                    <p
                      className={`px-3 pb-1 text-[11px] font-bold uppercase tracking-wider ${
                        forceDark
                          ? 'text-slate-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {section.title}
                    </p>
                  )}

                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const active = Boolean(item.active);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-ref-btn="none"
                        data-testid={`drawer-item-${item.id}`}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => {
                          item.onClick();
                          onClose();
                        }}
                        className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-between gap-2.5 transition-all duration-150 active:scale-[0.98] cursor-pointer ${
                          active
                            ? forceDark
                              ? 'bg-gradient-to-r from-sky-500/24 via-sky-500/14 to-transparent text-white ring-1 ring-sky-400/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                              : 'bg-sky-500/14 dark:bg-gradient-to-r dark:from-sky-500/24 dark:via-sky-500/12 dark:to-transparent text-sky-900 dark:text-white ring-1 ring-sky-400/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]'
                            : forceDark
                            ? 'text-slate-200/90 hover:bg-white/[0.08] hover:text-white'
                            : 'text-slate-700 dark:text-slate-200/90 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.07]'
                        }`}
                      >
                        <span className="inline-flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                              active
                                ? forceDark
                                  ? 'bg-sky-400/20 text-sky-300'
                                  : 'bg-sky-500/18 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300'
                                : forceDark
                                ? 'bg-white/[0.06] text-slate-300'
                                : 'bg-slate-900/[0.05] dark:bg-white/[0.06] text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <Icon className="w-4 h-4" aria-hidden={true} />
                          </span>
                          <span className="truncate">{item.label}</span>
                        </span>

                        {item.count !== undefined && item.count > 0 && (
                          <span
                            className={`text-xs font-mono-num font-bold shrink-0 ${
                              item.accent === 'amber'
                                ? 'text-amber-600 dark:text-amber-300'
                                : item.accent === 'emerald'
                                ? 'text-emerald-600 dark:text-emerald-300'
                                : active
                                ? 'text-sky-700 dark:text-sky-300'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}

              {/* Language Selector Inside Drawer */}
              {onSelectLanguage && (
                <div
                  className={`pt-3 border-t space-y-2 ${
                    forceDark
                      ? 'border-white/[0.10]'
                      : 'border-slate-200/70 dark:border-white/[0.10]'
                  }`}
                >
                  <p
                    className={`px-3 text-[11px] font-bold uppercase tracking-wider ${
                      forceDark ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {t(language, 'selectLanguageLabel')}
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 px-1">
                    {LANGUAGE_OPTIONS.map((opt) => {
                      const active = language === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          data-ref-btn="none"
                          onClick={() => onSelectLanguage(opt.code)}
                          className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold transition-all active:scale-[0.97] cursor-pointer ${
                            active
                              ? forceDark
                                ? 'bg-sky-500/25 text-white ring-1 ring-sky-400/50'
                                : 'bg-slate-900 dark:bg-sky-500/25 text-white ring-1 ring-sky-400/40'
                              : forceDark
                              ? 'bg-white/[0.06] text-slate-300 hover:bg-white/[0.12]'
                              : 'bg-slate-900/[0.05] dark:bg-white/[0.06] text-slate-700 dark:text-slate-300 hover:bg-slate-900/[0.09] dark:hover:bg-white/[0.10]'
                          }`}
                        >
                          {opt.nativeLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Pinned Footer: Theme Toggle & Logout */}
            {(onToggleDarkMode || onLogout) && (
              <div
                className={`p-3 border-t space-y-2 shrink-0 ${
                  forceDark
                    ? 'border-white/[0.10]'
                    : 'border-slate-200/70 dark:border-white/[0.10]'
                }`}
              >
                {onToggleDarkMode && (
                  <button
                    type="button"
                    data-ref-btn="none"
                    onClick={onToggleDarkMode}
                    className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-sm font-semibold flex items-center justify-between transition-colors active:scale-[0.98] cursor-pointer ${
                      forceDark
                        ? 'bg-white/[0.07] text-slate-200 hover:bg-white/[0.12]'
                        : 'bg-slate-900/[0.05] dark:bg-white/[0.07] text-slate-800 dark:text-slate-200 hover:bg-slate-900/[0.09] dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {darkMode ? (
                        <Sun className="w-4 h-4 text-amber-400" aria-hidden="true" />
                      ) : (
                        <Moon className="w-4 h-4 text-sky-600" aria-hidden="true" />
                      )}
                      <span>{darkMode ? t(language, 'lightMode') : t(language, 'darkMode')}</span>
                    </span>
                    <span className="text-[11px] font-mono-num opacity-70">
                      {darkMode ? 'Dark' : 'Light'}
                    </span>
                  </button>
                )}

                {onLogout && (
                  <button
                    type="button"
                    data-ref-btn="none"
                    onClick={() => {
                      onClose();
                      onLogout();
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl text-sm font-bold text-rose-600 dark:text-rose-300 bg-rose-500/10 hover:bg-rose-500/18 border border-rose-400/25 flex items-center gap-2.5 transition-colors active:scale-[0.98] cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{logoutLabel || t(language, 'logoutBtn')}</span>
                  </button>
                )}
              </div>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return drawerContent;
  return createPortal(drawerContent, document.body);
}
