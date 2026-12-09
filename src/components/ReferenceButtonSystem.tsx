import { useEffect, useRef } from 'react';
import {
  classifyButtonVariant,
  isReferenceButtonVariant,
  type ReferenceButtonVariant,
} from '../utils/referenceButtons';
import {
  renderReferenceButtonFxFrame,
  type ActiveButtonFxTarget,
} from '../utils/referenceButtonFxRenderer';

const FX_PAD = 18;

/**
 * Global site-wide Reference Button System:
 * 1. Automatically assigns the exact 5 reference video button variants (`data-ref-btn`)
 *    across every button in the app (including dynamically opened modals, dashboards, tabs, and forms)
 *    without mutating React children or breaking layout/labels/functionality.
 * 2. Renders live 60fps Canvas FX micro-interactions on a tightly-bounded floating canvas
 *    sized strictly to the active hovered/focused/tapped button (+18px glow bleed) for
 *    ultra-smooth, zero-overhead performance on Android phones and desktop browsers.
 */
export function ReferenceButtonSystem() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = reducedMotionQuery.matches;
    const onMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
    };
    reducedMotionQuery.addEventListener?.('change', onMotionChange);

    let seedCounter = 1;
    const targetMap = new Map<HTMLButtonElement, ActiveButtonFxTarget>();
    let hoveredBtn: HTMLButtonElement | null = null;
    let focusedBtn: HTMLButtonElement | null = null;
    let rafId: number | null = null;
    let lastTs = performance.now();
    let canvasCssW = 0;
    let canvasCssH = 0;

    const hideCanvas = () => {
      canvas.style.opacity = '0';
      canvas.style.transform = 'translate3d(-9999px, -9999px, 0)';
    };
    hideCanvas();

    const classifiedSet = new WeakSet<HTMLButtonElement>();

    const classifyElement = (btn: HTMLButtonElement) => {
      if (classifiedSet.has(btn)) return;
      const existingExplicit = btn.getAttribute('data-ref-btn');
      if (existingExplicit === 'none' || isReferenceButtonVariant(existingExplicit)) {
        classifiedSet.add(btn);
        return;
      }

      // Use layout properties without unnecessary forced reflow if already measured
      const w = btn.offsetWidth || undefined;
      const h = btn.offsetHeight || undefined;
      const variant = classifyButtonVariant({
        explicitVariant: null,
        type: btn.getAttribute('type'),
        role: btn.getAttribute('role'),
        ariaSelected: btn.getAttribute('aria-selected'),
        ariaLabel: btn.getAttribute('aria-label'),
        textContent: btn.textContent,
        className: typeof btn.className === 'string' ? btn.className : '',
        testId: btn.getAttribute('data-testid'),
        width: w,
        height: h,
      });

      btn.setAttribute('data-ref-btn', variant ?? 'none');
      classifiedSet.add(btn);
    };

    const scanSubtreeButtons = (root: ParentNode) => {
      if (root instanceof HTMLButtonElement) {
        classifyElement(root);
        return;
      }
      const buttons = root.querySelectorAll('button');
      for (let i = 0; i < buttons.length; i++) {
        classifyElement(buttons[i] as HTMLButtonElement);
      }
    };

    scanSubtreeButtons(document);

    const pendingNodes = new Set<Element>();
    let scanScheduled = false;
    const flushPendingNodes = () => {
      scanScheduled = false;
      for (const el of pendingNodes) {
        if (el.isConnected) {
          scanSubtreeButtons(el);
        }
      }
      pendingNodes.clear();
    };

    const observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i++) {
        const added = mutations[i].addedNodes;
        for (let j = 0; j < added.length; j++) {
          const node = added[j];
          if (node instanceof Element) {
            pendingNodes.add(node);
          }
        }
      }
      if (pendingNodes.size > 0 && !scanScheduled) {
        scanScheduled = true;
        window.requestAnimationFrame(flushPendingNodes);
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    const getStyledButton = (node: EventTarget | null): HTMLButtonElement | null => {
      if (!(node instanceof Element)) return null;
      const btn = node.closest('button');
      if (!btn || btn.disabled) return null;
      if (!classifiedSet.has(btn)) {
        classifyElement(btn);
      }
      const v = btn.getAttribute('data-ref-btn');
      if (!isReferenceButtonVariant(v)) return null;
      return btn;
    };

    const ensureLoop = () => {
      if (rafId !== null) return;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const activateTarget = (btn: HTMLButtonElement, touchBurstMs = 0) => {
      const v = btn.getAttribute('data-ref-btn');
      if (!isReferenceButtonVariant(v)) return;
      let entry = targetMap.get(btn);
      const now = performance.now();
      if (!entry) {
        entry = {
          el: btn,
          variant: v as ReferenceButtonVariant,
          intensity: 0.08,
          target: 1,
          phase: 0,
          touchUntil: touchBurstMs > 0 ? now + touchBurstMs : 0,
          seed: seedCounter++ * 7.13,
        };
        targetMap.set(btn, entry);
      } else {
        entry.variant = v as ReferenceButtonVariant;
        entry.target = 1;
        if (touchBurstMs > 0) {
          entry.touchUntil = Math.max(entry.touchUntil, now + touchBurstMs);
        }
      }
      if (touchBurstMs > 0) {
        btn.setAttribute('data-ref-touch', 'true');
      }
      ensureLoop();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const activeList: ActiveButtonFxTarget[] = [];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;

      for (const [btn, item] of targetMap.entries()) {
        if (!btn.isConnected || btn.disabled) {
          targetMap.delete(btn);
          continue;
        }

        const touchHot = item.touchUntil > now;
        if (!touchHot && btn.getAttribute('data-ref-touch') === 'true') {
          btn.removeAttribute('data-ref-touch');
        }

        const isActive = btn === hoveredBtn || btn === focusedBtn || touchHot;
        item.target = isActive ? 1 : 0;

        const rate = item.target > item.intensity ? 8.0 : 5.0;
        item.intensity += (item.target - item.intensity) * Math.min(1, dt * rate);
        item.phase += dt * (reducedMotion ? 0.25 : 1);

        if (item.intensity <= 0.015 && item.target === 0) {
          targetMap.delete(btn);
          continue;
        }

        const rect = btn.getBoundingClientRect();
        if (rect.width < 12 || rect.height < 12) continue;

        minX = Math.min(minX, rect.left - FX_PAD);
        minY = Math.min(minY, rect.top - FX_PAD);
        maxX = Math.max(maxX, rect.right + FX_PAD);
        maxY = Math.max(maxY, rect.bottom + FX_PAD);
        activeList.push(item);
      }

      if (activeList.length > 0 && !document.hidden) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const boxLeft = Math.max(0, Math.floor(minX));
        const boxTop = Math.max(0, Math.floor(minY));
        const boxW = Math.max(2, Math.min(vw - boxLeft, Math.ceil(maxX - boxLeft)));
        const boxH = Math.max(2, Math.min(vh - boxTop, Math.ceil(maxY - boxTop)));

        const maxDpr = vw < 768 ? 1.15 : 1.35;
        const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        if (Math.abs(boxW - canvasCssW) > 2 || Math.abs(boxH - canvasCssH) > 2) {
          canvasCssW = boxW;
          canvasCssH = boxH;
          canvas.width = Math.max(2, Math.floor(boxW * dpr));
          canvas.height = Math.max(2, Math.floor(boxH * dpr));
          canvas.style.width = `${boxW}px`;
          canvas.style.height = `${boxH}px`;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        canvas.style.transform = `translate3d(${boxLeft}px, ${boxTop}px, 0)`;
        canvas.style.opacity = '1';

        renderReferenceButtonFxFrame(ctx, canvasCssW, canvasCssH, boxLeft, boxTop, activeList);
        rafId = window.requestAnimationFrame(tick);
      } else {
        hideCanvas();
        rafId = null;
      }
    };

    const handlePointerOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const btn = getStyledButton(e.target);
      if (btn !== hoveredBtn) {
        hoveredBtn = btn;
        if (btn) activateTarget(btn, 0);
      }
    };

    const handlePointerOut = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const next = getStyledButton(e.relatedTarget);
      if (next !== hoveredBtn) {
        hoveredBtn = next;
        if (next) activateTarget(next, 0);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      const btn = getStyledButton(e.target);
      if (btn) {
        activateTarget(btn, 850);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const btn = getStyledButton(e.target);
      if (btn && btn.matches(':focus-visible')) {
        focusedBtn = btn;
        activateTarget(btn, 0);
      }
    };

    const handleFocusOut = () => {
      focusedBtn = null;
    };

    const handleVisibility = () => {
      if (document.hidden && rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden && targetMap.size > 0) {
        ensureLoop();
      }
    };

    document.addEventListener('pointerover', handlePointerOver, { passive: true });
    document.addEventListener('pointerout', handlePointerOut, { passive: true });
    document.addEventListener('pointerdown', handlePointerDown, { passive: true });
    document.addEventListener('focusin', handleFocusIn, { passive: true });
    document.addEventListener('focusout', handleFocusOut, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      observer.disconnect();
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener('pointerover', handlePointerOver);
      document.removeEventListener('pointerout', handlePointerOut);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionQuery.removeEventListener?.('change', onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="reference-button-fx-canvas"
      className="fixed top-0 left-0 z-[70] pointer-events-none select-none no-print block"
    />
  );
}
