export type ReferenceButtonVariant =
  | 'continue'
  | 'subscribe'
  | 'create'
  | 'get-started'
  | 'launch';

export const ALL_REFERENCE_BUTTON_VARIANTS: readonly ReferenceButtonVariant[] = [
  'continue',
  'subscribe',
  'create',
  'get-started',
  'launch',
] as const;

export interface ButtonClassificationInput {
  explicitVariant?: string | null;
  type?: string | null;
  role?: string | null;
  ariaSelected?: string | null;
  ariaLabel?: string | null;
  textContent?: string | null;
  className?: string | null;
  testId?: string | null;
  width?: number;
  height?: number;
}

const VALID_VARIANTS = new Set<string>(ALL_REFERENCE_BUTTON_VARIANTS);

export function isReferenceButtonVariant(value: string | null | undefined): value is ReferenceButtonVariant {
  return typeof value === 'string' && VALID_VARIANTS.has(value);
}

/**
 * Deterministically maps any button in the application to one of the 5 exact
 * reference video styles (`continue`, `subscribe`, `create`, `get-started`, `launch`),
 * or returns `null` for non-button wrappers (tall card containers, inline input eye toggles).
 */
export function classifyButtonVariant(
  input: ButtonClassificationInput
): ReferenceButtonVariant | null {
  const explicit = input.explicitVariant?.trim().toLowerCase();
  if (explicit === 'none') return null;
  if (isReferenceButtonVariant(explicit)) return explicit;

  const testId = (input.testId || '').toLowerCase();
  const ariaLabel = (input.ariaLabel || '').toLowerCase();
  const text = (input.textContent || '').trim().toLowerCase();
  const cls = (input.className || '').toLowerCase();
  const combined = `${text} ${ariaLabel}`;

  // Exclude tall card-wrapper buttons (e.g. Student ID cards) so card layouts stay intact
  if (testId.startsWith('student-id-card-')) return null;
  if (typeof input.height === 'number' && input.height > 115) return null;

  // Exclude tiny inline password visibility eye icons positioned inside text inputs
  if (
    /^(show|hide)\s+(new\s+)?password$/i.test(ariaLabel.trim()) ||
    ((cls.includes('absolute') && (cls.includes('right-') || cls.includes('left-'))) &&
      text.length === 0 &&
      /password|eye|clear|search/i.test(ariaLabel))
  ) {
    return null;
  }

  const isTab = input.role === 'tab';

  // 1. Primary form submits & main confirmation/download CTAs -> 'get-started' (Royal Cobalt + Plasma)
  if (
    input.type === 'submit' ||
    cls.includes('lamp-primary-btn') ||
    (!isTab &&
      /\b(login|sign in|send otp|verify|get started|start|download|export|print|save|submit|confirm|open student dashboard|claim owner|reset password)\b|लॉगिन|ओटीपी|सत्यापित|डाउनलोड|प्रिंट|सेव|जमा करें|खोलें/.test(
        combined
      ))
  ) {
    // Distinguish payment / UPI / WhatsApp / Google featured buttons into 'subscribe'
    if (
      /\b(pay|upi|phonepe|whatsapp|google|subscribe|qr|remind|notify|cloud|drive|backup|sync)\b|भुगतान|पेमेंट|व्हाट्सएप|गूगल|रिमाइंडर|क्लाउड/.test(
        combined
      )
    ) {
      return 'subscribe';
    }
    return 'get-started';
  }

  // 2. Payment, Google Auth, Notifications, WhatsApp, QR, Cloud & Featured actions -> 'subscribe' (Rising Rainbow Aurora)
  if (
    /\b(subscribe|google|pay|upi|phonepe|whatsapp|qr|remind|notification|notice|cloud|drive|calculate|emi|sip|compound|featured)\b|गूगल|भुगतान|पेमेंट|व्हाट्सएप|क्यूआर|सूचना|क्लाउड|गणना/.test(
      combined
    )
  ) {
    return 'subscribe';
  }

  // 3. Creation, Admission, Upload, Add & New actions -> 'create' (Pixelated Glowing Dot-Matrix Border)
  if (
    /\b(create|add|new|admit|admission|register|upload|record|compose|generate|edit|update|manage|owner login)\b|संचालक|नया|नए|जोड़ें|प्रवेश|एडमिशन|अपलोड|बनाएं|संपादित|प्रबंधन/.test(
      combined
    )
  ) {
    return 'create';
  }

  // 4. Launchers, Tools, Mode Switchers, Lamp Toggle, Refresh, Logout, Reset, Delete -> 'launch' (3D Tile Grid + Neon Seams)
  if (
    /\b(launch|calculator|logout|sign out|reset|clear|delete|remove|trash|refresh|sync|settings|theme|dark|light|pull|lamp|switch|dashboard|overview|students|fees|faculty|credentials|admin)\b|कैलकुलेटर|लॉगआउट|बाहर|हटाएं|रीसेट|रिफ्रेश|सेटिंग्स|डैशबोर्ड|छात्र|फीस|शिक्षक/.test(
      combined
    )
  ) {
    return 'launch';
  }

  // 5. Secondary Navigation, Tabs, Language Pills, Back, Cancel, Close, Continue, View -> 'continue' (Dark Glossy Cosmic Starfield)
  return 'continue';
}

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Samples a point at normalized perimeter progress `t` in [0, 1) around a rounded
 * rectangle / stadium pill, returning exact coordinates + outward normal vector.
 * Used to render crackling electric plasma arcs hugging `get-started` buttons accurately.
 */
