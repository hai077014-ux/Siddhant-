export type CreatureSpecies =
  | 'rainbow_smoke_betta' // 00:00-00:09 Iridescent gold/pink/cyan betta with curling blue-violet smoke tail
  | 'starlight_betta' // 00:10-00:19 Cyan halfmoon betta with purple core & twinkling starlight fin speckles
  | 'galaxy_veil_betta' // 00:20-00:29 Royal sapphire betta with rotating magenta spiral galaxy core
  | 'cyan_moon_jellyfish' // 00:30-00:39 Electric-cyan pulsing dome moon jellyfish with 4 clover gonads
  | 'pearl_pastel_betta' // 00:40-00:49 Pearlescent pink/peach betta with billowing sky-blue & lavender veil fins
  | 'neon_fantail_fish' // 00:51-00:59 Translucent aqua goldfish with neon-pink rim & butterfly multi-lobed fantail
  | 'leafy_ribbon_fish' // 01:01-01:10 Glass-blue skeletal sea-dragon with peach head, glowing ribs & leafy lobes
  | 'prism_swirl_betta' // 01:11-01:20 Vivid gold/turquoise/pink circling betta with looping smoke ribbon wake
  | 'cobalt_glass_fish' // 01:21-01:30 Deep cobalt glass fish with glowing neon-magenta spine & smooth 3D turns
  | 'sapphire_long_jellyfish'; // 01:32-01:38 Deep sapphire umbrella jellyfish with long S-curved oral ribbons

export const ALL_CREATURE_SPECIES: readonly CreatureSpecies[] = [
  'rainbow_smoke_betta',
  'starlight_betta',
  'galaxy_veil_betta',
  'cyan_moon_jellyfish',
  'pearl_pastel_betta',
  'neon_fantail_fish',
  'leafy_ribbon_fish',
  'prism_swirl_betta',
  'cobalt_glass_fish',
  'sapphire_long_jellyfish',
] as const;

export interface SpinePoint {
  x: number;
  y: number;
}

export interface SmokeWispParticle {
  active: boolean;
  creatureId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  alpha: number;
  age: number;
  maxAge: number;
  hue: number; // 210 blue .. 275 violet
  curlPhase: number;
  curlFreq: number;
}

export interface SparkleParticle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  maxAge: number;
  color: string;
  twinkleOffset: number;
}

export interface CreatureState {
  id: number;
  species: CreatureSpecies;
  kind: 'fish' | 'jellyfish';
  x: number;
  y: number;
  z: number; // 3D depth: 0.42 (far) -> 1.0 (near)
  vx: number;
  vy: number;
  vz: number;
  baseSpeed: number;
  baseScale: number;
  angle: number; // 2D movement heading in radians
  facing: number; // smooth 3D horizontal turn factor (-1 left .. +1 right)
  pitch: number; // smooth subtle tilt
  roll: number; // subtle 3D bank roll
  swimPhase: number; // tail/fin/bell wave phase
  swimFreq: number;
  turnTimer: number;
  targetAngle: number;
  targetZ: number;
  pulsePhase: number; // jellyfish contraction cycle
  spine: SpinePoint[];
  wispCooldown: number;
  sparkleCooldown: number;
  accentHue: number;
}

export interface BioluminescentWorld {
  width: number;
  height: number;
  time: number;
  creatures: CreatureState[];
  smokeWisps: SmokeWispParticle[];
  sparkles: SparkleParticle[];
  nextSmokeIndex: number;
  nextSparkleIndex: number;
}

const MIN_Z = 0.44;
const MAX_Z = 1.0;
const SPINE_SEGMENTS = 10;
const SMOKE_POOL_SIZE = 112;
const SPARKLE_POOL_SIZE = 68;

// Deterministic initial choreography so all 10 distinct creatures immediately showcase
// diverse directions, depths, and balanced screen presence without bunching in one corner.
interface SpeciesBlueprint {
  species: CreatureSpecies;
  kind: 'fish' | 'jellyfish';
  nx: number; // normalized 0..1 x
  ny: number; // normalized 0..1 y
  z: number;
  angleDeg: number;
  baseSpeed: number;
  baseScale: number;
  swimFreq: number;
  accentHue: number;
}

