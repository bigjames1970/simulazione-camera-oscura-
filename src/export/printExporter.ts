import type {
  EnlargerParams,
  FilmId,
  LinearImage,
  OpticalFilterId,
  TankParams,
  ToningId,
} from '../types/pipeline';
import type { DodgeBurnMask } from '../core/dodgeBurnMask';
import {
  mapPaperToNegativeUv,
  normalizeEnlargerCrop,
} from '../core/enlargerGeometry';
import { applySpectralFilter, evaluateHDCharacteristic, FILM_PROFILES } from '../core/filmProfiles';
import { computeTankResponse } from '../core/tankChemistry';
import {
  applyPaperToning,
  evaluateBathEmergence,
  printThroughEnlarger,
} from '../core/paperCurves';
import { encodeTiffRgb16 } from './tiffEncoder';

export type ExportFormat = 'png' | 'tiff16';
export type ExportColorSpace = 'srgb' | 'linear';

export interface PrintExportOptions {
  filmId: FilmId;
  filter: OpticalFilterId;
  cameraExposureEV: number;
  tank: TankParams;
  enlarger: EnlargerParams;
  toning: ToningId;
  toningStrength?: number;
  dodgeBurnMask?: DodgeBurnMask | null;
  dodgeBurnHasEdits?: boolean;
  /** Se true applica anche la curva di emersione bacinella a devSeconds. */
  applyBathEmergence?: boolean;
  devSeconds?: number;
  /** Progresso fissaggio [0..1] per parità con bath.frag (default 1 = nessun velo). */
  fixerProgress?: number;
  /** Spazio colore output per TIFF 16-bit (PNG usa sempre sRGB). */
  colorSpace?: ExportColorSpace;
}

