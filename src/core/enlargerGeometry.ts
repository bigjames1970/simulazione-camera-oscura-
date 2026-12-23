import type { EnlargerCropParams } from '../types/pipeline';

export const MIN_ENLARGER_ZOOM = 1.0;
export const MAX_ENLARGER_ZOOM = 4.0;

export const DEFAULT_ENLARGER_CROP: EnlargerCropParams = {
  zoom: 1.0,
  panX: 0,
  panY: 0,
  autoCompensateExposure: true,
};

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

/** Limite massimo assoluto di panX/panY per restare sempre dentro il fotogramma del negativo. */
export function getMaxPanForZoom(zoom: number): number {
  const safeZoom = clamp(zoom, MIN_ENLARGER_ZOOM, MAX_ENLARGER_ZOOM, MIN_ENLARGER_ZOOM);
  return Math.max(0, 0.5 - 0.5 / safeZoom);
}

/** Normalizza e applica clamp a un oggetto EnlargerCropParams parziale o importato da JSON. */
export function normalizeEnlargerCrop(
  raw?: unknown,
  base: EnlargerCropParams = DEFAULT_ENLARGER_CROP,
): EnlargerCropParams {
  if (!raw || typeof raw !== 'object') {
    const safeZoom = clamp(base.zoom, MIN_ENLARGER_ZOOM, MAX_ENLARGER_ZOOM, 1.0);
    const maxPan = getMaxPanForZoom(safeZoom);
    return {
      zoom: safeZoom,
      panX: clamp(base.panX, -maxPan, maxPan, 0),
      panY: clamp(base.panY, -maxPan, maxPan, 0),
      autoCompensateExposure: Boolean(base.autoCompensateExposure),
    };
  }
  const obj = raw as Record<string, unknown>;
  const zoom = clamp(Number(obj.zoom ?? base.zoom), MIN_ENLARGER_ZOOM, MAX_ENLARGER_ZOOM, base.zoom);
  const maxPan = getMaxPanForZoom(zoom);
  return {
    zoom,
    panX: clamp(Number(obj.panX ?? base.panX), -maxPan, maxPan, base.panX) || 0,
    panY: clamp(Number(obj.panY ?? base.panY), -maxPan, maxPan, base.panY) || 0,
    autoCompensateExposure:
      typeof obj.autoCompensateExposure === 'boolean'
        ? obj.autoCompensateExposure
        : base.autoCompensateExposure,
  };
}

/**
 * Converte coordinate normalizzate sullo spazio carta/canvas (normY=0 in alto)
 * nelle coordinate corrispondenti sul negativo originale.
 */
export function mapPaperToNegativeUv(
  normX: number,
  normY: number,
  crop?: EnlargerCropParams,
): readonly [number, number] {
  const c = normalizeEnlargerCrop(crop);
  const negX = clamp(0.5 + c.panX + (normX - 0.5) / c.zoom, 0, 1, 0.5);
  const negY = clamp(0.5 + c.panY + (normY - 0.5) / c.zoom, 0, 1, 0.5);
  return [negX, negY];
}

/**
 * Restituisce il fattore di attenuazione luminosa secondo la legge dell'inverso del quadrato.
 * Con compensazione automatica attiva ritorna 1.0; altrimenti 1 / zoom².
 */
export function computeEnlargerLightFalloff(crop?: EnlargerCropParams): number {
  const c = normalizeEnlargerCrop(crop);
  if (c.autoCompensateExposure || c.zoom <= 1.0) return 1.0;
  return 1 / (c.zoom * c.zoom);
}

/** Tempo di esposizione equivalente per mantenere la stessa densità media a ingrandimento `zoom`. */
export function computeCompensatedExposureSec(baseTimeSec: number, zoom: number): number {
  const safeTime = Math.max(0.1, baseTimeSec);
  const safeZoom = clamp(zoom, MIN_ENLARGER_ZOOM, MAX_ENLARGER_ZOOM, 1.0);
  return safeTime * safeZoom * safeZoom;
}

/** Rettangolo normalizzato [left, top, width, height] (0..1) proiettato dal negativo sul marginatore. */
export function getCropRectNormalized(crop?: EnlargerCropParams): {
  left: number;
  top: number;
  width: number;
  height: number;
} {
  const c = normalizeEnlargerCrop(crop);
  const size = 1 / c.zoom;
  return {
    left: Math.max(0, Math.min(1 - size, 0.5 + c.panX - size / 2)),
    top: Math.max(0, Math.min(1 - size, 0.5 + c.panY - size / 2)),
    width: size,
    height: size,
  };
}
