import type { FilmId, LinearImage, OpticalFilterId, TankParams } from '../types/pipeline';
import { FILM_PROFILES, OPTICAL_FILTER_WEIGHTS } from '../core/filmProfiles';
import { computeTankResponse } from '../core/tankChemistry';

export type TexturePrecision = 'float32' | 'halfFloat16' | 'uint8';

export interface ExtensionSupport {
  colorBufferFloat: boolean;
  colorBufferHalfFloat: boolean;
  floatLinear: boolean;
  halfFloatLinear: boolean;
}

export interface PipelineCapabilities extends ExtensionSupport {
  precision: TexturePrecision;
  linearFilter: boolean;
  maxTextureSize: number;
}

export interface NegativePassParams {
  filmId: FilmId;
  filter: OpticalFilterId;
  cameraExposureEV: number;
  tank: TankParams;
  enableGrain?: boolean;
  enableHalation?: boolean;
  enableAcutance?: boolean;
  grainSeed?: number;
}

export interface NegativeUniforms {
  resolution: readonly [number, number];
  texelSize: readonly [number, number];
  filterWeights: readonly [number, number, number];
  exposureMultiplier: number;
  baseFog: number;
  toeLength: number;
  effectiveGamma: number;
  shoulderRoll: number;
  dMax: number;
  halationRadius: number;
  halationStrength: number;
  acutanceBonus: number;
  grainScale: number;
  grainStrength: number;
  grainDensityBias: number;
  grainSeed: number;
}

/**
 * Seleziona la precisione dei framebuffer con fallback controllato:
 * float32 (EXT_color_buffer_float) -> halfFloat16 (EXT_color_buffer_half_float) -> uint8.
 */
export function selectRenderTargetPrecision(ext: ExtensionSupport): {
  precision: TexturePrecision;
  linearFilter: boolean;
} {
  if (ext.colorBufferFloat) {
    return { precision: 'float32', linearFilter: ext.floatLinear };
  }
  if (ext.colorBufferHalfFloat) {
    return { precision: 'halfFloat16', linearFilter: ext.halfFloatLinear };
  }
  return { precision: 'uint8', linearFilter: true };
}

/**
 * Calcola gli uniform del Pass 1 (Negativo Virtuale) in TS puro,
 * mantenendo parita matematica con il core Fase 0.
 */
export function buildNegativeUniforms(
  params: NegativePassParams,
  width: number,
  height: number,
): NegativeUniforms {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const film = FILM_PROFILES[params.filmId];
  const tankResponse = computeTankResponse(film, params.tank);
  const exposureMultiplier = Math.pow(2, params.cameraExposureEV + tankResponse.shadowShiftEV);

  return {
    resolution: [safeW, safeH],
    texelSize: [1 / safeW, 1 / safeH],
    filterWeights: OPTICAL_FILTER_WEIGHTS[params.filter],
    exposureMultiplier,
    baseFog: film.baseFog,
    toeLength: film.toeLength,
    effectiveGamma: tankResponse.effectiveGamma,
    shoulderRoll: film.shoulderRoll,
    dMax: film.dMax,
    halationRadius: params.enableHalation === false ? 0 : film.halationRadius,
    halationStrength: params.enableHalation === false ? 0 : film.halationStrength,
    acutanceBonus: params.enableAcutance === false ? 0 : tankResponse.acutanceBonus,
    grainScale: film.grainScale,
    grainStrength:
      params.enableGrain === false ? 0 : film.grainStrength * tankResponse.grainMultiplier,
    grainDensityBias: film.grainDensityBias,
    grainSeed: params.grainSeed ?? 1,
  };
}

/**
 * Converte LinearImage (RGB interlacciato w*h*3) in RGBA Float32 (w*h*4) per WebGL2,
 * applicando downscale bilineare se il lato lungo supera maxLongEdge (Dual-Resolution).
 */
export function packLinearRgbToRgba(
  image: LinearImage,
  maxLongEdge: number = 2048,
): { width: number; height: number; data: Float32Array } {
  const { width: srcW, height: srcH, linearRGB } = image;
  const longEdge = Math.max(srcW, srcH);
  const scale = maxLongEdge > 0 && longEdge > maxLongEdge ? maxLongEdge / longEdge : 1;

  if (scale >= 1) {
    const pixelCount = srcW * srcH;
    const rgba = new Float32Array(pixelCount * 4);
    for (let i = 0; i < pixelCount; i++) {
      const s = i * 3;
      const d = i * 4;
      rgba[d] = linearRGB[s];
      rgba[d + 1] = linearRGB[s + 1];
      rgba[d + 2] = linearRGB[s + 2];
      rgba[d + 3] = 1.0;
    }
    return { width: srcW, height: srcH, data: rgba };
  }

  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));
  const rgba = new Float32Array(dstW * dstH * 4);

  for (let y = 0; y < dstH; y++) {
    const sy = ((y + 0.5) * srcH) / dstH - 0.5;
    const y0 = Math.max(0, Math.min(srcH - 1, Math.floor(sy)));
    const y1 = Math.max(0, Math.min(srcH - 1, y0 + 1));
    const fy = Math.max(0, Math.min(1, sy - y0));

    for (let x = 0; x < dstW; x++) {
      const sx = ((x + 0.5) * srcW) / dstW - 0.5;
      const x0 = Math.max(0, Math.min(srcW - 1, Math.floor(sx)));
      const x1 = Math.max(0, Math.min(srcW - 1, x0 + 1));
      const fx = Math.max(0, Math.min(1, sx - x0));

      const i00 = (y0 * srcW + x0) * 3;
      const i10 = (y0 * srcW + x1) * 3;
      const i01 = (y1 * srcW + x0) * 3;
      const i11 = (y1 * srcW + x1) * 3;
      const d = (y * dstW + x) * 4;

      for (let c = 0; c < 3; c++) {
        const top = linearRGB[i00 + c] * (1 - fx) + linearRGB[i10 + c] * fx;
        const bot = linearRGB[i01 + c] * (1 - fx) + linearRGB[i11 + c] * fx;
        rgba[d + c] = top * (1 - fy) + bot * fy;
      }
      rgba[d + 3] = 1.0;
    }
  }

  return { width: dstW, height: dstH, data: rgba };
}
