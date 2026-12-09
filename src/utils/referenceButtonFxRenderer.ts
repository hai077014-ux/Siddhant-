import {
  computeLaunchGridGeometry,
  sampleRoundedRectPerimeter,
  type ReferenceButtonVariant,
} from './referenceButtons';

export interface ActiveButtonFxTarget {
  el: HTMLButtonElement;
  variant: ReferenceButtonVariant;
  /** 0..1 smooth animation intensity (ramps up on hover/focus/tap, eases down on leave) */
  intensity: number;
  /** Target intensity: 1 when hovered/focused/tapped, 0 when released */
  target: number;
  /** Local elapsed animation time in seconds */
  phase: number;
  /** Timestamp (ms) until which a mobile touch tap burst stays active */
  touchUntil: number;
  /** Deterministic seed per button */
  seed: number;
}

function hash01(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function parseBorderRadius(el: HTMLButtonElement, w: number, h: number, variant: ReferenceButtonVariant): number {
  if (variant === 'continue' || variant === 'subscribe' || variant === 'get-started') {
    return Math.min(w, h) / 2;
  }
  if (variant === 'create') {
    return Math.min(14, w / 2, h / 2);
  }
  return Math.min(8, w / 2, h / 2);
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * 1. CONTINUE — Deep-indigo cosmic starfield + drifting twinkling micro-stars + shooting stars
 */
function renderContinueFx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  t: number,
  intensity: number,
  seed: number
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';

  // Soft cosmic indigo core bloom
  const cx = x + w * (0.5 + Math.sin(t * 0.8 + seed) * 0.08);
  const cy = y + h * 0.56;
  const nebGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(w * 0.55, 42));
  nebGrad.addColorStop(0, `rgba(129, 140, 248, ${(0.34 * intensity).toFixed(3)})`);
  nebGrad.addColorStop(0.55, `rgba(79, 70, 229, ${(0.16 * intensity).toFixed(3)})`);
  nebGrad.addColorStop(1, 'rgba(30, 27, 75, 0)');
  ctx.fillStyle = nebGrad;
  ctx.fillRect(x, y, w, h);

  // Twinkling cosmic stars drifting gently upward/diagonally
  const starCount = Math.max(28, Math.min(82, Math.floor((w * h) / 145)));
  for (let i = 0; i < starCount; i++) {
    const sx0 = hash01(seed + i * 3.17);
    const sy0 = hash01(seed + i * 7.31);
    const speed = 0.03 + hash01(seed + i * 11.4) * 0.06;
    const sx = x + ((sx0 + t * speed * 0.45) % 1) * w;
    const sy = y + ((sy0 - t * speed * 0.35 + 10) % 1) * h;
    const twinkle = 0.25 + 0.75 * Math.abs(Math.sin(t * (2.6 + (i % 5) * 0.7) + i * 1.9));
    const radius = i % 7 === 0 ? 1.55 : i % 3 === 0 ? 1.15 : 0.8;
    const alpha = twinkle * intensity * (i % 7 === 0 ? 0.95 : 0.72);

    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fillStyle =
      i % 5 === 0
        ? `rgba(199, 210, 254, ${alpha.toFixed(3)})`
        : i % 9 === 0
        ? `rgba(165, 243, 252, ${alpha.toFixed(3)})`
        : `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.fill();
  }

  // Occasional subtle shooting star streak matching reference frame f_08
  const streakCycle = (t * 0.75 + hash01(seed)) % 2.4;
  if (streakCycle < 0.55) {
    const p = streakCycle / 0.55;
    const x1 = x + w * (0.25 + p * 0.65);
    const y1 = y + h * (0.3 + p * 0.28);
    const len = Math.min(28, w * 0.22);
    const streakGrad = ctx.createLinearGradient(x1, y1, x1 - len, y1 - len * 0.22);
    streakGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.85 * (1 - p) * intensity).toFixed(3)})`);
    streakGrad.addColorStop(1, 'rgba(165, 180, 252, 0)');
    ctx.strokeStyle = streakGrad;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - len, y1 - len * 0.22);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 2. SUBSCRIBE — Undulating liquid rainbow wave meniscus shimmer & multi-color specular glass edge
 */
