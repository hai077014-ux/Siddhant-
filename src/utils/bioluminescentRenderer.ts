import {
  getResponsiveScaleFactor,
  type BioluminescentWorld,
  type CreatureState,
} from './bioluminescentCreatures';

interface GlowSpriteBank {
  cyan: HTMLCanvasElement;
  violet: HTMLCanvasElement;
  pink: HTMLCanvasElement;
  coral: HTMLCanvasElement;
  blue: HTMLCanvasElement;
  gold: HTMLCanvasElement;
  white: HTMLCanvasElement;
}

function createGlowSprite(innerRgba: string, midRgba: string): HTMLCanvasElement {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.42, midRgba);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
  }
  return c;
}

export function createGlowSpriteBank(): GlowSpriteBank {
  return {
    cyan: createGlowSprite('rgba(165,243,252,0.92)', 'rgba(6,182,212,0.34)'),
    violet: createGlowSprite('rgba(233,213,255,0.9)', 'rgba(168,85,247,0.34)'),
    pink: createGlowSprite('rgba(252,231,243,0.9)', 'rgba(236,72,153,0.34)'),
    coral: createGlowSprite('rgba(255,237,213,0.9)', 'rgba(249,115,22,0.34)'),
    blue: createGlowSprite('rgba(191,219,254,0.92)', 'rgba(37,99,235,0.36)'),
    gold: createGlowSprite('rgba(254,249,195,0.9)', 'rgba(245,158,11,0.32)'),
    white: createGlowSprite('rgba(255,255,255,0.96)', 'rgba(186,230,253,0.32)'),
  };
}

function drawGlow(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  x: number,
  y: number,
  radius: number,
  alpha: number
) {
  if (alpha <= 0.005 || radius <= 0.5) return;
  const prev = ctx.globalAlpha;
  ctx.globalAlpha = prev * alpha;
  ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  ctx.globalAlpha = prev;
}

function drawRealisticEye(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  irisColor: string
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = irisColor;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x + r * 0.14, y, r * 0.58, 0, Math.PI * 2);
  ctx.fillStyle = '#070b14';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x + r * 0.3, y - r * 0.28, r * 0.25, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fill();
}

// Helper for flowing pleated silk veil ribbons used across Betta species
function drawSilkVeilRibbon(
  ctx: CanvasRenderingContext2D,
  phase: number,
  startX: number,
  startY: number,
  length: number,
  widthStart: number,
  widthEnd: number,
  curveBias: number,
  waveAmp: number,
  rays: number,
  fillGrad: CanvasGradient,
  rayColor: string
) {
  const steps = 8;
  const upper: Array<[number, number]> = [];
  const lower: Array<[number, number]> = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = startX - t * length;
    const wave = Math.sin(phase - t * 3.4) * waveAmp * (0.2 + t * 1.15);
    const wave2 = Math.cos(phase * 0.7 - t * 4.6) * waveAmp * 0.35 * t;
    const cy = startY + curveBias * t * t + wave + wave2;
    const halfW = widthStart * (1 - t) + widthEnd * Math.pow(t, 0.75);
    upper.push([px, cy - halfW]);
    lower.push([px, cy + halfW]);
  }

  ctx.beginPath();
  ctx.moveTo(upper[0][0], upper[0][1]);
  for (let i = 1; i < upper.length; i++) {
    ctx.lineTo(upper[i][0], upper[i][1]);
  }
  for (let i = lower.length - 1; i >= 0; i--) {
    ctx.lineTo(lower[i][0], lower[i][1]);
  }
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // Delicate luminous fin rays
  ctx.strokeStyle = rayColor;
  ctx.lineWidth = 0.85;
  for (let r = 0; r < rays; r++) {
    const frac = rays === 1 ? 0.5 : r / (rays - 1);
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const ux = upper[i][0];
      const uy = upper[i][1];
      const ly = lower[i][1];
      const py = uy + (ly - uy) * frac;
      if (i === 0) ctx.moveTo(ux, py);
      else ctx.lineTo(ux, py);
    }
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// 1. Rainbow Smoke-Tail Betta (00:00-00:09) & 8. Prism Swirl Betta (01:11-01:20)
// ---------------------------------------------------------------------------
function drawRainbowSmokeBetta(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank,
  isPrismSwirl: boolean
) {
  const p = c.swimPhase;
  const tailLen = isPrismSwirl ? 68 : 78;

  // Ambient aura behind veil
  drawGlow(ctx, isPrismSwirl ? sprites.violet : sprites.blue, -24, 0, 52, 0.36);

  // Flowing multi-strand electric blue -> violet silk veil tail
  const tailGrad1 = ctx.createLinearGradient(-16, 0, -16 - tailLen, 0);
  tailGrad1.addColorStop(0, isPrismSwirl ? 'rgba(244,114,182,0.78)' : 'rgba(192,132,252,0.76)');
  tailGrad1.addColorStop(0.38, isPrismSwirl ? 'rgba(129,140,248,0.68)' : 'rgba(56,189,248,0.72)');
  tailGrad1.addColorStop(0.75, 'rgba(139,92,246,0.36)');
  tailGrad1.addColorStop(1, 'rgba(99,102,241,0)');

  drawSilkVeilRibbon(
    ctx,
    p,
    -14,
    -2,
    tailLen,
    4,
    22,
    -10,
    13,
    6,
    tailGrad1,
    'rgba(191,219,254,0.38)'
  );

  // Secondary lower billowing smoke ribbon
  const tailGrad2 = ctx.createLinearGradient(-12, 4, -12 - tailLen * 0.9, 18);
  tailGrad2.addColorStop(0, 'rgba(56,189,248,0.72)');
  tailGrad2.addColorStop(0.45, 'rgba(168,85,247,0.52)');
  tailGrad2.addColorStop(1, 'rgba(56,189,248,0)');
  drawSilkVeilRibbon(
    ctx,
    p + 1.1,
    -10,
    4,
    tailLen * 0.92,
    3,
    17,
    14,
    11,
    4,
    tailGrad2,
    'rgba(165,243,252,0.34)'
  );

  // Flowing dorsal ribbon crest
  const dorsalGrad = ctx.createLinearGradient(2, -6, -48, -22);
  dorsalGrad.addColorStop(0, 'rgba(34,211,238,0.85)');
  dorsalGrad.addColorStop(0.6, 'rgba(96,165,250,0.55)');
  dorsalGrad.addColorStop(1, 'rgba(168,85,247,0)');
  drawSilkVeilRibbon(
    ctx,
    p + 0.6,
    4,
    -7,
    46,
    2.5,
    10,
    -14,
    7,
    3,
    dorsalGrad,
    'rgba(224,242,254,0.4)'
  );

  // Delicate ventral fins
  ctx.beginPath();
  ctx.moveTo(8, 7);
  ctx.quadraticCurveTo(
    -4,
    18 + Math.sin(p * 1.4) * 4,
    -26,
    18 + Math.cos(p * 1.2) * 5
  );
  ctx.quadraticCurveTo(-8, 12, -2, 6);
  ctx.closePath();
  ctx.fillStyle = 'rgba(56,189,248,0.68)';
  ctx.fill();

  // Sleek iridescent rainbow body (gold belly -> coral-pink mid -> turquoise dorsal)
  const bodyGrad = ctx.createLinearGradient(24, -10, -18, 12);
  if (isPrismSwirl) {
    bodyGrad.addColorStop(0, '#fde047');
    bodyGrad.addColorStop(0.28, '#22d3ee');
    bodyGrad.addColorStop(0.58, '#fb7185');
    bodyGrad.addColorStop(1, '#a855f7');
  } else {
    bodyGrad.addColorStop(0, '#22d3ee');
    bodyGrad.addColorStop(0.32, '#ec4899');
    bodyGrad.addColorStop(0.68, '#fbbf24');
    bodyGrad.addColorStop(1, '#8b5cf6');
  }

  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.bezierCurveTo(18, -11, -6, -10, -20, -2);
  ctx.lineTo(-20, 3);
  ctx.bezierCurveTo(-6, 11, 16, 10, 28, 0);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Golden belly sheen
  const bellyGrad = ctx.createLinearGradient(22, 4, -12, 8);
  bellyGrad.addColorStop(0, 'rgba(254,240,138,0.85)');
  bellyGrad.addColorStop(0.65, 'rgba(251,146,60,0.55)');
  bellyGrad.addColorStop(1, 'rgba(236,72,153,0)');
  ctx.beginPath();
  ctx.moveTo(24, 1);
  ctx.quadraticCurveTo(6, 10, -14, 4);
  ctx.quadraticCurveTo(4, 5, 24, 1);
  ctx.fillStyle = bellyGrad;
  ctx.fill();

  // Iridescent cyan dorsal highlight
  ctx.beginPath();
  ctx.moveTo(22, -2);
  ctx.quadraticCurveTo(4, -10, -16, -3);
  ctx.strokeStyle = 'rgba(103,232,249,0.85)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  drawRealisticEye(ctx, 19, -1.5, 3.1, '#fde68a');
}

