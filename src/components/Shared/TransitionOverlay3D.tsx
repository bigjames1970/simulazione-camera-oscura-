import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { getDarkroomAudioEngine } from '../../audio/darkroomAudio';
import type { TransitionHandle } from '../../scene3d/exposeToBathScene';
import { useSessionStore } from '../../state/sessionStore';

interface TransitionOverlay3DProps {
  sourceCanvasRef: React.RefObject<HTMLCanvasElement | null>;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function captureSnapshotCanvas(source: HTMLCanvasElement | null): HTMLCanvasElement | null {
  if (!source || source.width === 0 || source.height === 0) return null;
  try {
    const snap = document.createElement('canvas');
    const maxEdge = 1024;
    const scale = Math.min(1, maxEdge / Math.max(source.width, source.height));
    snap.width = Math.max(1, Math.round(source.width * scale));
    snap.height = Math.max(1, Math.round(source.height * scale));
    const ctx = snap.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, snap.width, snap.height);
    return snap;
  } catch {
    return null;
  }
}

/**
 * Overlay transitorio 3D (lazy-loaded con Three.js).
 * Si monta solo durante il cambio fase e smonta subito dopo, lasciando 0% GPU a riposo.
 */
export function TransitionOverlay3D({ sourceCanvasRef }: TransitionOverlay3DProps) {
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const snapshotRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<TransitionHandle | null>(null);

  const activeTransition = useSessionStore((s) => s.activeTransition);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const sourceImage = useSessionStore((s) => s.sourceImage);
  const clearTransition = useSessionStore((s) => s.clearTransition);

  // Cattura subito lo snapshot del foglio prima che il banco umido aggiorni il canvas
  useLayoutEffect(() => {
    if (!activeTransition) {
      snapshotRef.current = null;
      return;
    }
    snapshotRef.current = captureSnapshotCanvas(sourceCanvasRef.current);
  }, [activeTransition, sourceCanvasRef]);

  useEffect(() => {
    if (!activeTransition) return undefined;

    if (prefersReducedMotion()) {
      clearTransition(activeTransition.id);
      return undefined;
    }

    const canvas = overlayCanvasRef.current;
    if (!canvas) {
      clearTransition(activeTransition.id);
      return undefined;
    }

    let cancelled = false;
    const transitionId = activeTransition.id;
    const aspectRatio = sourceImage ? sourceImage.width / Math.max(1, sourceImage.height) : 1.5;

    const finish = () => {
      if (cancelled) return;
      cancelled = true;
      handleRef.current = null;
      clearTransition(transitionId);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        handleRef.current?.cancel();
        finish();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    // Lazy-load Three.js solo quando parte la coreografia
    void import('../../scene3d/exposeToBathScene')
      .then(({ runExposeToBathTransition }) => {
        if (cancelled) return;
        handleRef.current = runExposeToBathTransition({
          canvas,
          snapshotCanvas: snapshotRef.current,
          aspectRatio,
          safelightMode,
          onSplash: () => {
            const engine = getDarkroomAudioEngine();
            if (engine.isEnabled()) {
              engine.playBathSplash('developer');
            }
          },
          onComplete: finish,
        });
      })
      .catch(() => {
        finish();
      });

    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKeyDown);
      handleRef.current?.cancel();
      handleRef.current = null;
    };
  }, [activeTransition, clearTransition, safelightMode, sourceImage]);

  if (!activeTransition) return null;

  return (
    <div
      className="stage-transition-overlay"
      role="presentation"
      title="Clicca o premi Esc per saltare l'animazione 3D"
      onClick={() => {
        handleRef.current?.cancel();
        clearTransition(activeTransition.id);
      }}
    >
      <canvas ref={overlayCanvasRef} className="stage-transition-canvas" />
      <span className="stage-transition-hint">Transizione 3D · clic per saltare</span>
    </div>
  );
}