function renderSubscribeFx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  t: number,
  intensity: number
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';

  // Undulating liquid aurora meniscus line rising with intensity
  const crestY = y + h * (0.66 - intensity * 0.54);
  ctx.beginPath();
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const frac = i / steps;
    const px = x + frac * w;
    const wave =
      Math.sin(frac * Math.PI * 2.6 - t * 3.8) * 3.2 * (1 - intensity * 0.35) +
      Math.cos(frac * Math.PI * 4.2 + t * 2.7) * 1.6;
    const py = crestY + wave;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  const waveGrad = ctx.createLinearGradient(x, crestY, x + w, crestY);
  waveGrad.addColorStop(0, `rgba(253, 224, 71, ${(0.65 * intensity).toFixed(3)})`);
  waveGrad.addColorStop(0.35, `rgba(110, 231, 183, ${(0.65 * intensity).toFixed(3)})`);
  waveGrad.addColorStop(0.68, `rgba(56, 189, 248, ${(0.7 * intensity).toFixed(3)})`);
  waveGrad.addColorStop(1, `rgba(192, 132, 252, ${(0.65 * intensity).toFixed(3)})`);
  ctx.strokeStyle = waveGrad;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Subtle top glass specular curve highlight
  const glassGrad = ctx.createLinearGradient(x, y, x, y + h * 0.42);
  glassGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.28 * intensity).toFixed(3)})`);
  glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glassGrad;
  ctx.fillRect(x, y, w, h * 0.42);

  ctx.restore();
}

/**
 * 3. CREATE — Luminous pixelated dot-matrix border flare + shimmering stippled interior pixels
 */
function renderCreateFx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  t: number,
  intensity: number,
  seed: number
) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Crisp pixelated glowing dots densely ringing the rounded rectangle perimeter (matching f_11 & f_15)
  const stepPx = 3.2;
  const approxPerimeter = 2 * (w + h);
  const perimCount = Math.max(48, Math.min(180, Math.floor(approxPerimeter / stepPx)));

  for (let i = 0; i < perimCount; i++) {
    const frac = i / perimCount;
    const pt = sampleRoundedRectPerimeter(w, h, r, frac);
    const shimmer = 0.42 + 0.58 * Math.sin(t * 5.2 + i * 0.85 + seed);

    // 3 concentric halftone pixel rings around the border (outer halo, bright core, inner bloom)
    const offsets = [-3.2, 0, 3.0, 6.2];
    for (let k = 0; k < offsets.length; k++) {
      const off = offsets[k];
      if (k >= 2 && hash01(seed + i * 5.1 + k * 13.7 + Math.floor(t * 4)) > 0.72 * intensity) {
        continue;
      }
      const px = x + pt.x - pt.nx * off;
      const py = y + pt.y - pt.ny * off;
      const layerAlpha = (k === 1 ? 0.92 : k === 0 ? 0.46 : k === 2 ? 0.58 : 0.34) * shimmer * intensity;
      ctx.fillStyle =
        k === 1
          ? `rgba(224, 234, 255, ${layerAlpha.toFixed(3)})`
          : `rgba(147, 174, 255, ${layerAlpha.toFixed(3)})`;
      ctx.fillRect(Math.round(px), Math.round(py), 1.75, 1.75);
    }
  }

  // Interior shimmering pixelated stipple grid blooming inward on hover (matching f_15)
  traceRoundedRect(ctx, x + 2, y + 2, w - 4, h - 4, Math.max(2, r - 2));
  ctx.clip();
  const cell = 4;
  const cols = Math.min(68, Math.floor(w / cell));
  const rows = Math.min(24, Math.floor(h / cell));
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const u = (gx + 0.5) / cols;
      const v = (gy + 0.5) / rows;
      // Denser near edges, lighter right behind center text for razor legibility
      const edgeDist = Math.min(u, 1 - u, v, 1 - v) * 2;
      const prob = (0.78 - edgeDist * 0.44) * intensity;
      const hVal = hash01(seed + gx * 13.3 + gy * 29.7);
      if (hVal > prob) continue;
      const pulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 3.8 + gx * 0.6 + gy * 0.9));
      const a = pulse * (0.52 - edgeDist * 0.22) * intensity;
      if (a <= 0.03) continue;
      ctx.fillStyle = `rgba(180, 198, 255, ${a.toFixed(3)})`;
      ctx.fillRect(x + gx * cell + 1, y + gy * cell + 1, 1.5, 1.5);
    }
  }

  ctx.restore();
}

/**
 * 4. GET STARTED — Crackling electric plasma / lightning energy arcs racing around the royal-blue pill
 */
function renderGetStartedFx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  t: number,
  intensity: number,
  seed: number
) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const segments = Math.max(56, Math.min(112, Math.floor((w + h) * 0.42)));

  // Draw 3 layered dynamic electric plasma filaments orbiting the pill perimeter
  const layers = [
    {
      width: 5.2,
      amp: 4.8,
      speed: 4.4,
      freq1: 6,
      freq2: 13,
      color: `rgba(59, 130, 246, ${(0.52 * intensity).toFixed(3)})`,
    },
    {
      width: 2.3,
      amp: 4.2,
      speed: -5.8,
      freq1: 8,
      freq2: 19,
      color: `rgba(147, 197, 253, ${(0.88 * intensity).toFixed(3)})`,
    },
    {
      width: 1.25,
      amp: 3.1,
      speed: 7.4,
      freq1: 11,
      freq2: 23,
      color: `rgba(255, 255, 255, ${(0.96 * intensity).toFixed(3)})`,
    },
  ];

  for (let l = 0; l < layers.length; l++) {
    const layer = layers[l];
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const frac = i / segments;
      const pt = sampleRoundedRectPerimeter(w, h, r, frac);
      const angle = frac * Math.PI * 2;
      const jitter =
        Math.sin(angle * layer.freq1 + t * layer.speed + seed + l * 1.7) * layer.amp * 0.58 +
        Math.sin(angle * layer.freq2 - t * layer.speed * 1.45 + l * 3.1) * layer.amp * 0.42;
      const displace = (1.1 + jitter) * intensity;
      const px = x + pt.x + pt.nx * displace;
      const py = y + pt.y + pt.ny * displace;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = layer.color;
    ctx.lineWidth = layer.width;
    ctx.stroke();
  }

  // Warm peach-white plasma spark accent arc racing along the bottom/right edge (exact detail from f_15 & f_19!)
  const sparkHead = (t * 0.42 + hash01(seed)) % 1;
  ctx.beginPath();
  const sparkSteps = 18;
  for (let i = 0; i <= sparkSteps; i++) {
    const frac = (sparkHead + (i / sparkSteps) * 0.24) % 1;
    const pt = sampleRoundedRectPerimeter(w, h, r, frac);
    const wave = Math.sin(i * 1.3 - t * 14) * 2.6 * intensity;
    const px = x + pt.x + pt.nx * (1.5 + wave);
    const py = y + pt.y + pt.ny * (1.5 + wave);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = `rgba(254, 215, 170, ${(0.88 * intensity).toFixed(3)})`;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Bright traveling electric flare node along the perimeter (matching f_13)
  const flarePt = sampleRoundedRectPerimeter(w, h, r, (sparkHead + 0.12) % 1);
  const fx = x + flarePt.x;
  const fy = y + flarePt.y;
  const flareGrad = ctx.createRadialGradient(fx, fy, 0.5, fx, fy, 11);
  flareGrad.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * intensity).toFixed(3)})`);
  flareGrad.addColorStop(0.4, `rgba(147, 197, 253, ${(0.55 * intensity).toFixed(3)})`);
  flareGrad.addColorStop(1, 'rgba(59, 130, 246, 0)');
  ctx.fillStyle = flareGrad;
  ctx.fillRect(fx - 12, fy - 12, 24, 24);

  ctx.restore();
}