const BLUEPRINTS: readonly SpeciesBlueprint[] = [
  {
    species: 'rainbow_smoke_betta',
    kind: 'fish',
    nx: 0.16,
    ny: 0.22,
    z: 0.92,
    angleDeg: 14,
    baseSpeed: 58,
    baseScale: 1.04,
    swimFreq: 4.8,
    accentHue: 235,
  },
  {
    species: 'starlight_betta',
    kind: 'fish',
    nx: 0.82,
    ny: 0.24,
    z: 0.96,
    angleDeg: 168,
    baseSpeed: 46,
    baseScale: 1.12,
    swimFreq: 3.4,
    accentHue: 198,
  },
  {
    species: 'galaxy_veil_betta',
    kind: 'fish',
    nx: 0.56,
    ny: 0.14,
    z: 0.88,
    angleDeg: 192,
    baseSpeed: 40,
    baseScale: 1.14,
    swimFreq: 3.1,
    accentHue: 278,
  },
  {
    species: 'cyan_moon_jellyfish',
    kind: 'jellyfish',
    nx: 0.12,
    ny: 0.76,
    z: 0.86,
    angleDeg: -66,
    baseSpeed: 30,
    baseScale: 0.96,
    swimFreq: 2.35,
    accentHue: 192,
  },
  {
    species: 'pearl_pastel_betta',
    kind: 'fish',
    nx: 0.86,
    ny: 0.68,
    z: 0.84,
    angleDeg: -158,
    baseSpeed: 50,
    baseScale: 1.06,
    swimFreq: 3.9,
    accentHue: 325,
  },
  {
    species: 'neon_fantail_fish',
    kind: 'fish',
    nx: 0.28,
    ny: 0.86,
    z: 0.78,
    angleDeg: -16,
    baseSpeed: 54,
    baseScale: 0.96,
    swimFreq: 5.2,
    accentHue: 186,
  },
  {
    species: 'leafy_ribbon_fish',
    kind: 'fish',
    nx: 0.72,
    ny: 0.84,
    z: 0.72,
    angleDeg: 196,
    baseSpeed: 44,
    baseScale: 1.04,
    swimFreq: 4.1,
    accentHue: 204,
  },
  {
    species: 'prism_swirl_betta',
    kind: 'fish',
    nx: 0.44,
    ny: 0.78,
    z: 0.9,
    angleDeg: -34,
    baseSpeed: 64,
    baseScale: 0.95,
    swimFreq: 5.4,
    accentHue: 255,
  },
  {
    species: 'cobalt_glass_fish',
    kind: 'fish',
    nx: 0.08,
    ny: 0.48,
    z: 0.68,
    angleDeg: -8,
    baseSpeed: 62,
    baseScale: 0.9,
    swimFreq: 5.8,
    accentHue: 222,
  },
  {
    species: 'sapphire_long_jellyfish',
    kind: 'jellyfish',
    nx: 0.9,
    ny: 0.46,
    z: 0.92,
    angleDeg: -112,
    baseSpeed: 28,
    baseScale: 1.02,
    swimFreq: 2.05,
    accentHue: 214,
  },
];

function wrapAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, factor: number): number {
  const diff = wrapAngle(target - current);
  return wrapAngle(current + diff * factor);
}

