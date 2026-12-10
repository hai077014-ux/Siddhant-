import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OWNER_BOTTOM_PRIMARY_TABS,
  OWNER_DRAWER_GROUPS,
  PARENT_BOTTOM_PRIMARY_SECTIONS,
  PARENT_DRAWER_SECTIONS,
  formatCompactBadge,
  isOwnerMoreMenuActive,
  isParentMoreMenuActive,
  resolveAuthBottomNavActive,
} from './mobileNav';

describe('mobileNav helpers', () => {
  it('covers all 13 owner dashboard tabs across drawer groups without duplicates', () => {
    const allItems = OWNER_DRAWER_GROUPS.flatMap((g) => g.items);
    const unique = new Set(allItems);
    assert.equal(allItems.length, 13);
    assert.equal(unique.size, 13);
    for (const primary of OWNER_BOTTOM_PRIMARY_TABS) {
      assert.ok(unique.has(primary), `Primary tab ${primary} should be present in drawer`);
    }
  });

  it('highlights Owner More button only when active tab is outside primary bottom tabs', () => {
    for (const primary of OWNER_BOTTOM_PRIMARY_TABS) {
      assert.equal(isOwnerMoreMenuActive(primary), false);
    }
    assert.equal(isOwnerMoreMenuActive('payments'), true);
    assert.equal(isOwnerMoreMenuActive('reports'), true);
    assert.equal(isOwnerMoreMenuActive('settings'), true);
    assert.equal(isOwnerMoreMenuActive('storage'), true);
  });

  it('highlights Parent Menu button only for drawer-only sections', () => {
    for (const primary of PARENT_BOTTOM_PRIMARY_SECTIONS) {
      assert.equal(isParentMoreMenuActive(primary), false);
    }
    assert.equal(isParentMoreMenuActive('attendance'), true);
    assert.equal(isParentMoreMenuActive('assistant'), true);
    assert.equal(isParentMoreMenuActive('contact'), true);
    assert.equal(PARENT_DRAWER_SECTIONS.length, 6);
  });

  it('resolves auth bottom navigation active destination cleanly', () => {
    assert.equal(resolveAuthBottomNavActive('welcome', 'owner'), 'owner');
    assert.equal(resolveAuthBottomNavActive('welcome', 'parent'), 'parent');
    assert.equal(resolveAuthBottomNavActive('owner_login'), 'owner');
    assert.equal(resolveAuthBottomNavActive('parent_login'), 'parent');
    assert.equal(resolveAuthBottomNavActive('calculator'), 'calculator');
  });

  it('formats compact badges cleanly and caps at 99+', () => {
    assert.equal(formatCompactBadge(undefined), null);
    assert.equal(formatCompactBadge(0), null);
    assert.equal(formatCompactBadge(-3), null);
    assert.equal(formatCompactBadge(7), '7');
    assert.equal(formatCompactBadge(99), '99');
    assert.equal(formatCompactBadge(142), '99+');
  });
});