/**
 * 5. LAUNCH — Racing electric-blue & crimson-red neon circuit beams + 4-point cross-flares along 3D tile grid seams
 */
function renderLaunchFx(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  t: number,
  intensity: number,
  seed: number
) {
  ctx.save();
  traceRoundedRect(ctx, x, y, w, h, r);
  ctx.clip();
  ctx.globalCompositeOperation = 'lighter';

  const { cols, rows, cellSize } = computeLaunchGridGeometry(w, h, 14);

  // Draw 4 animated neon seam pulses (2 ice-blue/violet, 2 hot crimson-coral — matching f_17, f_18, f_19!)
  const pulses = [
    { isRed: false, speed: 0.72, offset: 0.12, horizontal: true },
    { isRed: true, speed: -0.64, offset: 0.48, horizontal: true },
    { isRed: false, speed: 0.85, offset: 0.27, horizontal: false },
    { isRed: true, speed: 0.78, offset: 0.73, horizontal: false },
  ];

  for (let i = 0; i < pulses.length; i++) {
    const p = pulses[i];
    const phase = (t * p.speed + p.offset + hash01(seed + i * 4.3) + 10) % 1;
    const coreColor = p.isRed
      ? `rgba(253, 164, 175, ${(0.92 * intensity).toFixed(3)})`
      : `rgba(224, 231, 255, ${(0.94 * intensity).toFixed(3)})`;
    const glowColor = p.isRed
      ? `rgba(244, 63, 94, ${(0.72 * intensity).toFixed(3)})`
      : `rgba(129, 140, 248, ${(0.76 * intensity).toFixed(3)})`;

    if (p.horizontal) {
      const rowIdx = 1 + (Math.floor(t * 0.45 + i * 2 + seed) % Math.max(1, rows - 1));
      const sy = y + Math.min(h - 3, rowIdx * cellSize);
      const sx = x + phase * w;
      const beamLen = Math.min(46, w * 0.34);

      const g = ctx.createLinearGradient(sx - beamLen / 2, sy, sx + beamLen / 2, sy);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, glowColor);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(sx - beamLen / 2, sy);
      ctx.lineTo(sx + beamLen / 2, sy);
      ctx.stroke();

      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(sx - beamLen * 0.28, sy);
      ctx.lineTo(sx + beamLen * 0.28, sy);
      ctx.stroke();

      // Snap cross-flare to nearest grid intersection
      const nearCol = Math.max(1, Math.min(cols - 1, Math.round((sx - x) / cellSize)));
      const ix = x + nearCol * cellSize;
      const distFactor = Math.max(0, 1 - Math.abs(sx - ix) / (cellSize * 0.75));
      if (distFactor > 0.15) {
        drawGridCrossFlare(ctx, ix, sy, distFactor * intensity, p.isRed);
      }
    } else {
      const colIdx = 1 + (Math.floor(t * 0.52 + i * 3 + seed) % Math.max(1, cols - 1));
      const sx = x + Math.min(w - 3, colIdx * cellSize);
      const sy = y + phase * h;
      const beamLen = Math.min(34, h * 0.72);

      const g = ctx.createLinearGradient(sx, sy - beamLen / 2, sx, sy + beamLen / 2);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(0.5, glowColor);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(sx, sy - beamLen / 2);
      ctx.lineTo(sx, sy + beamLen / 2);
      ctx.stroke();

      ctx.strokeStyle = coreColor;
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(sx, sy - beamLen * 0.26);
      ctx.lineTo(sx, sy + beamLen * 0.26);
      ctx.stroke();

      const nearRow = Math.max(1, Math.min(rows - 1, Math.round((sy - y) / cellSize)));
      const iy = y + nearRow * cellSize;
      const distFactor = Math.max(0, 1 - Math.abs(sy - iy) / (cellSize * 0.75));
      if (distFactor > 0.15) {
        drawGridCrossFlare(ctx, sx, iy, distFactor * intensity, p.isRed);
      }
    }
  }

  ctx.restore();
}