function deterministicHash(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function getResponsiveScaleFactor(width: number): number {
  if (width < 480) return 0.66;
  if (width < 768) return 0.78;
  if (width < 1100) return 0.9;
  return 1.0;
}

export function createBioluminescentWorld(width: number, height: number): BioluminescentWorld {
  const safeW = Math.max(320, width);
  const safeH = Math.max(320, height);

  const creatures: CreatureState[] = BLUEPRINTS.map((bp, idx) => {
    const angle = (bp.angleDeg * Math.PI) / 180;
    const x = bp.nx * safeW;
    const y = bp.ny * safeH;
    const vx = Math.cos(angle) * bp.baseSpeed;
    const vy = Math.sin(angle) * bp.baseSpeed;
    const facing = Math.cos(angle) >= 0 ? 1 : -1;

    const spine: SpinePoint[] = [];
    for (let s = 0; s < SPINE_SEGMENTS; s++) {
      spine.push({
        x: x - Math.cos(angle) * s * 8,
        y: y - Math.sin(angle) * s * 8,
      });
    }

    return {
      id: idx + 1,
      species: bp.species,
      kind: bp.kind,
      x,
      y,
      z: bp.z,
      vx,
      vy,
      vz: 0,
      baseSpeed: bp.baseSpeed,
      baseScale: bp.baseScale,
      angle,
      facing,
      pitch: 0,
      roll: 0,
      swimPhase: idx * 1.17,
      swimFreq: bp.swimFreq,
      turnTimer: 2.2 + (idx % 4) * 1.4,
      targetAngle: angle,
      targetZ: bp.z,
      pulsePhase: idx * 1.9,
      spine,
      wispCooldown: 0,
      sparkleCooldown: 0,
      accentHue: bp.accentHue,
    };
  });

  const smokeWisps: SmokeWispParticle[] = Array.from({ length: SMOKE_POOL_SIZE }, () => ({
    active: false,
    creatureId: 0,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: 10,
    alpha: 0,
    age: 0,
    maxAge: 1,
    hue: 230,
    curlPhase: 0,
    curlFreq: 2,
  }));

  const sparkles: SparkleParticle[] = Array.from({ length: SPARKLE_POOL_SIZE }, () => ({
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 1.5,
    age: 0,
    maxAge: 1,
    color: '#7dd3fc',
    twinkleOffset: 0,
  }));

  return {
    width: safeW,
    height: safeH,
    time: 0,
    creatures,
    smokeWisps,
    sparkles,
    nextSmokeIndex: 0,
    nextSparkleIndex: 0,
  };
}

export function resizeBioluminescentWorld(
  world: BioluminescentWorld,
  width: number,
  height: number
): void {
  const safeW = Math.max(320, width);
  const safeH = Math.max(320, height);
  const scaleX = safeW / Math.max(1, world.width);
  const scaleY = safeH / Math.max(1, world.height);
  world.width = safeW;
  world.height = safeH;

  for (const c of world.creatures) {
    c.x = Math.max(-120, Math.min(safeW + 120, c.x * scaleX));
    c.y = Math.max(-120, Math.min(safeH + 120, c.y * scaleY));
    for (const pt of c.spine) {
      pt.x *= scaleX;
      pt.y *= scaleY;
    }
  }
}

export function applyScrollParallax(world: BioluminescentWorld, deltaScrollY: number): void {
  if (!Number.isFinite(deltaScrollY) || deltaScrollY === 0) return;
  const clamped = Math.max(-140, Math.min(140, deltaScrollY));
  for (const c of world.creatures) {
    const parallax = 0.08 + (c.z - MIN_Z) * 0.18;
    const dy = -clamped * parallax;
    c.y += dy;
    if (c.y < -150) c.y += world.height + 300;
    if (c.y > world.height + 150) c.y -= world.height + 300;
    for (const pt of c.spine) {
      pt.y += dy;
    }
  }
}

function emitSmokeWisp(
  world: BioluminescentWorld,
  creatureId: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  angle: number,
  hue: number,
  scale: number,
  seed: number
) {
  const p = world.smokeWisps[world.nextSmokeIndex];
  world.nextSmokeIndex = (world.nextSmokeIndex + 1) % world.smokeWisps.length;
  p.active = true;
  p.creatureId = creatureId;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.angle = angle;
  p.radius = (11 + deterministicHash(seed) * 11) * scale;
  p.alpha = 0.15 + deterministicHash(seed + 1.3) * 0.1;
  p.age = 0;
  p.maxAge = 1.45 + deterministicHash(seed + 2.7) * 1.15;
  p.hue = hue + (deterministicHash(seed + 4.1) - 0.5) * 32;
  p.curlPhase = deterministicHash(seed + 5.9) * Math.PI * 2;
  p.curlFreq = 1.9 + deterministicHash(seed + 7.2) * 2.0;
}

function emitSparkle(
  world: BioluminescentWorld,
  x: number,
  y: number,
  vx: number,
  vy: number,
  color: string,
  scale: number,
  seed: number
) {
  const p = world.sparkles[world.nextSparkleIndex];
  world.nextSparkleIndex = (world.nextSparkleIndex + 1) % world.sparkles.length;
  p.active = true;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.size = (1.1 + deterministicHash(seed) * 2.1) * scale;
  p.age = 0;
  p.maxAge = 1.1 + deterministicHash(seed + 3.1) * 1.4;
  p.color = color;
  p.twinkleOffset = deterministicHash(seed + 6.4) * Math.PI * 2;
}

export function stepBioluminescentWorld(
  world: BioluminescentWorld,
  rawDt: number,
  options?: { reducedMotion?: boolean }
): void {
  const dt = Math.max(0.001, Math.min(rawDt, 0.05)) * (options?.reducedMotion ? 0.28 : 1);
  world.time += dt;
  const respScale = getResponsiveScaleFactor(world.width);
  const margin = 135 * respScale;

  for (const c of world.creatures) {
    c.turnTimer -= dt;
    const seedBase = c.id * 19.73 + Math.floor(world.time * 2.3);

    if (c.turnTimer <= 0) {
      if (c.kind === 'jellyfish') {
        // Jellyfish drift gracefully upward/diagonally or gently arc across the viewport
        const driftChoice = deterministicHash(seedBase + 0.5);
        const targetDeg = -145 + driftChoice * 110; // upward/diagonal arc
        c.targetAngle = (targetDeg * Math.PI) / 180;
        c.turnTimer = 3.8 + deterministicHash(seedBase + 1.1) * 3.5;
      } else if (c.species === 'prism_swirl_betta' || c.species === 'cobalt_glass_fish') {
        // Active 3D dancers perform graceful sweeping turns & reversals (matching 01:12-01:30)
        const turnDelta = (deterministicHash(seedBase + 2.3) - 0.5) * Math.PI * 1.35;
        c.targetAngle = wrapAngle(c.angle + turnDelta);
        c.turnTimer = 2.6 + deterministicHash(seedBase + 3.7) * 2.8;
      } else {
        // Graceful fish cruise smoothly in varied directions with gentle curvature
        const turnDelta = (deterministicHash(seedBase + 4.9) - 0.5) * 1.15;
        c.targetAngle = wrapAngle(c.angle + turnDelta);
        // Keep fish mostly flowing diagonally/horizontally rather than diving straight vertically
        const sinA = Math.sin(c.targetAngle);
        if (Math.abs(sinA) > 0.72) {
          c.targetAngle = Math.atan2(Math.sign(sinA) * 0.52, Math.cos(c.targetAngle) || 0.85);
        }
        c.turnTimer = 3.2 + deterministicHash(seedBase + 6.1) * 3.6;
      }

      // Smoothly vary 3D depth layer
      c.targetZ = MIN_Z + deterministicHash(seedBase + 8.3) * (MAX_Z - MIN_Z);
    }

    // Softly steer back inward when far outside viewport edges or wrap smoothly for jellyfish
    if (c.kind === 'jellyfish') {
      if (c.y < -margin) {
        c.y = world.height + margin * 0.85;
        c.x = (0.12 + deterministicHash(seedBase + 11.1) * 0.76) * world.width;
      } else if (c.y > world.height + margin) {
        c.y = -margin * 0.85;
      }
      if (c.x < -margin) c.x = world.width + margin * 0.85;
      if (c.x > world.width + margin) c.x = -margin * 0.85;
    } else {
      const edgePad = 48;
      if (c.x < -margin) {
        c.x = world.width + margin * 0.82;
        c.y = (0.12 + deterministicHash(seedBase + 13.7) * 0.76) * world.height;
        for (const pt of c.spine) {
          pt.x = c.x;
          pt.y = c.y;
        }
      } else if (c.x > world.width + margin) {
        c.x = -margin * 0.82;
        c.y = (0.12 + deterministicHash(seedBase + 15.2) * 0.76) * world.height;
        for (const pt of c.spine) {
          pt.x = c.x;
          pt.y = c.y;
        }
      }
      if (c.y < edgePad) {
        c.targetAngle = Math.atan2(Math.abs(Math.sin(c.targetAngle)) + 0.25, Math.cos(c.targetAngle));
      } else if (c.y > world.height - edgePad) {
        c.targetAngle = Math.atan2(-Math.abs(Math.sin(c.targetAngle)) - 0.25, Math.cos(c.targetAngle));
      }
    }

    // Smooth angular steering and 3D depth interpolation
    const steerRate = c.kind === 'jellyfish' ? 0.65 : 1.35;
    c.angle = lerpAngle(c.angle, c.targetAngle, Math.min(1, dt * steerRate));
    c.z += (c.targetZ - c.z) * Math.min(1, dt * 0.45);
    c.z = Math.max(MIN_Z, Math.min(MAX_Z, c.z));

    // Advance swimming wave or jellyfish propulsion pulse
    c.swimPhase += dt * c.swimFreq;
    c.pulsePhase += dt * c.swimFreq;

    let speedFactor = 1.0;
    if (c.kind === 'jellyfish') {
      // Authentic jellyfish burst propulsion on bell contraction, relaxed glide between beats
      const pulseWave = Math.sin(c.pulsePhase);
      speedFactor = 0.48 + Math.max(0, pulseWave) * 1.18;
    } else {
      // Gentle speed modulation synchronized with tail strokes
      speedFactor = 0.86 + Math.sin(c.swimPhase * 0.7) * 0.18;
    }

    const depthSpeed = 0.65 + c.z * 0.48;
    const speed = c.baseSpeed * speedFactor * depthSpeed * (0.78 + respScale * 0.22);

    // Subtle organic sinusoidal lateral weave perpendicular to heading
    const weaveAmp = c.kind === 'jellyfish' ? 8 : 11;
    const perpX = -Math.sin(c.angle);
    const perpY = Math.cos(c.angle);
    const weave = Math.cos(c.swimPhase * 0.65) * weaveAmp * dt;

    c.vx = Math.cos(c.angle) * speed;
    c.vy = Math.sin(c.angle) * speed;
    c.x += c.vx * dt + perpX * weave;
    c.y += c.vy * dt + perpY * weave;

    // Smooth 3D yaw facing factor (-1 left .. +1 right) for natural turning foreshortening
    const desiredFacing = Math.cos(c.angle);
    c.facing += (desiredFacing - c.facing) * Math.min(1, dt * 3.2);
    c.pitch = Math.sin(c.angle) * 0.45;
    c.roll = Math.sin(c.swimPhase * 0.5) * 0.14;

    // Update articulated spine chain for fish (trailing body & ribbon tails)
    if (c.spine.length > 0) {
      c.spine[0].x = c.x;
      c.spine[0].y = c.y;
      const segSpacing = 7.5 * c.baseScale * c.z * respScale;
      for (let i = 1; i < c.spine.length; i++) {
        const prev = c.spine[i - 1];
        const curr = c.spine[i];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        // Inject natural traveling wave down the spine
        const wave = Math.sin(c.swimPhase * 1.15 - i * 0.55) * (0.28 + i * 0.16);
        const nx = dx / dist;
        const ny = dy / dist;
        curr.x = prev.x + nx * segSpacing - ny * wave;
        curr.y = prev.y + ny * segSpacing + nx * wave;
      }
    }

    // Emit ethereal smoke wisps for Rainbow Smoke Betta (00:00) & Prism Swirl Betta (01:11)
    if (c.species === 'rainbow_smoke_betta' || c.species === 'prism_swirl_betta') {
      c.wispCooldown -= dt;
      if (c.wispCooldown <= 0) {
        c.wispCooldown = c.species === 'prism_swirl_betta' ? 0.045 : 0.055;
        const tailPt = c.spine[Math.min(5, c.spine.length - 1)] || { x: c.x, y: c.y };
        emitSmokeWisp(
          world,
          c.id,
          tailPt.x,
          tailPt.y,
          -c.vx * 0.14 + (deterministicHash(world.time * 11 + c.id) - 0.5) * 10,
          -c.vy * 0.14 - 4 + (deterministicHash(world.time * 13 + c.id) - 0.5) * 10,
          c.angle,
          c.species === 'prism_swirl_betta' ? 255 : 225,
          c.z * respScale,
          world.time * 17 + c.id
        );
      }
    }

    // Emit twinkling bioluminescent stardust particles for cosmic/starlight/jellyfish creatures
    if (
      c.species === 'starlight_betta' ||
      c.species === 'galaxy_veil_betta' ||
      c.species === 'cyan_moon_jellyfish' ||
      c.species === 'sapphire_long_jellyfish'
    ) {
      c.sparkleCooldown -= dt;
      if (c.sparkleCooldown <= 0) {
        c.sparkleCooldown = 0.18;
        const spread = 24 * c.z * respScale;
        const ox = (deterministicHash(world.time * 9 + c.id) - 0.5) * spread;
        const oy = (deterministicHash(world.time * 13 + c.id * 3) - 0.5) * spread;
        const color =
          c.species === 'galaxy_veil_betta'
            ? '#f0abfc'
            : c.species === 'starlight_betta'
            ? '#67e8f9'
            : '#bae6fd';
        emitSparkle(
          world,
          c.x + ox,
          c.y + oy,
          -c.vx * 0.08,
          -c.vy * 0.08 - 4,
          color,
          c.z * respScale,
          world.time * 23 + c.id
        );
      }
    }
  }

  // Advance curling smoke wisps
  for (const p of world.smokeWisps) {
    if (!p.active) continue;
    p.age += dt;
    if (p.age >= p.maxAge) {
      p.active = false;
      continue;
    }
    const curl = Math.sin(p.curlPhase + p.age * p.curlFreq);
    p.x += (p.vx + curl * 11) * dt;
    p.y += (p.vy + Math.cos(p.curlPhase + p.age * p.curlFreq) * 8) * dt;
    p.radius += dt * 5.2;
  }

  // Advance stardust sparkles
  for (const s of world.sparkles) {
    if (!s.active) continue;
    s.age += dt;
    if (s.age >= s.maxAge) {
      s.active = false;
      continue;
    }
    s.x += s.vx * dt;
    s.y += s.vy * dt;
  }
}
