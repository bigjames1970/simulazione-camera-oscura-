import React, { useEffect, useRef, useState } from 'react';
import { WebGLPipeline } from '../../engine/webglPipeline';
import { useSessionStore, type ViewPass } from '../../state/sessionStore';

const VIEW_PASS_OPTIONS: ReadonlyArray<{ id: ViewPass; label: string }> = [
  { id: 'negative', label: '1. Negativo' },
  { id: 'enlarger', label: '2. Ingranditore' },
  { id: 'bath', label: '3. Bacinella' },
  { id: 'safelight', label: '4. Safelight' },
];

const ROMAN_ZONES = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export function DarkroomCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pipelineRef = useRef<WebGLPipeline | null>(null);
  const lampPosRef = useRef<[number, number]>([0.5, 0.48]);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [precisionLabel, setPrecisionLabel] = useState<string>('');
  const [isDraggingLamp, setIsDraggingLamp] = useState(false);

  const benchMode = useSessionStore((s) => s.benchMode);
  const viewPass = useSessionStore((s) => s.viewPass);
  const setViewPass = useSessionStore((s) => s.setViewPass);
  const sourceImage = useSessionStore((s) => s.sourceImage);
  const spotMeter = useSessionStore((s) => s.spotMeter);
  const sampleSpotMeter = useSessionStore((s) => s.sampleSpotMeter);
  const clearSpotMeter = useSessionStore((s) => s.clearSpotMeter);

  const filmId = useSessionStore((s) => s.filmId);
  const filter = useSessionStore((s) => s.filter);
  const cameraExposureEV = useSessionStore((s) => s.cameraExposureEV);
  const enableGrain = useSessionStore((s) => s.enableGrain);
  const enableHalation = useSessionStore((s) => s.enableHalation);
  const enableAcutance = useSessionStore((s) => s.enableAcutance);
  const tank = useSessionStore((s) => s.tank);
  const enlarger = useSessionStore((s) => s.enlarger);
  const testStripCount = useSessionStore((s) => s.testStripCount);
  const testStripStepSec = useSessionStore((s) => s.testStripStepSec);
  const bathStage = useSessionStore((s) => s.bathStage);
  const devSeconds = useSessionStore((s) => s.devSeconds);
  const isTimerRunning = useSessionStore((s) => s.isTimerRunning);
  const fixerProgress = useSessionStore((s) => s.fixerProgress);
  const toning = useSessionStore((s) => s.toning);
  const toningStrength = useSessionStore((s) => s.toningStrength);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const safelightIntensity = useSessionStore((s) => s.safelightIntensity);
  const wetSheen = useSessionStore((s) => s.wetSheen);
  const tickDevTimer = useSessionStore((s) => s.tickDevTimer);

  // Inizializzazione unica WebGLPipeline
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const pipeline = new WebGLPipeline(canvas, { maxPreviewDimension: 1600 });
      pipelineRef.current = pipeline;
      const caps = pipeline.getCapabilities();
      setPrecisionLabel(caps.precision);
      setWebglError(null);
      return () => {
        pipeline.dispose();
        pipelineRef.current = null;
      };
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'Errore inizializzazione WebGL2.');
      return undefined;
    }
  }, []);

  // Upload immagine sorgente nella GPU quando cambia
  useEffect(() => {
    const pipeline = pipelineRef.current;
    const canvas = canvasRef.current;
    if (!pipeline || !canvas || !sourceImage) return;
    const { width, height } = pipeline.uploadLinearImage(sourceImage);
    canvas.width = width;
    canvas.height = height;
  }, [sourceImage]);

  // Helper di rendering sincrono della pipeline Pass 1..4
  const renderFrame = (lampPos: readonly [number, number] = lampPosRef.current) => {
    const pipeline = pipelineRef.current;
    if (!pipeline || !sourceImage) return;
    const { width, height } = pipeline.getDimensions();
    if (width === 0 || height === 0) return;

    pipeline.renderNegative(
      {
        filmId,
        filter,
        cameraExposureEV,
        tank,
        enableGrain,
        enableHalation,
        enableAcutance,
      },
      { renderToCanvas: viewPass === 'negative' },
    );
    if (viewPass === 'negative') return;

    pipeline.renderEnlarger(
      {
        enlarger,
        testStripCount,
        testStripStepSec,
      },
      { renderToCanvas: viewPass === 'enlarger' },
    );
    if (viewPass === 'enlarger') return;

    pipeline.renderBath(
      {
        devSeconds,
        stage: bathStage,
        isStopped: bathStage !== 'developer',
        fixerProgress,
        toning,
        toningStrength,
      },
      { renderToCanvas: viewPass === 'bath' },
    );
    if (viewPass === 'bath') return;

    pipeline.renderSafelight(
      {
        mode: safelightMode,
        intensity: safelightIntensity,
        lampPosition: lampPos,
        wetSheen: benchMode === 'wet' ? wetSheen : wetSheen * 0.25,
      },
      { renderToCanvas: true },
    );
  };

  // Re-render reattivo su ogni variazione di stato
  useEffect(() => {
    renderFrame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sourceImage,
    viewPass,
    benchMode,
    filmId,
    filter,
    cameraExposureEV,
    enableGrain,
    enableHalation,
    enableAcutance,
    tank,
    enlarger,
    testStripCount,
    testStripStepSec,
    bathStage,
    devSeconds,
    fixerProgress,
    toning,
    toningStrength,
    safelightMode,
    safelightIntensity,
    wetSheen,
  ]);

  // Loop di emersione in tempo reale nella bacinella di sviluppo
  useEffect(() => {
    if (!isTimerRunning || bathStage !== 'developer') return;
    let rafId = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      tickDevTimer(dt);
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isTimerRunning, bathStage, tickDevTimer]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    sampleSpotMeter(normX, normY);
    if (isDraggingLamp || viewPass === 'safelight') {
      lampPosRef.current = [normX, 1 - normY];
      if (viewPass === 'safelight') {
        renderFrame(lampPosRef.current);
      }
    }
  };

  const zoneIdx = spotMeter ? Math.max(0, Math.min(10, Math.round(spotMeter.zone))) : 5;
  const aspectRatio = sourceImage ? `${sourceImage.width} / ${sourceImage.height}` : '3 / 2';

  return (
    <section className={`darkroom-stage mode-${benchMode}`} aria-label="Piano di stampa camera oscura">
      <div className="stage-overhead-glow" aria-hidden="true" />

      <div className={`stage-vessel ${benchMode === 'wet' ? 'is-tray' : 'is-easel'}`}>
        <div className="stage-corner-mark tl" aria-hidden="true" />
        <div className="stage-corner-mark tr" aria-hidden="true" />
        <div className="stage-corner-mark bl" aria-hidden="true" />
        <div className="stage-corner-mark br" aria-hidden="true" />

        {webglError ? (
          <div className="stage-error">
            <strong>WebGL2 non disponibile</strong>
            <p>{webglError}</p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="stage-canvas"
            style={{ aspectRatio }}
            onPointerDown={() => setIsDraggingLamp(true)}
            onPointerUp={() => setIsDraggingLamp(false)}
            onPointerLeave={() => {
              setIsDraggingLamp(false);
              clearSpotMeter();
            }}
            onPointerMove={handlePointerMove}
          />
        )}

        {benchMode === 'wet' && (
          <div className="tray-ripple-overlay" aria-hidden="true" />
        )}

        {spotMeter && !webglError && (
          <div className="spot-meter-badge" role="status">
            <span className="spot-zone-label">Zona {ROMAN_ZONES[zoneIdx]}</span>
            <span className="spot-zone-num">{spotMeter.zone.toFixed(1)}</span>
            <span className="spot-lum">L {spotMeter.luminance.toFixed(3)}</span>
          </div>
        )}
      </div>

      <div className="stage-pass-bar">
        <div className="pass-pills" role="tablist" aria-label="Seleziona stadio pipeline">
          {VIEW_PASS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={viewPass === opt.id}
              className={`pass-pill ${viewPass === opt.id ? 'active' : ''}`}
              onClick={() => setViewPass(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="stage-meta">
          {sourceImage && (
            <span>
              {sourceImage.metadata.sourceName} · {sourceImage.width}×{sourceImage.height}
            </span>
          )}
          {precisionLabel && <span className="precision-chip">GPU {precisionLabel}</span>}
        </div>
      </div>
    </section>
  );
}