export function sampleRoundedRectPerimeter(
  width: number,
  height: number,
  radius: number,
  t: number
): { x: number; y: number; nx: number; ny: number } {
  const w = Math.max(4, width);
  const h = Math.max(4, height);
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));

  const straightX = Math.max(0, w - 2 * r);
  const straightY = Math.max(0, h - 2 * r);
  const arcLen = (Math.PI / 2) * r;
  const totalLen = 2 * straightX + 2 * straightY + 4 * arcLen;

  let d = (((t % 1) + 1) % 1) * totalLen;

  // Top edge (left -> right)
  if (d <= straightX) {
    return { x: r + d, y: 0, nx: 0, ny: -1 };
  }
  d -= straightX;

  // Top-right corner (-PI/2 -> 0)
  if (d <= arcLen && r > 0) {
    const a = -Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    return {
      x: w - r + Math.cos(a) * r,
      y: r + Math.sin(a) * r,
      nx: Math.cos(a),
      ny: Math.sin(a),
    };
  }
  d -= arcLen;

  // Right edge (top -> bottom)
  if (d <= straightY) {
    return { x: w, y: r + d, nx: 1, ny: 0 };
  }
  d -= straightY;

  // Bottom-right corner (0 -> PI/2)
  if (d <= arcLen && r > 0) {
    const a = (d / arcLen) * (Math.PI / 2);
    return {
      x: w - r + Math.cos(a) * r,
      y: h - r + Math.sin(a) * r,
      nx: Math.cos(a),
      ny: Math.sin(a),
    };
  }
  d -= arcLen;

  // Bottom edge (right -> left)
  if (d <= straightX) {
    return { x: w - r - d, y: h, nx: 0, ny: 1 };
  }
  d -= straightX;

  // Bottom-left corner (PI/2 -> PI)
  if (d <= arcLen && r > 0) {
    const a = Math.PI / 2 + (d / arcLen) * (Math.PI / 2);
    return {
      x: r + Math.cos(a) * r,
      y: h - r + Math.sin(a) * r,
      nx: Math.cos(a),
      ny: Math.sin(a),
    };
  }
  d -= arcLen;

  // Left edge (bottom -> top)
  if (d <= straightY) {
    return { x: 0, y: h - r - d, nx: -1, ny: 0 };
  }
  d -= straightY;

  // Top-left corner (PI -> 3PI/2)
  const a = Math.PI + (arcLen > 0 ? (d / arcLen) * (Math.PI / 2) : 0);
  return {
    x: r + Math.cos(a) * r,
    y: r + Math.sin(a) * r,
    nx: Math.cos(a),
    ny: Math.sin(a),
  };
}

/**
 * Computes tile-grid geometry for the `launch` 3D beveled grid button so seam
 * laser beams and cross-flares align cleanly with the CSS tile grout lines.
 */
export function computeLaunchGridGeometry(width: number, height: number, cellSize = 14) {
  const safeCell = Math.max(8, cellSize);
  const cols = Math.max(2, Math.ceil(width / safeCell));
  const rows = Math.max(2, Math.ceil(height / safeCell));
  return { cols, rows, cellSize: safeCell };
}
