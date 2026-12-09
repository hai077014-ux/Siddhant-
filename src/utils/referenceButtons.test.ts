import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_REFERENCE_BUTTON_VARIANTS,
  classifyButtonVariant,
  computeLaunchGridGeometry,
  sampleRoundedRectPerimeter,
} from './referenceButtons';

test('Reference button classifier covers all 5 exact styles from reference video', () => {
  assert.deepEqual(ALL_REFERENCE_BUTTON_VARIANTS, [
    'continue',
    'subscribe',
    'create',
    'get-started',
    'launch',
  ]);

  assert.equal(classifyButtonVariant({ type: 'submit', textContent: 'Login' }), 'get-started');
  assert.equal(classifyButtonVariant({ textContent: 'Download PDF' }), 'get-started');
  assert.equal(classifyButtonVariant({ textContent: 'Google से संचालक लॉगिन करें' }), 'subscribe');
  assert.equal(classifyButtonVariant({ textContent: 'Pay Fee via PhonePe UPI' }), 'subscribe');
  assert.equal(classifyButtonVariant({ textContent: 'Add New Student' }), 'create');
  assert.equal(classifyButtonVariant({ role: 'tab', textContent: 'संचालक लॉगिन' }), 'create');
  assert.equal(classifyButtonVariant({ textContent: 'वित्तीय कैलकुलेटर' }), 'launch');
  assert.equal(classifyButtonVariant({ textContent: 'Logout' }), 'launch');
  assert.equal(classifyButtonVariant({ textContent: 'हिंदी' }), 'continue');
  assert.equal(classifyButtonVariant({ textContent: 'Cancel' }), 'continue');
});

test('Explicit overrides and exclusions preserve card containers and password eye toggles', () => {
  assert.equal(
    classifyButtonVariant({ explicitVariant: 'subscribe', textContent: 'Cancel' }),
    'subscribe'
  );
  assert.equal(
    classifyButtonVariant({ explicitVariant: 'none', textContent: 'Login' }),
    null
  );
  assert.equal(
    classifyButtonVariant({ ariaLabel: 'Show password', className: 'absolute right-2.5' }),
    null
  );
  assert.equal(
    classifyButtonVariant({ testId: 'student-id-card-12', height: 240, textContent: 'Rahul' }),
    null
  );
  assert.equal(
    classifyButtonVariant({ height: 180, textContent: 'Large card wrapper' }),
    null
  );
});

test('Rounded rect perimeter sampler and launch grid geometry return finite accurate bounds', () => {
  const w = 220;
  const h = 52;
  const r = 26;
  for (let i = 0; i <= 16; i++) {
    const pt = sampleRoundedRectPerimeter(w, h, r, i / 16);
    assert.ok(Number.isFinite(pt.x) && pt.x >= -0.001 && pt.x <= w + 0.001);
    assert.ok(Number.isFinite(pt.y) && pt.y >= -0.001 && pt.y <= h + 0.001);
    const nLen = Math.hypot(pt.nx, pt.ny);
    assert.ok(Math.abs(nLen - 1) < 0.001, 'normal should be unit length');
  }

  const grid = computeLaunchGridGeometry(180, 44, 14);
  assert.equal(grid.cols, 13);
  assert.equal(grid.rows, 4);
  assert.equal(grid.cellSize, 14);
});