export interface FullResPrintResult {
  width: number;
  height: number;
  /** Buffer RGB lineare [0..1] dopo stampa e viraggio. */
  linearRGB: Float32Array;
  /** Buffer RGBA 8-bit pronto per ImageData / PNG (gamma display 2.2). */
  rgba8: Uint8ClampedArray;
  /** Buffer RGB 16-bit pronto per TIFF 16-bit (sRGB o lineare). */
  rgb16: Uint16Array;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function linearToDisplay(v: number): number {
  return Math.pow(clamp01(v), 1 / 2.2);
}

/**
 * Campionamento bilineare della maschera Dodge & Burn in coordinate normalizzate [0..1].
 * Ritorna il delta di esposizione in stop (EV).
 */
export function sampleDodgeBurnBilinear(
  mask: DodgeBurnMask,
  normX: number,
  normY: number,
): number {
  const w = mask.width;
  const h = mask.height;
  if (w === 0 || h === 0) return 0;
  if (w === 1 && h === 1) return mask.data[0];

  const fx = clamp01(normX) * (w - 1);
  const fy = clamp01(normY) * (h - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const v00 = mask.data[y0 * w + x0];
  const v10 = mask.data[y0 * w + x1];
  const v01 = mask.data[y1 * w + x0];
  const v11 = mask.data[y1 * w + x1];

  const top = v00 + (v10 - v00) * tx;
  const bottom = v01 + (v11 - v01) * tx;
  return top + (bottom - top) * ty;
}

/**
 * Campionamento bilineare di un buffer RGB interlacciato in coordinate normalizzate [0..1].
 */
function sampleLinearRgbBilinear(
  src: Float32Array,
  width: number,
  height: number,
  normX: number,
  normY: number,
): readonly [number, number, number] {
  const fx = clamp01(normX) * (width - 1);
  const fy = clamp01(normY) * (height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;

  const i00 = (y0 * width + x0) * 3;
  const i10 = (y0 * width + x1) * 3;
  const i01 = (y1 * width + x0) * 3;
  const i11 = (y1 * width + x1) * 3;

  const rTop = src[i00] + (src[i10] - src[i00]) * tx;
  const rBot = src[i01] + (src[i11] - src[i01]) * tx;
  const gTop = src[i00 + 1] + (src[i10 + 1] - src[i00 + 1]) * tx;
  const gBot = src[i01 + 1] + (src[i11 + 1] - src[i01 + 1]) * tx;
  const bTop = src[i00 + 2] + (src[i10 + 2] - src[i00 + 2]) * tx;
  const bBot = src[i01 + 2] + (src[i11 + 2] - src[i01 + 2]) * tx;

  return [
    rTop + (rBot - rTop) * ty,
    gTop + (gBot - gTop) * ty,
    bTop + (bBot - bTop) * ty,
  ];
}

/**
 * Esegue la pipeline sensitometrica completa a piena risoluzione sorgente (CPU):
 * ritaglio/zoom ingranditore -> filtro spettrale -> negativo H&D (tank) ->
 * ingranditore (Multigrade / Split-Grade + Dodge & Burn) -> eventuale emersione
 * -> viraggio -> buffer 8-bit e 16-bit.
 */
export function renderFullResPrint(
  image: LinearImage,
  options: PrintExportOptions,
): FullResPrintResult {
  const { width, height, linearRGB: src } = image;
  const pixelCount = width * height;
  if (width <= 0 || height <= 0 || src.length !== pixelCount * 3) {
    throw new Error(`LinearImage non valida per l'export: ${width}x${height}`);
  }

  const film = FILM_PROFILES[options.filmId];
  const tankResponse = computeTankResponse(film, options.tank);
  const exposureMultiplier = Math.pow(2, options.cameraExposureEV + tankResponse.shadowShiftEV);
  const toningStrength = clamp01(options.toningStrength ?? 0.75);
  const useDodgeBurn = Boolean(options.dodgeBurnMask && options.dodgeBurnHasEdits);
  const useBath = Boolean(options.applyBathEmergence);
  const devSeconds = options.devSeconds ?? 90;
  const useLinearTiff = options.colorSpace === 'linear';
  const crop = normalizeEnlargerCrop(options.enlarger.crop);
  const isCropped =
    crop.zoom > 1.001 || Math.abs(crop.panX) > 1e-4 || Math.abs(crop.panY) > 1e-4;

  const outLinear = new Float32Array(pixelCount * 3);
  const outRgba8 = new Uint8ClampedArray(pixelCount * 4);
  const outRgb16 = new Uint16Array(pixelCount * 3);

  const invW = width > 1 ? 1 / (width - 1) : 0;
  const invH = height > 1 ? 1 / (height - 1) : 0;

  for (let y = 0; y < height; y++) {
    const normY = y * invH;
    const rowOffset = y * width;

    for (let x = 0; x < width; x++) {
      const normX = x * invW;
      const idx = rowOffset + x;
      const p3 = idx * 3;
      const p4 = idx * 4;

      let sr: number;
      let sg: number;
      let sb: number;
      if (isCropped) {
        const [srcX, srcY] = mapPaperToNegativeUv(normX, normY, crop);
        [sr, sg, sb] = sampleLinearRgbBilinear(src, width, height, srcX, srcY);
      } else {
        sr = src[p3];
        sg = src[p3 + 1];
        sb = src[p3 + 2];
      }

      const lum = applySpectralFilter(sr, sg, sb, options.filter);
      const density = evaluateHDCharacteristic(
        lum * exposureMultiplier,
        film,
        tankResponse.effectiveGamma,
      );

      const dbEV = useDodgeBurn && options.dodgeBurnMask
        ? sampleDodgeBurnBilinear(options.dodgeBurnMask, normX, normY)
        : 0;

      let paperLum = printThroughEnlarger(density, options.enlarger, dbEV);
      if (useBath) {
        paperLum = evaluateBathEmergence(paperLum, devSeconds);
      }

      const [tr, tg, tb] = applyPaperToning(paperLum, options.toning);
      let r = clamp01(paperLum + (tr - paperLum) * toningStrength);
      let g = clamp01(paperLum + (tg - paperLum) * toningStrength);
      let b = clamp01(paperLum + (tb - paperLum) * toningStrength);

      if (useBath) {
        const unfixed = 1 - clamp01(options.fixerProgress ?? 1);
        if (unfixed > 0) {
          const veilAmount = unfixed * 0.3 * (1 - paperLum * 0.55);
          r = clamp01(r + (0.86 - r) * veilAmount);
          g = clamp01(g + (0.84 - g) * veilAmount);
          b = clamp01(b + (0.78 - b) * veilAmount);
        }
      }

      outLinear[p3] = r;
      outLinear[p3 + 1] = g;
      outLinear[p3 + 2] = b;

      const dr = linearToDisplay(r);
      const dg = linearToDisplay(g);
      const db = linearToDisplay(b);

      outRgba8[p4] = Math.round(dr * 255);
      outRgba8[p4 + 1] = Math.round(dg * 255);
      outRgba8[p4 + 2] = Math.round(db * 255);
      outRgba8[p4 + 3] = 255;

      if (useLinearTiff) {
        outRgb16[p3] = Math.round(r * 65535);
        outRgb16[p3 + 1] = Math.round(g * 65535);
        outRgb16[p3 + 2] = Math.round(b * 65535);
      } else {
        outRgb16[p3] = Math.round(dr * 65535);
        outRgb16[p3 + 1] = Math.round(dg * 65535);
        outRgb16[p3 + 2] = Math.round(db * 65535);
      }
    }
  }

  return {
    width,
    height,
    linearRGB: outLinear,
    rgba8: outRgba8,
    rgb16: outRgb16,
  };
}

/** Genera un nome file coerente per la stampa esportata. */
export function buildExportFilename(sourceName: string, format: ExportFormat): string {
  const base = sourceName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'stampa';
  return format === 'tiff16' ? `${base}_print_16bit.tif` : `${base}_print.png`;
}

/** Esporta una LinearImage elaborata a piena risoluzione come Blob PNG o TIFF 16-bit. */
export async function exportPrintToBlob(
  image: LinearImage,
  options: PrintExportOptions,
  format: ExportFormat,
): Promise<{ blob: Blob; filename: string; width: number; height: number }> {
  const result = renderFullResPrint(image, options);
  const filename = buildExportFilename(image.metadata.sourceName, format);

  if (format === 'tiff16') {
    const tiffBytes = encodeTiffRgb16(result.width, result.height, result.rgb16);
    const arrayBuffer = tiffBytes.buffer.slice(
      tiffBytes.byteOffset,
      tiffBytes.byteOffset + tiffBytes.byteLength,
    ) as ArrayBuffer;
    return {
      blob: new Blob([arrayBuffer], { type: 'image/tiff' }),
      filename,
      width: result.width,
      height: result.height,
    };
  }

  if (typeof document === 'undefined') {
    throw new Error('Export PNG richiede un ambiente browser con HTMLCanvasElement.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = result.width;
  canvas.height = result.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossibile creare contesto Canvas 2D per export PNG.');
  }
  const imageData = ctx.createImageData(result.width, result.height);
  imageData.data.set(result.rgba8);
  ctx.putImageData(imageData, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Generazione PNG fallita.'));
    }, 'image/png');
  });

  return {
    blob,
    filename,
    width: result.width,
    height: result.height,
  };
}