function drawGridCrossFlare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  strength: number,
  isRed: boolean
) {
  const rad = 11 * strength + 3;
  const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, rad);
  g.addColorStop(0, `rgba(255, 255, 255, ${(0.95 * strength).toFixed(3)})`);
  g.addColorStop(
    0.35,
    isRed
      ? `rgba(244, 63, 94, ${(0.58 * strength).toFixed(3)})`
      : `rgba(129, 140, 248, ${(0.62 * strength).toFixed(3)})`
  );
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

  // Crisp 4-point intersection cross rays
  ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * strength).toFixed(3)})`;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - rad * 0.85, cy);
  ctx.lineTo(cx + rad * 0.85, cy);
  ctx.moveTo(cx, cy - rad * 0.85);
  ctx.lineTo(cx, cy + rad * 0.85);
  ctx.stroke();
}

export function renderReferenceButtonFxFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  originX: number,
  originY: number,
  targets: ActiveButtonFxTarget[]
): void {
  ctx.clearRect(0, 0, width, height);

  for (const item of targets) {
    if (item.intensity <= 0.015) continue;
    if (!item.el.isConnected) continue;

    const rect = item.el.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12) continue;

    const localX = rect.left - originX;
    const localY = rect.top - originY;
    const r = parseBorderRadius(item.el, rect.width, rect.height, item.variant);

    switch (item.variant) {
      case 'continue':
        renderContinueFx(ctx, localX, localY, rect.width, rect.height, r, item.phase, item.intensity, item.seed);
        break;
      case 'subscribe':
        renderSubscribeFx(ctx, localX, localY, rect.width, rect.height, r, item.phase, item.intensity);
        break;
      case 'create':
        renderCreateFx(ctx, localX, localY, rect.width, rect.height, r, item.phase, item.intensity, item.seed);
        break;
      case 'get-started':
        renderGetStartedFx(ctx, localX, localY, rect.width, rect.height, r, item.phase, item.intensity, item.seed);
        break;
      case 'launch':
        renderLaunchFx(ctx, localX, localY, rect.width, rect.height, r, item.phase, item.intensity, item.seed);
        break;
    }
  }
}
