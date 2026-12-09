import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ALL_CREATURE_SPECIES,
  applyScrollParallax,
  createBioluminescentWorld,
  getResponsiveScaleFactor,
  resizeBioluminescentWorld,
  stepBioluminescentWorld,
} from './bioluminescentCreatures.ts';

describe('Bioluminescent 3D creature simulation engine', () => {
  it('spawns all 10 unique fish and jellyfish species from the reference video', () => {
    const world = createBioluminescentWorld(1440, 900);
    assert.equal(world.creatures.length, 10);

    const spawnedSpecies = new Set(world.creatures.map((c) => c.species));
    for (const species of ALL_CREATURE_SPECIES) {
      assert.ok(spawnedSpecies.has(species), `Missing species: ${species}`);
    }

    const jellyfishCount = world.creatures.filter((c) => c.kind === 'jellyfish').length;
    const fishCount = world.creatures.filter((c) => c.kind === 'fish').length;
    assert.equal(jellyfishCount, 2);
    assert.equal(fishCount, 8);
  });

  it('moves all creatures smoothly in 3D without NaN and emits smoke & stardust trails', () => {
    const world = createBioluminescentWorld(1440, 900);
    const initialPositions = world.creatures.map((c) => ({ x: c.x, y: c.y }));

    for (let i = 0; i < 90; i++) {
      stepBioluminescentWorld(world, 1 / 60);
    }

    let movedCount = 0;
    for (let i = 0; i < world.creatures.length; i++) {
      const c = world.creatures[i];
      assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y), 'Creature coordinates must be finite');
      assert.ok(c.z >= 0.44 && c.z <= 1.0, '3D depth z must stay within bounds');
      const dist = Math.hypot(c.x - initialPositions[i].x, c.y - initialPositions[i].y);
      if (dist > 5) movedCount += 1;
    }
    assert.equal(movedCount, 10, 'All 10 creatures should continuously move');

    const activeWisps = world.smokeWisps.filter((w) => w.active).length;
    const activeSparkles = world.sparkles.filter((s) => s.active).length;
    assert.ok(activeWisps > 0, 'Smoke-tail bettas must emit curling smoke wisps');
    assert.ok(activeSparkles > 0, 'Starlight/galaxy/jellyfish creatures must emit sparkles');
  });

  it('handles viewport resizing, mobile scaling, and scroll parallax safely', () => {
    const world = createBioluminescentWorld(1440, 900);
    resizeBioluminescentWorld(world, 390, 844);
    assert.equal(world.width, 390);
    assert.equal(world.height, 844);
    assert.ok(getResponsiveScaleFactor(390) < getResponsiveScaleFactor(1440));

    applyScrollParallax(world, 120);
    for (const c of world.creatures) {
      assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y));
    }
  });
});
