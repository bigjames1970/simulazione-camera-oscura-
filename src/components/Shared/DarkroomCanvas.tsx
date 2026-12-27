import React, { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_ENLARGER_CROP,
  getCropRectNormalized,
} from '../../core/enlargerGeometry';
import { WebGLPipeline } from '../../engine/webglPipeline';
import { loadImageFile } from '../../input/fileLoader';
import { useSessionStore, type ViewPass } from '../../state/sessionStore';
import { TransitionOverlay3D } from './TransitionOverlay3D';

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
  const isPaintingRef = useRef(false);
  const prevBrushPosRef = useRef<[number, number] | null>(null);
  const panDragRef = useRef<{ startX: number; startY: number; startPanX: number; startPanY: number } | null>(null);
  const dragDepthRef = useRef(0);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [precisionLabel, setPrecisionLabel] = useState<string>('');
  const [isDraggingLamp, setIsDraggingLamp] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isDropping, setIsDropping] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [brushCursor, setBrushCursor] = useState<{ x: number; y: number; diameterPx: number } | null>(
    null,
  );

  const benchMode = useSessionStore((s) => s.benchMode);
  const viewPass = useSessionStore((s) => s.viewPass);
  const setViewPass = useSessionStore((s) => s.setViewPass);
  const sourceImage = useSessionStore((s) => s.sourceImage);
  const setSourceImage = useSessionStore((s) => s.setSourceImage);
  const choreographyEnabled = useSessionStore((s) => s.choreographyEnabled);
  const toggleChoreography = useSessionStore((s) => s.toggleChoreography);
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
  const updateEnlargerCrop = useSessionStore((s) => s.updateEnlargerCrop);
  const testStripCount = useSessionStore((s) => s.testStripCount);
  const testStripStepSec = useSessionStore((s) => s.testStripStepSec);
  const dodgeBurnBrush = useSessionStore((s) => s.dodgeBurnBrush);
  const dodgeBurnMask = useSessionStore((s) => s.dodgeBurnMask);
  const dodgeBurnVersion = useSessionStore((s) => s.dodgeBurnVersion);
  const dodgeBurnStats = useSessionStore((s) => s.dodgeBurnStats);
  const applyDodgeBurnStroke = useSessionStore((s) => s.applyDodgeBurnStroke);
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

  // Upload maschera Dodge & Burn su GPU quando cambia
  useEffect(() => {
    const pipeline = pipelineRef.current;
    if (!pipeline) return;
    if (dodgeBurnMask && dodgeBurnStats.hasEdits) {
      pipeline.uploadDodgeBurnMask(dodgeBurnMask);
    } else {
      pipeline.clearDodgeBurnMask();
    }
  }, [dodgeBurnMask, dodgeBurnVersion, dodgeBurnStats.hasEdits]);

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
        dodgeBurnEnabled: dodgeBurnStats.hasEdits,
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
    dodgeBurnVersion,
    dodgeBurnStats.hasEdits,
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

  const crop = enlarger.crop ?? DEFAULT_ENLARGER_CROP;
  const isZoomed = crop.zoom > 1.01;
  const isBrushActive =
    dodgeBurnBrush.tool !== 'none' && benchMode === 'dry' && viewPass === 'enlarger';

  const getNormalizedPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const normY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const minSide = Math.min(rect.width, rect.height);
    return {
      normX,
      normY,
      localX: e.clientX - rect.left,
      localY: e.clientY - rect.top,
      diameterPx: dodgeBurnBrush.radius * minSide * 2,
    };
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      if (viewPass === 'negative') return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = Math.max(1.0, Math.min(4.0, crop.zoom * factor));
      updateEnlargerCrop({ zoom: Number(nextZoom.toFixed(2)) });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [viewPass, crop.zoom, updateEnlargerCrop]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isBrushActive && !e.shiftKey) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const { normX, normY, localX, localY, diameterPx } = getNormalizedPointer(e);
      isPaintingRef.current = true;
      prevBrushPosRef.current = [normX, normY];
      setBrushCursor({ x: localX, y: localY, diameterPx });
      applyDodgeBurnStroke(normX, normY, null);
      return;
    }
    if (viewPass !== 'negative' && isZoomed && (!isBrushActive || e.shiftKey)) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        startPanX: crop.panX,
        startPanY: crop.panY,
      };
      return;
    }
    setIsDraggingLamp(true);
  };

  const handlePointerUp = () => {
    isPaintingRef.current = false;
    prevBrushPosRef.current = null;
    panDragRef.current = null;
    setIsDraggingLamp(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { normX, normY, localX, localY, diameterPx } = getNormalizedPointer(e);
    sampleSpotMeter(normX, normY);

    if (panDragRef.current && rect.width > 0 && rect.height > 0) {
      const dx = (e.clientX - panDragRef.current.startX) / (rect.width * crop.zoom);
      const dy = (e.clientY - panDragRef.current.startY) / (rect.height * crop.zoom);
      updateEnlargerCrop({
        panX: panDragRef.current.startPanX - dx,
        panY: panDragRef.current.startPanY - dy,
      });
      return;
    }

    if (isBrushActive) {
      setBrushCursor({ x: localX, y: localY, diameterPx });
      if (isPaintingRef.current) {
        applyDodgeBurnStroke(normX, normY, prevBrushPosRef.current);
        prevBrushPosRef.current = [normX, normY];
      }
      return;
    }

    if (isDraggingLamp || viewPass === 'safelight') {
      lampPosRef.current = [normX, 1 - normY];
      if (viewPass === 'safelight') {
        renderFrame(lampPosRef.current);
      }
    }
  };

  const hasFiles = (e: React.DragEvent<HTMLElement>) =>
    Array.from(e.dataTransfer.types).includes('Files');

  const handleDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragOver(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    setIsDropping(true);
    setDropError(null);
    try {
      const image = await loadImageFile(file);
      setSourceImage(image);
    } catch (error) {
      setDropError(error instanceof Error ? error.message : 'Errore nel caricamento del file.');
    } finally {
      setIsDropping(false);
    }
  };

  const zoneIdx = spotMeter ? Math.max(0, Math.min(10, Math.round(spotMeter.zone))) : 5;
  const aspectRatio = sourceImage ? `${sourceImage.width} / ${sourceImage.height}` : '3 / 2';
  const cropRect = getCropRectNormalized(crop);

  return (
    <section
      className={`darkroom-stage mode-${benchMode} ${isDragOver ? 'is-drag-over' : ''}`}
      aria-label="Piano di stampa camera oscura"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="stage-overhead-glow" aria-hidden="true" />

      {isDragOver && (
        <div className="stage-drop-overlay" aria-live="polite">
          <strong>Rilascia qui la fotografia</strong>
          <span>Supporta DNG/RAW (LibRaw WASM), PNG, JPEG e WebP</span>
        </div>
      )}

      {(isDropping || dropError) && (
        <div
          className={`stage-drop-status ${dropError ? 'is-error' : ''}`}
          role={dropError ? 'alert' : 'status'}
          title={dropError ?? undefined}
        >
          {isDropping ? 'Decodifica file in corso…' : dropError}
        </div>
      )}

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
          <div className="stage-canvas-wrap">
            <canvas
              ref={canvasRef}
              className={`stage-canvas ${isBrushActive ? 'is-painting' : isZoomed && viewPass !== 'negative' ? 'is-panning' : ''}`}
              style={{ aspectRatio }}
              onPointerDown={handlePointerDown}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onPointerLeave={() => {
                isPaintingRef.current = false;
                prevBrushPosRef.current = null;
                panDragRef.current = null;
                setIsDraggingLamp(false);
                setBrushCursor(null);
                clearSpotMeter();
              }}
              onPointerMove={handlePointerMove}
            />
            {isBrushActive && brushCursor && (
              <div
                className={`brush-cursor-ring tool-${dodgeBurnBrush.tool}`}
                style={{
                  left: `${brushCursor.x}px`,
                  top: `${brushCursor.y}px`,
                  width: `${brushCursor.diameterPx}px`,
                  height: `${brushCursor.diameterPx}px`,
                }}
                aria-hidden="true"
              />
            )}
          </div>
        )}

        {benchMode === 'wet' && (
          <div className="tray-ripple-overlay" aria-hidden="true" />
        )}

        {isZoomed && viewPass !== 'negative' && !webglError && (
          <div className="crop-minimap" aria-label={`Inquadratura ${crop.zoom.toFixed(1)}x`}>
            <div
              className="crop-minimap-rect"
              style={{
                left: `${cropRect.left * 100}%`,
                top: `${cropRect.top * 100}%`,
                width: `${cropRect.width * 100}%`,
                height: `${cropRect.height * 100}%`,
              }}
            />
            <span className="crop-minimap-label">{crop.zoom.toFixed(1)}×</span>
          </div>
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
          <button
            type="button"
            className={`choreo-toggle ${choreographyEnabled ? 'active' : ''}`}
            aria-pressed={choreographyEnabled}
            title="Attiva o disattiva la transizione 3D coreografata nel passaggio alla bacinella"
            onClick={toggleChoreography}
          >
            {choreographyEnabled ? '3D ON' : '3D OFF'}
          </button>
        </div>
      </div>

      <TransitionOverlay3D sourceCanvasRef={canvasRef} />
    </section>
  );
}