// ---------------------------------------------------------------------------
// 2. Starlight Constellation Cyan-Violet Betta (00:10-00:19)
// ---------------------------------------------------------------------------
function drawStarlightBetta(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank,
  time: number
) {
  const p = c.swimPhase;
  drawGlow(ctx, sprites.violet, -6, 0, 38, 0.52);
  drawGlow(ctx, sprites.cyan, -18, -4, 56, 0.34);

  // Huge scalloped dorsal veil fan
  const dorsalGrad = ctx.createRadialGradient(-4, -6, 4, -18, -28, 52);
  dorsalGrad.addColorStop(0, 'rgba(168,85,247,0.68)');
  dorsalGrad.addColorStop(0.45, 'rgba(14,165,233,0.72)');
  dorsalGrad.addColorStop(0.85, 'rgba(56,189,248,0.55)');
  dorsalGrad.addColorStop(1, 'rgba(186,230,253,0.18)');

  ctx.beginPath();
  ctx.moveTo(8, -8);
  const dSteps = 12;
  for (let i = 0; i <= dSteps; i++) {
    const t = i / dSteps;
    const x = 8 - t * 62;
    const arch = Math.sin(t * Math.PI) * 34;
    const scallop = Math.sin(t * Math.PI * 7 + p) * 2.6;
    const wave = Math.sin(p - t * 3.1) * 5.5 * t;
    ctx.lineTo(x, -9 - arch + scallop + wave);
  }
  ctx.lineTo(-28, -4);
  ctx.closePath();
  ctx.fillStyle = dorsalGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(186,230,253,0.62)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Huge halfmoon scalloped caudal tail fin
  const tailGrad = ctx.createRadialGradient(-20, 0, 4, -46, 2, 48);
  tailGrad.addColorStop(0, 'rgba(192,132,252,0.82)');
  tailGrad.addColorStop(0.4, 'rgba(6,182,212,0.74)');
  tailGrad.addColorStop(0.85, 'rgba(56,189,248,0.48)');
  tailGrad.addColorStop(1, 'rgba(224,242,254,0.2)');

  ctx.beginPath();
  ctx.moveTo(-18, -7);
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const ang = -1.1 + t * 2.2;
    const r = 44 + Math.sin(t * Math.PI * 5 + p) * 5.5;
    const sway = Math.sin(p - t * 2.4) * 7;
    const px = -20 - Math.cos(ang) * r;
    const py = Math.sin(ang) * r * 0.92 + sway;
    ctx.lineTo(px, py);
  }
  ctx.lineTo(-18, 8);
  ctx.closePath();
  ctx.fillStyle = tailGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(165,243,252,0.58)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Flowing anal lower veil fin
  const analGrad = ctx.createLinearGradient(-4, 6, -42, 34);
  analGrad.addColorStop(0, 'rgba(56,189,248,0.72)');
  analGrad.addColorStop(0.65, 'rgba(14,165,233,0.56)');
  analGrad.addColorStop(1, 'rgba(165,243,252,0.22)');
  ctx.beginPath();
  ctx.moveTo(10, 9);
  ctx.bezierCurveTo(2, 30, -24, 38 + Math.sin(p) * 5, -42, 24 + Math.cos(p) * 6);
  ctx.lineTo(-22, 6);
  ctx.closePath();
  ctx.fillStyle = analGrad;
  ctx.fill();

  // Delicate radial fin rays
  ctx.strokeStyle = 'rgba(224,242,254,0.28)';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 8; i++) {
    const a = -0.9 + (i / 7) * 1.8;
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(-20 - Math.cos(a) * 40, Math.sin(a) * 36 + Math.sin(p - i * 0.5) * 4);
    ctx.stroke();
  }

  // Translucent cyan crystalline body with orchid-violet core
  const bodyGrad = ctx.createRadialGradient(-4, 0, 2, 4, 0, 32);
  bodyGrad.addColorStop(0, 'rgba(216,180,254,0.92)');
  bodyGrad.addColorStop(0.42, 'rgba(56,189,248,0.86)');
  bodyGrad.addColorStop(1, 'rgba(14,116,144,0.78)');

  ctx.beginPath();
  ctx.moveTo(29, -1);
  ctx.bezierCurveTo(18, -14, -8, -13, -24, -4);
  ctx.lineTo(-24, 5);
  ctx.bezierCurveTo(-8, 15, 16, 13, 29, -1);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Twinkling constellation starlight speckles scattered across fins & tail
  const stars = [
    [-46, -14], [-34, -24], [-18, -28], [-54, 4], [-42, 16],
    [-28, 22], [-10, 22], [-36, -6], [-50, -4], [-22, -16],
    [-12, 4], [-30, 8], [-48, 14], [-6, -20],
  ];
  for (let i = 0; i < stars.length; i++) {
    const [sx, sy] = stars[i];
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 3.4 + i * 1.7));
    const swayY = Math.sin(p - i * 0.6) * 2.2;
    ctx.beginPath();
    ctx.arc(sx, sy + swayY, 1.0 + tw * 1.25, 0, Math.PI * 2);
    ctx.fillStyle = i % 3 === 0 ? `rgba(240,171,252,${tw})` : `rgba(207,250,254,${tw})`;
    ctx.fill();
  }

  drawRealisticEye(ctx, 21, -2.5, 2.8, '#bae6fd');
}

