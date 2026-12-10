export type MobileAuthRoute = 'welcome' | 'owner_login' | 'parent_login' | 'calculator';

export type OwnerTabId =
  | 'overview'
  | 'students'
  | 'verification'
  | 'payments'
  | 'attendance'
  | 'reports'
  | 'calculator'
  | 'aivoice'
  | 'announcements'
  | 'faculty'
  | 'storage'
  | 'audit'
  | 'settings';

export type ParentSectionId =
  | 'overview'
  | 'dues'
  | 'history'
  | 'attendance'
  | 'contact'
  | 'assistant';

export interface MobileNavGroup<T extends string> {
  id: string;
  labelEn: string;
  labelHi: string;
  items: T[];
}

export const OWNER_BOTTOM_PRIMARY_TABS: readonly OwnerTabId[] = [
  'overview',
  'students',
  'verification',
  'attendance',
] as const;

export const OWNER_DRAWER_GROUPS: readonly MobileNavGroup<OwnerTabId>[] = [
  {
    id: 'core',
    labelEn: 'Daily Operations',
    labelHi: 'दैनिक संचालन',
    items: ['overview', 'students', 'verification', 'attendance'],
  },
  {
    id: 'finance',
    labelEn: 'Fees & Finance',
    labelHi: 'फीस और वित्त',
    items: ['payments', 'reports', 'calculator'],
  },
  {
    id: 'communication',
    labelEn: 'Communication & Institute',
    labelHi: 'संवाद और संस्थान',
    items: ['aivoice', 'announcements', 'faculty'],
  },
  {
    id: 'system',
    labelEn: 'Storage & Settings',
    labelHi: 'स्टोरेज और सेटिंग्स',
    items: ['storage', 'audit', 'settings'],
  },
] as const;

export const PARENT_BOTTOM_PRIMARY_SECTIONS: readonly ParentSectionId[] = [
  'overview',
  'dues',
  'history',
] as const;

export const PARENT_DRAWER_SECTIONS: readonly ParentSectionId[] = [
  'overview',
  'dues',
  'history',
  'attendance',
  'assistant',
  'contact',
] as const;

/**
 * Determines whether the "More / Menu" bottom navigation item should appear active
 * because the user is currently viewing a secondary section reached via the side drawer.
 */
export function isOwnerMoreMenuActive(activeTab: OwnerTabId): boolean {
  return !OWNER_BOTTOM_PRIMARY_TABS.includes(activeTab);
}

/**
 * Determines whether the "Menu" bottom navigation item should appear active
 * in the Parent/Student dashboard detail view.
 */
export function isParentMoreMenuActive(activeSection: ParentSectionId): boolean {
  return !PARENT_BOTTOM_PRIMARY_SECTIONS.includes(activeSection);
}

/**
 * Resolves which bottom navigation destination is highlighted on auth/public pages.
 */
export function resolveAuthBottomNavActive(
  view: MobileAuthRoute,
  welcomePortal?: 'owner' | 'parent'
): 'owner' | 'parent' | 'calculator' {
  if (view === 'calculator') return 'calculator';
  if (view === 'parent_login') return 'parent';
  if (view === 'owner_login') return 'owner';
  return welcomePortal === 'parent' ? 'parent' : 'owner';
}

/**
 * Formats a compact notification badge count for tight mobile bottom-bar slots.
 */
export function formatCompactBadge(count: number | undefined): string | null {
  if (!count || count <= 0 || !Number.isFinite(count)) return null;
  if (count > 99) return '99+';
  return String(Math.floor(count));
}
