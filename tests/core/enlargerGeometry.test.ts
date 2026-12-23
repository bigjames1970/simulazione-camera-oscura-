import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ENLARGER_CROP,
  computeCompensatedExposureSec,
  computeEnlargerLightFalloff,
  getCropRectNormalized,
  getMaxPanForZoom,
  mapPaperToNegativeUv,
  normalizeEnlargerCrop,
} from '../../src/core/enlargerGeometry';
import { printThroughEnlarger } from '../../src/core/paperCurves';

describe('Fase 2D — Ingranditore Zoom, Pan & Ritaglio (enlargerGeometry.ts)', () => {
  it('limita zoom a [1..4] e pan dentro i margini del fotogramma del negativo', () => {
    expect(getMaxPanForZoom(1.0)).toBe(0);
    expect(getMaxPanForZoom(2.0)).toBeCloseTo(0.25, 6);
    expect(getMaxPanForZoom(4.0)).toBeCloseTo(0.375, 6);

    const low = normalizeEnlargerCrop({ zoom: 0.2, panX: 0.4, panY: -0.4 });
    expect(low.zoom).toBe(1.0);
    expect(low.panX).toBe(0);
    expect(low.panY).toBe(0);

    const high = normalizeEnlargerCrop({ zoom: 8.0, panX: 0.9, panY: -0.9, autoCompensateExposure: false });
    expect(high.zoom).toBe(4.0);
    expect(high.panX).toBeCloseTo(0.375, 6);
    expect(high.panY).toBeCloseTo(-0.375, 6);
    expect(high.autoCompensateExposure).toBe(false);
  });

  it('mappa coordinate carta -> negativo in modo coerente con zoom e pan', () => {
    expect(mapPaperToNegativeUv(0.25, 0.75, DEFAULT_ENLARGER_CROP)).toEqual([0.25, 0.75]);

    const crop = { zoom: 2.0, panX: 0.1, panY: -0.1, autoCompensateExposure: true };
    // Centro carta -> (0.5 + panX, 0.5 + panY)
    const center = mapPaperToNegativeUv(0.5, 0.5, crop);
    expect(center[0]).toBeCloseTo(0.6, 6);
    expect(center[1]).toBeCloseTo(0.4, 6);

    // Bordo sinistro carta (0) -> 0.6 + (0 - 0.5)/2 = 0.35
    const left = mapPaperToNegativeUv(0, 0.5, crop);
    expect(left[0]).toBeCloseTo(0.35, 6);
    expect(left[1]).toBeCloseTo(0.4, 6);
  });

  it('calcola la legge dell’inverso del quadrato e il tempo compensato', () => {
    expect(computeEnlargerLightFalloff({ zoom: 2.0, panX: 0, panY: 0, autoCompensateExposure: true })).toBe(1.0);
    expect(computeEnlargerLightFalloff({ zoom: 2.0, panX: 0, panY: 0, autoCompensateExposure: false })).toBeCloseTo(0.25, 6);
    expect(computeCompensatedExposureSec(10, 2.0)).toBeCloseTo(40, 6);

    const base = { grade: 2.5, exposureTimeSec: 12, referenceTimeSec: 12 };
    const compensated = printThroughEnlarger(0.5, {
      ...base,
      crop: { zoom: 2.0, panX: 0, panY: 0, autoCompensateExposure: true },
    });
    const uncompensated = printThroughEnlarger(0.5, {
      ...base,
      crop: { zoom: 2.0, panX: 0, panY: 0, autoCompensateExposure: false },
    });
    // Senza compensazione la proiezione e 4 volte meno intensa -> carta piu chiara
    expect(uncompensated).toBeGreaterThan(compensated);
  });

  it('calcola correttamente il rettangolo della minimapa', () => {
    const rect = getCropRectNormalized({
      zoom: 2.0,
      panX: 0.25,
      panY: -0.25,
      autoCompensateExposure: true,
    });
    expect(rect.width).toBeCloseTo(0.5, 6);
    expect(rect.height).toBeCloseTo(0.5, 6);
    expect(rect.left).toBeCloseTo(0.5, 6);
    expect(rect.top).toBeCloseTo(0.0, 6);
  });
});