// ---------------------------------------------------------------------------
// 3. Cosmic Spiral-Galaxy Veil Betta (00:20-00:29)
// ---------------------------------------------------------------------------
function drawGalaxyVeilBetta(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank,
  time: number
) {
  const p = c.swimPhase;
  drawGlow(ctx, sprites.pink, 0, 0, 32, 0.58);
  drawGlow(ctx, sprites.blue, -12, 0, 58, 0.36);

  // Ruffled sapphire dorsal curtain fin
  const ruffleGradTop = ctx.createLinearGradient(10, -8, -40, -34);
  ruffleGradTop.addColorStop(0, 'rgba(30,64,175,0.68)');
  ruffleGradTop.addColorStop(0.65, 'rgba(14,165,233,0.62)');
  ruffleGradTop.addColorStop(1, 'rgba(125,211,252,0.82)');

  ctx.beginPath();
  ctx.moveTo(22, -6);
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const x = 22 - t * 84;
    const wave = Math.sin(t * Math.PI * 3.2 - p * 1.1) * 7.5;
    const height = Math.sin(t * Math.PI) * 24 + 5;
    ctx.lineTo(x, -6 - height + wave);
  }
  ctx.lineTo(-56, -2);
  ctx.closePath();
  ctx.fillStyle = ruffleGradTop;
  ctx.fill();
  ctx.strokeStyle = 'rgba(186,230,253,0.72)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Ruffled sapphire ventral curtain fin
  const ruffleGradBot = ctx.createLinearGradient(16, 8, -46, 36);
  ruffleGradBot.addColorStop(0, 'rgba(29,78,216,0.68)');
  ruffleGradBot.addColorStop(0.65, 'rgba(14,165,233,0.6)');
  ruffleGradBot.addColorStop(1, 'rgba(125,211,252,0.82)');

  ctx.beginPath();
  ctx.moveTo(22, 6);
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const x = 22 - t * 80;
    const wave = Math.cos(t * Math.PI * 3.4 - p * 1.1) * 7;
    const height = Math.sin(t * Math.PI) * 25 + 4;
    ctx.lineTo(x, 6 + height + wave);
  }
  ctx.lineTo(-54, 4);
  ctx.closePath();
  ctx.fillStyle = ruffleGradBot;
  ctx.fill();
  ctx.strokeStyle = 'rgba(186,230,253,0.68)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Regal elongated sapphire translucent torso
  const bodyGrad = ctx.createLinearGradient(34, 0, -54, 0);
  bodyGrad.addColorStop(0, 'rgba(186,230,253,0.88)');
  bodyGrad.addColorStop(0.28, 'rgba(56,189,248,0.82)');
  bodyGrad.addColorStop(0.55, 'rgba(99,102,241,0.78)');
  bodyGrad.addColorStop(1, 'rgba(14,165,233,0.62)');

  ctx.beginPath();
  ctx.moveTo(36, 0);
  ctx.bezierCurveTo(22, -13, -12, -13, -58, -4 + Math.sin(p) * 5);
  ctx.lineTo(-64, 1 + Math.sin(p) * 6);
  ctx.bezierCurveTo(-18, 13, 20, 12, 36, 0);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Rotating Spiral Galaxy Nebula inside the torso!
  ctx.save();
  ctx.translate(-2, 1);
  ctx.scale(1.35, 0.72);
  ctx.rotate(time * 0.65);

  for (let arm = 0; arm < 2; arm++) {
    ctx.beginPath();
    for (let s = 0; s <= 18; s++) {
      const t = s / 18;
      const theta = arm * Math.PI + t * Math.PI * 2.1;
      const r = 1.5 + t * 14;
      const gx = Math.cos(theta) * r;
      const gy = Math.sin(theta) * r;
      if (s === 0) ctx.moveTo(gx, gy);
      else ctx.lineTo(gx, gy);
    }
    ctx.strokeStyle = arm === 0 ? 'rgba(244,114,182,0.85)' : 'rgba(192,132,252,0.82)';
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // Bright luminous galactic core
  drawGlow(ctx, sprites.white, 0, 0, 10, 0.95);
  ctx.restore();

  // Micro stardust orbiting inside the ruffles
  for (let i = 0; i < 8; i++) {
    const sx = -8 - i * 5.5;
    const sy = Math.sin(i * 2.1 + time) * 14;
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * 2.8 + i));
    ctx.fillStyle = `rgba(245,208,254,${tw})`;
    ctx.fillRect(sx, sy, 1.5, 1.5);
  }

  drawRealisticEye(ctx, 27, -2, 2.4, '#e0f2fe');
}

