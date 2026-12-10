import type { ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { formatCompactBadge } from '../utils/mobileNav';

export interface MobileBottomNavItem {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  active?: boolean;
  badge?: number;
  highlight?: boolean;
  onClick: () => void;
  ariaLabel?: string;
}

interface MobileBottomNavProps {
  items: MobileBottomNavItem[];
  ariaLabel?: string;
  /** Force dark liquid glass styling (used on the dark Cute Lamp auth screens) */
  forceDark?: boolean;
  /** Tailwind responsive hide class — defaults to lg:hidden so desktop sidebars remain clean */
  hideClassName?: string;
  /** Unique scope ID for smooth active pill layout transition */
  layoutScope?: string;
}

export function MobileBottomNav({
  items,
  ariaLabel = 'Primary mobile navigation',
  forceDark = false,
  hideClassName = 'lg:hidden',
  layoutScope = 'mobile-bottom-nav',
}: MobileBottomNavProps) {
  if (items.length === 0) return null;

  const navContent = (
    <div
      className={`fixed bottom-0 inset-x-0 z-40 pointer-events-none no-print px-2.5 pb-2 pb-safe ${hideClassName}`}
    >
      <nav
        aria-label={ariaLabel}
        data-testid="mobile-bottom-nav"
        className={`pointer-events-auto max-w-md mx-auto rounded-[24px] px-1.5 py-1.5 lg-bottom-nav ${
          forceDark ? 'lg-bottom-nav-dark text-slate-100' : 'text-slate-800 dark:text-slate-100'
        }`}
      >
        <div
          className="grid items-center gap-0.5"
          style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
        >
          {items.map((item) => {
            const Icon = item.icon;
            const badgeText = formatCompactBadge(item.badge);
            const isActive = Boolean(item.active);

            return (
              <button
                key={item.id}
                type="button"
                data-ref-btn="none"
                data-testid={`mobile-nav-${item.id}`}
                aria-label={item.ariaLabel || item.label}
                aria-current={isActive ? 'page' : undefined}
                onClick={item.onClick}
                className={`relative min-h-[50px] px-1 py-1 rounded-[18px] flex flex-col items-center justify-center gap-0.5 transition-transform duration-150 active:scale-[0.94] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
                  item.highlight
                    ? 'text-slate-950'
                    : isActive
                    ? forceDark
                      ? 'text-white'
                      : 'text-sky-700 dark:text-sky-300'
                    : forceDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.highlight ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-0.5 rounded-[16px] bg-gradient-to-br from-amber-400 via-amber-500 to-orange-500 shadow-[0_6px_18px_-4px_rgba(245,158,11,0.65),inset_0_1px_0_rgba(255,255,255,0.55)]"
                  />
                ) : isActive ? (
                  <motion.span
                    layoutId={`${layoutScope}-active-pill`}
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    aria-hidden="true"
                    className={`absolute inset-0.5 rounded-[16px] ${
                      forceDark
                        ? 'bg-white/[0.14] border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)]'
                        : 'bg-sky-500/14 dark:bg-sky-400/18 border border-sky-400/35 dark:border-sky-300/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.5)]'
                    }`}
                  />
                ) : null}

                <span className="relative z-10 inline-flex items-center justify-center">
                  <Icon
                    className={`w-[20px] h-[20px] transition-transform duration-150 ${
                      isActive && !item.highlight ? 'scale-105' : ''
                    }`}
                    aria-hidden={true}
                  />
                  {badgeText && (
                    <span
                      className="absolute -top-1.5 -right-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-mono-num font-extrabold leading-none flex items-center justify-center ring-2 ring-white/80 dark:ring-[#0a1020]"
                      aria-label={`${badgeText} pending`}
                    >
                      {badgeText}
                    </span>
                  )}
                </span>

                <span className="relative z-10 text-[10.5px] font-bold leading-tight tracking-tight truncate max-w-full px-0.5">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );

  if (typeof document === 'undefined') return navContent;
  return createPortal(navContent, document.body);
}
