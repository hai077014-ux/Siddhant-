import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCanvasPerfProfile, createApiDeduplicator } from './perfProfile';

test('computeCanvasPerfProfile caps DPR and paces FPS on low-end Android phones', () => {
  const lowEndPhone = computeCanvasPerfProfile({
    viewportWidth: 390,
    devicePixelRatio: 3,
    hardwareConcurrency: 4,
  });
  assert.equal(lowEndPhone.tier, 'low');
  assert.equal(lowEndPhone.dpr, 1);
  assert.equal(lowEndPhone.targetFps, 28);
  assert.ok(lowEndPhone.frameIntervalMs >= 35);
});

test('computeCanvasPerfProfile balances high-core phones and desktops smoothly', () => {
  const modernPhone = computeCanvasPerfProfile({
    viewportWidth: 412,
    devicePixelRatio: 3,
    hardwareConcurrency: 8,
  });
  assert.equal(modernPhone.tier, 'balanced');
  assert.equal(modernPhone.dpr, 1.15);
  assert.equal(modernPhone.targetFps, 36);

  const desktop = computeCanvasPerfProfile({
    viewportWidth: 1440,
    devicePixelRatio: 2,
    hardwareConcurrency: 8,
  });
  assert.equal(desktop.tier, 'high');
  assert.equal(desktop.dpr, 1.25);
  assert.equal(desktop.targetFps, 45);
});

test('computeCanvasPerfProfile respects reduced motion and scroll burst pacing', () => {
  const reduced = computeCanvasPerfProfile({
    viewportWidth: 1440,
    devicePixelRatio: 2,
    hardwareConcurrency: 8,
    prefersReducedMotion: true,
  });
  assert.equal(reduced.tier, 'low');
  assert.equal(reduced.targetFps, 18);

  const scrolling = computeCanvasPerfProfile({
    viewportWidth: 1440,
    devicePixelRatio: 2,
    hardwareConcurrency: 8,
    isScrolling: true,
  });
  assert.equal(scrolling.targetFps, 24);
});

test('createApiDeduplicator coalesces concurrent identical GET requests', async () => {
  const dedup = createApiDeduplicator();
  let calls = 0;

  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { instituteName: 'Siddhant Mathematics Class' };
  };

  const [a, b, c] = await Promise.all([
    dedup.run('GET:/api/public/config', fetcher),
    dedup.run('GET:/api/public/config', fetcher),
    dedup.run('GET:/api/public/config', fetcher),
  ]);

  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.deepEqual(b, c);
  assert.equal(dedup.size().inFlight, 0);
});

test('createApiDeduplicator honors short TTL cache and invalidation', async () => {
  const dedup = createApiDeduplicator();
  let calls = 0;

  const fetchVal = async () => {
    calls += 1;
    return { v: calls };
  };

  const first = await dedup.run('GET:/api/public/config', fetchVal, { ttlMs: 5000, now: 1000 });
  const second = await dedup.run('GET:/api/public/config', fetchVal, { ttlMs: 5000, now: 4000 });
  assert.equal(calls, 1);
  assert.equal(first.v, 1);
  assert.equal(second.v, 1);

  // After TTL expires
  const third = await dedup.run('GET:/api/public/config', fetchVal, { ttlMs: 5000, now: 7000 });
  assert.equal(calls, 2);
  assert.equal(third.v, 2);

  // Explicit invalidation clears cached entry immediately
  dedup.invalidate('GET:/api/public/config');
  const fourth = await dedup.run('GET:/api/public/config', fetchVal, { ttlMs: 5000, now: 7100 });
  assert.equal(calls, 3);
  assert.equal(fourth.v, 3);
});
