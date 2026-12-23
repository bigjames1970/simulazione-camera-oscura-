import type { EnlargerParams } from '../types/pipeline';
import { DODGE_BURN_MAX_EV } from '../core/dodgeBurnMask';
import {
  computeEnlargerLightFalloff,
  normalizeEnlargerCrop,
} from '../core/enlargerGeometry';
import { DEFAULT_SPLIT_GRADE, gradeToContrast } from '../core/paperCurves';

export interface EnlargerPassParams {
  enlarger: EnlargerParams;
  /** Numero di strisce per il provino scalare (0 o 1 = disattivato, 2..9 = attivo). */
  testStripCount?: number;
  /** Incremento in secondi tra una striscia e la successiva (default 4s). */
  testStripStepSec?: number;
  /** Abilita il campionamento della texture maschera Dodge & Burn (TEXTURE1). */
  dodgeBurnEnabled?: boolean;
  /** Escursione massima in stop (EV) codificata nella texture maschera. */
  dodgeBurnMaxEV?: number;
}

export interface EnlargerUniforms {
  resolution: readonly [number, number];
  contrast: number;
  exposureRatio: number;
  referenceTimeSec: number;
  preFlash: number;
  splitGradeEnabled: 0 | 1;
  softContrast: number;
  hardContrast: number;
  softExposureRatio: number;
  hardExposureRatio: number;
  testStripCount: number;
  testStripStepSec: number;
  dodgeBurnEnabled: 0 | 1;
  dodgeBurnMaxEV: number;
  zoom: number;
  /** Centro del ritaglio nello spazio UV OpenGL (y=0 in basso, y=1 in alto). */
  cropCenter: readonly [number, number];
  lightFalloff: number;
}

/**
 * Calcola gli uniform del Pass 2 (Ingranditore) in TS puro,
 * mantenendo parita matematica con src/core/paperCurves.ts, dodgeBurnMask.ts e enlargerGeometry.ts.
 */
export function buildEnlargerUniforms(
  params: EnlargerPassParams,
  width: number,
  height: number,
): EnlargerUniforms {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const referenceTimeSec = Math.max(0.05, params.enlarger.referenceTimeSec ?? 12);
  const exposureRatio = Math.max(0.05, params.enlarger.exposureTimeSec / referenceTimeSec);
  const preFlash = Math.max(0, Math.min(0.15, params.enlarger.preFlash ?? 0));
  const rawStrips = Math.floor(params.testStripCount ?? 0);
  const testStripCount = rawStrips >= 2 ? Math.min(9, rawStrips) : 0;
  const testStripStepSec = Math.max(0.5, params.testStripStepSec ?? 4);

  const sg = params.enlarger.splitGrade ?? DEFAULT_SPLIT_GRADE;
  const splitGradeEnabled: 0 | 1 = sg.enabled ? 1 : 0;
  const softContrast = gradeToContrast(sg.softGrade);
  const hardContrast = gradeToContrast(sg.hardGrade);
  const softExposureRatio = Math.max(0, sg.softTimeSec / referenceTimeSec);
  const hardExposureRatio = Math.max(0, sg.hardTimeSec / referenceTimeSec);

  const dodgeBurnEnabled: 0 | 1 = params.dodgeBurnEnabled ? 1 : 0;
  const dodgeBurnMaxEV = Math.max(0.5, Math.min(6, params.dodgeBurnMaxEV ?? DODGE_BURN_MAX_EV));

  const crop = normalizeEnlargerCrop(params.enlarger.crop);
  const lightFalloff = computeEnlargerLightFalloff(crop);

  return {
    resolution: [safeW, safeH],
    contrast: gradeToContrast(params.enlarger.grade),
    exposureRatio,
    referenceTimeSec,
    preFlash,
    splitGradeEnabled,
    softContrast,
    hardContrast,
    softExposureRatio,
    hardExposureRatio,
    testStripCount,
    testStripStepSec,
    dodgeBurnEnabled,
    dodgeBurnMaxEV,
    zoom: crop.zoom,
    cropCenter: [0.5 + crop.panX, 0.5 - crop.panY],
    lightFalloff,
  };
}