// ---------------------------------------------------------------------------
// 4. Electric-Cyan Moon Jellyfish (00:30-00:39)
// ---------------------------------------------------------------------------
function drawCyanMoonJellyfish(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank
) {
  const pulse = Math.sin(c.pulsePhase); // -1 relaxed dome .. +1 contracted flare
  const bellRx = 31 + pulse * 6.5;
  const bellRy = 20 - pulse * 5.2;
  const rimFlare = Math.max(0, pulse) * 9;

  drawGlow(ctx, sprites.cyan, 0, -4, 54, 0.42 + Math.max(0, pulse) * 0.22);

  // Delicate fringed short marginal tentacle curtains trailing below (+y is down in jelly local coords)
  for (let i = -7; i <= 7; i++) {
    const frac = i / 7;
    const tx = frac * (bellRx * 0.88);
    const len = 18 + (1 - Math.abs(frac)) * 18 + Math.sin(c.pulsePhase - Math.abs(i) * 0.5) * 4;
    const sway = Math.sin(c.pulsePhase * 1.15 - i * 0.55) * 6;
    ctx.beginPath();
    ctx.moveTo(tx, 6);
    ctx.quadraticCurveTo(tx + sway * 0.6, 6 + len * 0.55, tx + sway, 6 + len);
    ctx.strokeStyle = 'rgba(103,232,249,0.52)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // Translucent glowing cyan bell dome
  const bellGrad = ctx.createRadialGradient(0, -bellRy * 0.35, 3, 0, 2, bellRx * 1.15);
  bellGrad.addColorStop(0, 'rgba(224,247,255,0.72)');
  bellGrad.addColorStop(0.45, 'rgba(6,182,212,0.52)');
  bellGrad.addColorStop(0.82, 'rgba(2,132,199,0.72)');
  bellGrad.addColorStop(1, 'rgba(103,232,249,0.94)');

  ctx.beginPath();
  ctx.moveTo(-bellRx, 6 - rimFlare * 0.45);
  ctx.bezierCurveTo(
    -bellRx * 1.02,
    -bellRy * 1.35,
    bellRx * 1.02,
    -bellRy * 1.35,
    bellRx,
    6 - rimFlare * 0.45
  );
  ctx.quadraticCurveTo(0, 14 + pulse * 3, -bellRx, 6 - rimFlare * 0.45);
  ctx.closePath();
  ctx.fillStyle = bellGrad;
  ctx.fill();

  // Bright electric rim outline
  ctx.strokeStyle = 'rgba(165,243,252,0.92)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Internal radial striations
  ctx.strokeStyle = 'rgba(224,242,254,0.34)';
  ctx.lineWidth = 0.85;
  for (let i = -5; i <= 5; i++) {
    const frac = i / 5;
    ctx.beginPath();
    ctx.moveTo(frac * 8, -bellRy * 0.65);
    ctx.quadraticCurveTo(frac * bellRx * 0.72, -bellRy * 0.15, frac * bellRx * 0.9, 6);
    ctx.stroke();
  }

  // Iconic 4 glowing clover / horseshoe gonads inside the crown
  ctx.strokeStyle = 'rgba(224,247,255,0.88)';
  ctx.lineWidth = 1.6;
  const cloverOffsets = [
    [-7.5, -5.5],
    [7.5, -5.5],
    [-4.5, -1.5],
    [4.5, -1.5],
  ];
  for (const [cx, cy] of cloverOffsets) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 4.2, 2.6, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// ---------------------------------------------------------------------------
// 5. Pastel Pearl-Pink & Sky-Blue Halfmoon Betta (00:40-00:49)
// ---------------------------------------------------------------------------
function drawPearlPastelBetta(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank
) {
  const p = c.swimPhase;
  drawGlow(ctx, sprites.coral, 8, 4, 24, 0.56);
  drawGlow(ctx, sprites.cyan, -18, -6, 52, 0.32);

  // Billowing sky-blue & pearl dorsal sail fin
  const dorsalGrad = ctx.createLinearGradient(12, -4, -36, -34);
  dorsalGrad.addColorStop(0, 'rgba(255,241,242,0.86)');
  dorsalGrad.addColorStop(0.45, 'rgba(125,211,252,0.82)');
  dorsalGrad.addColorStop(1, 'rgba(216,180,254,0.45)');
  drawSilkVeilRibbon(
    ctx,
    p + 0.5,
    14,
    -6,
    54,
    5,
    19,
    -20,
    9,
    6,
    dorsalGrad,
    'rgba(255,255,255,0.42)'
  );

  // Lush lavender-pink & sky-blue halfmoon tail ribbon
  const tailGrad = ctx.createLinearGradient(-12, 0, -78, 8);
  tailGrad.addColorStop(0, 'rgba(251,207,232,0.88)');
  tailGrad.addColorStop(0.45, 'rgba(216,180,254,0.78)');
  tailGrad.addColorStop(0.8, 'rgba(125,211,252,0.72)');
  tailGrad.addColorStop(1, 'rgba(186,230,253,0.18)');
  drawSilkVeilRibbon(
    ctx,
    p,
    -12,
    2,
    68,
    5,
    24,
    6,
    14,
    7,
    tailGrad,
    'rgba(255,241,242,0.45)'
  );

  // Rose-peach pleated lower anal fin
  const analGrad = ctx.createLinearGradient(8, 8, -32, 26);
  analGrad.addColorStop(0, 'rgba(253,164,175,0.82)');
  analGrad.addColorStop(0.6, 'rgba(244,114,182,0.62)');
  analGrad.addColorStop(1, 'rgba(196,181,253,0.32)');
  drawSilkVeilRibbon(
    ctx,
    p + 1.4,
    10,
    8,
    44,
    3,
    13,
    14,
    7,
    4,
    analGrad,
    'rgba(255,228,230,0.42)'
  );

  // Pearlescent white-peach body with glowing coral chest blush
  const bodyGrad = ctx.createRadialGradient(10, 3, 2, 4, 0, 30);
  bodyGrad.addColorStop(0, '#fb7185');
  bodyGrad.addColorStop(0.35, '#fbcfe8');
  bodyGrad.addColorStop(0.75, '#f8fafc');
  bodyGrad.addColorStop(1, '#bae6fd');

  ctx.beginPath();
  ctx.moveTo(28, -1);
  ctx.bezierCurveTo(18, -12, -6, -11, -22, -2);
  ctx.lineTo(-22, 4);
  ctx.bezierCurveTo(-6, 13, 16, 12, 28, -1);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  drawRealisticEye(ctx, 20, -2, 2.7, '#ffe4e6');
}

// ---------------------------------------------------------------------------
// 6. Neon Cyan-Magenta Fantail Goldfish (00:51-00:59)
// ---------------------------------------------------------------------------
function drawNeonFantailFish(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank
) {
  const p = c.swimPhase;
  drawGlow(ctx, sprites.cyan, -10, 0, 44, 0.38);

  // 4 overlapping translucent butterfly fantail petals!
  const petalAngles = [-0.68, -0.22, 0.22, 0.68];
  for (let i = 0; i < petalAngles.length; i++) {
    const a = petalAngles[i] + Math.sin(p - i * 0.45) * 0.14;
    const len = i === 1 || i === 2 ? 38 : 34;
    ctx.save();
    ctx.translate(-17, 1);
    ctx.rotate(a);
    const pGrad = ctx.createLinearGradient(0, 0, -len, 0);
    pGrad.addColorStop(0, 'rgba(6,182,212,0.82)');
    pGrad.addColorStop(0.65, 'rgba(34,211,238,0.52)');
    pGrad.addColorStop(1, 'rgba(165,243,252,0.72)');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-len * 0.45, -13, -len, -10, -len, 0);
    ctx.bezierCurveTo(-len, 10, -len * 0.45, 13, 0, 0);
    ctx.closePath();
    ctx.fillStyle = pGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(165,243,252,0.82)';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();
  }

  // Spiky translucent dorsal crest
  ctx.beginPath();
  ctx.moveTo(8, -11);
  ctx.quadraticCurveTo(-4, -26 + Math.sin(p) * 3, -16, -15);
  ctx.lineTo(-14, -7);
  ctx.closePath();
  ctx.fillStyle = 'rgba(34,211,238,0.68)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(165,243,252,0.75)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Dainty translucent ventral fins
  ctx.beginPath();
  ctx.moveTo(4, 11);
  ctx.quadraticCurveTo(-6, 24 + Math.cos(p) * 3, -18, 17);
  ctx.lineTo(-10, 9);
  ctx.closePath();
  ctx.fillStyle = 'rgba(34,211,238,0.64)';
  ctx.fill();

  // Plump translucent aqua-cyan body with vivid neon-magenta outline rim!
  const bodyGrad = ctx.createRadialGradient(4, -2, 3, 2, 0, 26);
  bodyGrad.addColorStop(0, 'rgba(207,250,254,0.92)');
  bodyGrad.addColorStop(0.5, 'rgba(34,211,238,0.84)');
  bodyGrad.addColorStop(1, 'rgba(8,145,178,0.86)');

  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.bezierCurveTo(16, -16, -8, -16, -19, -2);
  ctx.lineTo(-19, 3);
  ctx.bezierCurveTo(-8, 17, 15, 16, 26, 0);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Signature neon-pink/magenta outline rim from reference frames 00:51-00:59
  ctx.strokeStyle = 'rgba(244,114,182,0.92)';
  ctx.lineWidth = 1.75;
  ctx.stroke();

  drawRealisticEye(ctx, 17, -2.5, 3.1, '#a5f3fc');
}

// ---------------------------------------------------------------------------
// 7. Skeletal Sea-Dragon / Leafy Ribbon Fish (01:01-01:10)
// ---------------------------------------------------------------------------
function drawLeafyRibbonFish(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank
) {
  const p = c.swimPhase;
  drawGlow(ctx, sprites.coral, 20, 0, 20, 0.52);
  drawGlow(ctx, sprites.cyan, -22, 0, 48, 0.34);

  // Undulating serpentine tail spline coordinates in local space
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const x = 26 - t * 102;
    const y = Math.sin(p - t * 4.4) * (2.5 + t * 13);
    pts.push([x, y]);
  }

  // Flowing arched dorsal crest fin near front-mid
  const crestGrad = ctx.createLinearGradient(12, -4, -18, -28);
  crestGrad.addColorStop(0, 'rgba(56,189,248,0.82)');
  crestGrad.addColorStop(1, 'rgba(2,132,199,0.48)');
  ctx.beginPath();
  ctx.moveTo(14, pts[1][1] - 4);
  ctx.bezierCurveTo(4, -26 + Math.sin(p) * 3, -18, -26 + Math.sin(p - 1) * 4, -26, pts[5][1] - 3);
  ctx.lineTo(14, pts[1][1] - 4);
  ctx.fillStyle = crestGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(186,230,253,0.65)';
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Iconic undulating leafy paddle lobes along the serpentine body & tail!
  const lobes: Array<{ idx: number; side: number; len: number; width: number }> = [
    { idx: 2, side: 1, len: 20, width: 8 },
    { idx: 4, side: 1, len: 22, width: 9 },
    { idx: 5, side: -1, len: 22, width: 9 },
    { idx: 7, side: -1, len: 24, width: 9 },
    { idx: 7, side: 1, len: 26, width: 10 },
    { idx: 9, side: -1, len: 22, width: 8 },
  ];

  for (const lobe of lobes) {
    const [lx, ly] = pts[lobe.idx];
    const flutter = Math.sin(p * 1.2 - lobe.idx * 0.7) * 0.22;
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(lobe.side * 0.58 + flutter);
    const lGrad = ctx.createLinearGradient(0, 0, -lobe.len, lobe.side * lobe.len * 0.5);
    lGrad.addColorStop(0, 'rgba(56,189,248,0.82)');
    lGrad.addColorStop(0.7, 'rgba(14,165,233,0.62)');
    lGrad.addColorStop(1, 'rgba(125,211,252,0.78)');
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(
      -lobe.len * 0.35,
      lobe.side * lobe.width,
      -lobe.len * 0.9,
      lobe.side * lobe.width * 1.25,
      -lobe.len,
      lobe.side * lobe.width * 0.3
    );
    ctx.bezierCurveTo(-lobe.len * 0.75, -lobe.side * 2, -lobe.len * 0.25, 0, 0, 0);
    ctx.closePath();
    ctx.fillStyle = lGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(186,230,253,0.6)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
    ctx.restore();
  }

  // Translucent glass-blue elongated serpentine body
  ctx.beginPath();
  ctx.moveTo(pts[0][0] + 4, pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const t = i / (pts.length - 1);
    const halfH = Math.max(1.2, (1 - t) * 8.5);
    ctx.lineTo(pts[i][0], pts[i][1] - halfH);
  }
  for (let i = pts.length - 1; i >= 1; i--) {
    const t = i / (pts.length - 1);
    const halfH = Math.max(1.2, (1 - t) * 8.5);
    ctx.lineTo(pts[i][0], pts[i][1] + halfH);
  }
  ctx.closePath();
  const glassGrad = ctx.createLinearGradient(28, 0, -76, 0);
  glassGrad.addColorStop(0, 'rgba(253,164,175,0.9)');
  glassGrad.addColorStop(0.22, 'rgba(251,191,36,0.75)');
  glassGrad.addColorStop(0.42, 'rgba(56,189,248,0.75)');
  glassGrad.addColorStop(1, 'rgba(2,132,199,0.68)');
  ctx.fillStyle = glassGrad;
  ctx.fill();

  // Glowing cyan internal skeleton spine & ribs
  ctx.beginPath();
  ctx.moveTo(pts[1][0], pts[1][1]);
  for (let i = 2; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.strokeStyle = 'rgba(224,242,254,0.88)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(186,230,253,0.52)';
  ctx.lineWidth = 0.8;
  for (let i = 2; i <= 7; i++) {
    const [rx, ry] = pts[i];
    const ribH = (1 - i / 10) * 6;
    ctx.beginPath();
    ctx.moveTo(rx, ry - ribH);
    ctx.lineTo(rx - 2, ry + ribH);
    ctx.stroke();
  }

  drawRealisticEye(ctx, 22, pts[0][1] - 1.5, 2.5, '#fef08a');
}

// ---------------------------------------------------------------------------
// 9. Deep-Electric Cobalt & Neon-Magenta Glass Fish (01:21-01:30)
// ---------------------------------------------------------------------------
function drawCobaltGlassFish(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank
) {
  const p = c.swimPhase;
  drawGlow(ctx, sprites.blue, 0, 0, 38, 0.48);
  drawGlow(ctx, sprites.pink, 2, 0, 22, 0.44);

  const tailWave1 = Math.sin(p) * 9;
  const tailWave2 = Math.sin(p - 1.4) * 14;

  // Translucent wavy cobalt dorsal & ventral fringes
  ctx.beginPath();
  ctx.moveTo(16, -7);
  ctx.bezierCurveTo(2, -16 + Math.sin(p) * 3, -24, -12 + tailWave1 * 0.6, -54, tailWave2);
  ctx.bezierCurveTo(-24, 12 + tailWave1 * 0.6, 2, 15 + Math.cos(p) * 3, 16, 7);
  ctx.closePath();
  const fringeGrad = ctx.createLinearGradient(22, 0, -54, 0);
  fringeGrad.addColorStop(0, 'rgba(56,189,248,0.72)');
  fringeGrad.addColorStop(0.55, 'rgba(37,99,235,0.72)');
  fringeGrad.addColorStop(1, 'rgba(29,78,216,0.38)');
  ctx.fillStyle = fringeGrad;
  ctx.fill();

  // Sleek cobalt glass body with curled ribbon tail tip
  const bodyGrad = ctx.createRadialGradient(12, -2, 2, 4, 0, 32);
  bodyGrad.addColorStop(0, 'rgba(186,230,253,0.92)');
  bodyGrad.addColorStop(0.38, 'rgba(59,130,246,0.84)');
  bodyGrad.addColorStop(1, 'rgba(30,64,175,0.82)');

  ctx.beginPath();
  ctx.moveTo(27, 0);
  ctx.bezierCurveTo(20, -12, 0, -11, -24, -4 + tailWave1 * 0.4);
  ctx.quadraticCurveTo(-44, -2 + tailWave1, -60, tailWave2 + Math.cos(p * 1.3) * 5);
  ctx.quadraticCurveTo(-42, 4 + tailWave1, -24, 5 + tailWave1 * 0.4);
  ctx.bezierCurveTo(0, 12, 20, 11, 27, 0);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(147,197,253,0.72)';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Iconic glowing neon-magenta internal axial spine core (01:22-01:29)
  const coreGrad = ctx.createLinearGradient(18, 0, -40, tailWave1);
  coreGrad.addColorStop(0, 'rgba(250,232,255,0.95)');
  coreGrad.addColorStop(0.35, 'rgba(232,121,249,0.92)');
  coreGrad.addColorStop(0.8, 'rgba(244,114,182,0.58)');
  coreGrad.addColorStop(1, 'rgba(168,85,247,0)');
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.quadraticCurveTo(-8, tailWave1 * 0.35, -44, tailWave1 * 0.85);
  ctx.strokeStyle = coreGrad;
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Big cute expressive luminous eye
  drawRealisticEye(ctx, 18, -1.5, 4.1, '#e0f2fe');
}

// ---------------------------------------------------------------------------
// 10. Deep-Sapphire Long-Tentacle Bioluminescent Jellyfish (01:32-01:38)
// ---------------------------------------------------------------------------
function drawSapphireLongJellyfish(
  ctx: CanvasRenderingContext2D,
  c: CreatureState,
  sprites: GlowSpriteBank
) {
  const pulse = Math.sin(c.pulsePhase);
  const bellRx = 33 + pulse * 8;
  const bellRy = 21 - pulse * 6.5;
  const rimCurl = Math.max(0, pulse) * 11;

  drawGlow(ctx, sprites.blue, 0, -4, 58, 0.48 + Math.max(0, pulse) * 0.22);

  // Long, flowing, S-curved translucent sapphire oral ribbon arms trailing far below
  for (let arm = 0; arm < 3; arm++) {
    const ox = (arm - 1) * 7.5;
    const armLen = 68 + arm * 12;
    ctx.beginPath();
    ctx.moveTo(ox, 8);
    for (let s = 1; s <= 10; s++) {
      const t = s / 10;
      const sx = ox + Math.sin(c.pulsePhase * 0.9 - t * 3.8 + arm * 1.1) * (10 + t * 14);
      const sy = 8 + t * armLen;
      ctx.lineTo(sx, sy);
    }
    const armGrad = ctx.createLinearGradient(ox, 8, ox, 8 + armLen);
    armGrad.addColorStop(0, 'rgba(191,219,254,0.82)');
    armGrad.addColorStop(0.45, 'rgba(59,130,246,0.68)');
    armGrad.addColorStop(1, 'rgba(37,99,235,0.08)');
    ctx.strokeStyle = armGrad;
    ctx.lineWidth = 4.6 - arm * 0.7;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Inner luminous highlight thread inside each oral ribbon
    ctx.strokeStyle = 'rgba(224,242,254,0.42)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Fine hair-like marginal tentacle fringe around the flaring bell rim
  for (let i = -10; i <= 10; i++) {
    const frac = i / 10;
    const rx = frac * (bellRx * 0.96);
    const flareOut = frac * (6 + Math.max(0, pulse) * 10);
    const fLen = 14 + (1 - Math.abs(frac)) * 10;
    ctx.beginPath();
    ctx.moveTo(rx, 5 - rimCurl * 0.35);
    ctx.quadraticCurveTo(
      rx + flareOut * 0.6,
      5 + fLen * 0.55,
      rx + flareOut + Math.sin(c.pulsePhase - i * 0.5) * 3,
      5 + fLen
    );
    ctx.strokeStyle = 'rgba(147,197,253,0.48)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  // Deep electric-sapphire translucent umbrella dome
  const bellGrad = ctx.createRadialGradient(0, -bellRy * 0.4, 3, 0, 2, bellRx * 1.18);
  bellGrad.addColorStop(0, 'rgba(224,242,254,0.78)');
  bellGrad.addColorStop(0.38, 'rgba(56,189,248,0.62)');
  bellGrad.addColorStop(0.75, 'rgba(29,78,216,0.78)');
  bellGrad.addColorStop(1, 'rgba(147,197,253,0.95)');

  ctx.beginPath();
  ctx.moveTo(-bellRx, 5 - rimCurl * 0.55);
  ctx.bezierCurveTo(
    -bellRx * 1.08,
    -bellRy * 1.38,
    bellRx * 1.08,
    -bellRy * 1.38,
    bellRx,
    5 - rimCurl * 0.55
  );
  ctx.quadraticCurveTo(0, 14 + pulse * 4, -bellRx, 5 - rimCurl * 0.55);
  ctx.closePath();
  ctx.fillStyle = bellGrad;
  ctx.fill();

  // Bright ice-blue rim
  ctx.strokeStyle = 'rgba(224,242,254,0.92)';
  ctx.lineWidth = 1.9;
  ctx.stroke();

  // Glowing top crown cross/clover lobes visible inside the sapphire dome
  ctx.fillStyle = 'rgba(224,242,254,0.72)';
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.ellipse(
      Math.cos(ang) * 7.5,
      -6 + Math.sin(ang) * 3.2,
      5.2,
      2.4,
      ang * 0.25,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
}

// Reusable module-scoped scratch buffers to eliminate per-frame GC allocations
const scratchOrderedCreatures: CreatureState[] = [];
const scratchTrailsByCreature = new Map<number, BioluminescentWorld['smokeWisps']>();

function compareCreatureDepth(a: CreatureState, b: CreatureState): number {
  return a.z - b.z;
}

function compareWispAge(
  a: BioluminescentWorld['smokeWisps'][number],
  b: BioluminescentWorld['smokeWisps'][number]
): number {
  return a.age - b.age;
}

export function renderBioluminescentWorld(
  ctx: CanvasRenderingContext2D,
  world: BioluminescentWorld,
  sprites: GlowSpriteBank,
  darkMode: boolean
): void {
  const { width, height } = world;
  ctx.clearRect(0, 0, width, height);

  const respScale = getResponsiveScaleFactor(width);
  const globalBrightness = darkMode ? 0.85 : 0.78;

  // 1. Render continuous silky curling smoke wakes (behind fish)
  ctx.save();
  ctx.globalCompositeOperation = darkMode ? 'lighter' : 'source-over';
  for (const list of scratchTrailsByCreature.values()) {
    list.length = 0;
  }
  for (let i = 0; i < world.smokeWisps.length; i++) {
    const w = world.smokeWisps[i];
    if (!w.active) continue;
    const life = w.age / w.maxAge;
    const fade = Math.sin(life * Math.PI) * w.alpha * globalBrightness;
    if (fade <= 0.008) continue;

    let list = scratchTrailsByCreature.get(w.creatureId);
    if (!list) {
      list = [];
      scratchTrailsByCreature.set(w.creatureId, list);
    }
    list.push(w);

    // Stretched wispy glow aligned along swimming heading instead of circular dots
    const sprite = w.hue > 240 ? sprites.violet : sprites.blue;
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(w.angle + Math.sin(w.curlPhase + w.age * 2.2) * 0.35);
    ctx.scale(1.65, 0.72);
    drawGlow(ctx, sprite, 0, 0, w.radius, fade);
    ctx.restore();
  }

  // Connect consecutive smoke wisps from the same fish with delicate curling silk filaments
  ctx.lineCap = 'round';
  for (const trail of scratchTrailsByCreature.values()) {
    if (trail.length < 2) continue;
    trail.sort(compareWispAge);
    for (let i = 1; i < trail.length; i++) {
      const prev = trail[i - 1];
      const curr = trail[i];
      const dx = curr.x - prev.x;
      const dy = curr.y - prev.y;
      if (dx * dx + dy * dy > 9025) continue; // 95^2 avoids Math.hypot sqrt overhead
      const life = curr.age / curr.maxAge;
      const alpha = Math.sin(life * Math.PI) * 0.24 * globalBrightness;
      if (alpha <= 0.008) continue;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.strokeStyle =
        curr.hue > 240
          ? `rgba(192,132,252,${alpha.toFixed(3)})`
          : `rgba(96,165,250,${alpha.toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, (1 - life) * curr.radius * 0.42);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 2. Depth-sort creatures back-to-front (painter's algorithm for true 3D layering)
  scratchOrderedCreatures.length = 0;
  for (let i = 0; i < world.creatures.length; i++) {
    scratchOrderedCreatures.push(world.creatures[i]);
  }
  scratchOrderedCreatures.sort(compareCreatureDepth);

  for (let ci = 0; ci < scratchOrderedCreatures.length; ci++) {
    const c = scratchOrderedCreatures[ci];
    const scale = c.baseScale * (0.48 + c.z * 0.56) * respScale;
    const depthAlpha = (0.58 + c.z * 0.42) * globalBrightness;

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.globalAlpha = depthAlpha;

    if (c.kind === 'jellyfish') {
      // Jellyfish bell top points in direction of movement (+Math.PI/2 offset because local -Y is bell top)
      ctx.rotate(c.angle + Math.PI / 2 + c.roll * 0.6);
      ctx.scale(scale, scale);

      if (c.species === 'cyan_moon_jellyfish') {
        drawCyanMoonJellyfish(ctx, c, sprites);
      } else {
        drawSapphireLongJellyfish(ctx, c, sprites);
      }
    } else {
      // Smooth 3D yaw foreshortening + upright orientation so fish never swim upside down
      const facingRight = c.facing >= 0;
      const yawCompress = 0.52 + 0.48 * Math.min(1, Math.abs(c.facing));
      const tilt = facingRight
        ? Math.atan2(c.vy, Math.abs(c.vx) + 12)
        : Math.atan2(c.vy, -(Math.abs(c.vx) + 12));

      if (facingRight) {
        ctx.rotate(tilt);
        ctx.scale(scale * yawCompress, scale);
      } else {
        ctx.rotate(tilt - Math.PI);
        ctx.scale(-scale * yawCompress, scale);
      }

      switch (c.species) {
        case 'rainbow_smoke_betta':
          drawRainbowSmokeBetta(ctx, c, sprites, false);
          break;
        case 'prism_swirl_betta':
          drawRainbowSmokeBetta(ctx, c, sprites, true);
          break;
        case 'starlight_betta':
          drawStarlightBetta(ctx, c, sprites, world.time);
          break;
        case 'galaxy_veil_betta':
          drawGalaxyVeilBetta(ctx, c, sprites, world.time);
          break;
        case 'pearl_pastel_betta':
          drawPearlPastelBetta(ctx, c, sprites);
          break;
        case 'neon_fantail_fish':
          drawNeonFantailFish(ctx, c, sprites);
          break;
        case 'leafy_ribbon_fish':
          drawLeafyRibbonFish(ctx, c, sprites);
          break;
        case 'cobalt_glass_fish':
          drawCobaltGlassFish(ctx, c, sprites);
          break;
      }
    }

    ctx.restore();
  }

  // 3. Render twinkling bioluminescent stardust wake sparkles
  ctx.save();
  ctx.globalCompositeOperation = darkMode ? 'lighter' : 'source-over';
  for (const s of world.sparkles) {
    if (!s.active) continue;
    const life = s.age / s.maxAge;
    const twinkle = 0.45 + 0.55 * Math.sin(world.time * 6.5 + s.twinkleOffset);
    const alpha = Math.sin(life * Math.PI) * twinkle * 0.85 * globalBrightness;
    if (alpha <= 0.01) continue;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
    ctx.fillStyle = s.color;
    ctx.fill();
  }
  ctx.restore();
}
