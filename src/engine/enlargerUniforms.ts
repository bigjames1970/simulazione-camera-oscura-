import type { EnlargerParams } from '../types/pipeline';
import { gradeToContrast } from '../core/paperCurves';

export interface EnlargerPassParams {
  enlarger: EnlargerParams;
  /** Numero di strisce per il provino scalare (0 o 1 = disattivato, 2..9 = attivo). */
  testStripCount?: number;
  /** Incremento in secondi tra una striscia e la successiva (default 4s). */
  testStripStepSec?: number;
}

export interface EnlargerUniforms {
  resolution: readonly [number, number];
  contrast: number;
  exposureRatio: number;
  referenceTimeSec: number;
  preFlash: number;
  testStripCount: number;
  testStripStepSec: number;
}

/**
 * Calcola gli uniform del Pass 2 (Ingranditore) in TS puro,
 * mantenendo parita matematica con src/core/paperCurves.ts.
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

  return {
    resolution: [safeW, safeH],
    contrast: gradeToContrast(params.enlarger.grade),
    exposureRatio,
    referenceTimeSec,
    preFlash,
    testStripCount,
    testStripStepSec,
  };
}
