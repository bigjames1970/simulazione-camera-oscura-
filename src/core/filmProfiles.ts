import type { FilmId, FilmProfile, OpticalFilterId } from '../types/pipeline';

/**
 * Profili parametrici iniziali per le 3 pellicole B/N iconiche della Fase 0.
 * Valori ispirati al comportamento qualitativo dei datasheet Kodak e Ilford.
 */
export const FILM_PROFILES: Record<FilmId, FilmProfile> = {
  trix400: {
    id: 'trix400',
    label: 'Kodak Tri-X 400',
    iso: 400,
    baseFog: 0.08,
    toeLength: 0.16,
    gammaRef: 1.18,
    shoulderRoll: 0.88,
    dMax: 0.96,
    grainScale: 1.2,
    grainStrength: 0.055,
    grainDensityBias: 0.55,
    halationRadius: 2.0,
    halationStrength: 0.08,
  },
  hp5plus: {
    id: 'hp5plus',
    label: 'Ilford HP5 Plus',
    iso: 400,
    baseFog: 0.06,
    toeLength: 0.12,
    gammaRef: 0.96,
    shoulderRoll: 0.94,
    dMax: 0.93,
    grainScale: 1.05,
    grainStrength: 0.045,
    grainDensityBias: 0.5,
    halationRadius: 1.6,
    halationStrength: 0.06,
  },
  delta100: {
    id: 'delta100',
    label: 'Ilford Delta 100',
    iso: 100,
    baseFog: 0.05,
    toeLength: 0.11,
    gammaRef: 1.26,
    shoulderRoll: 0.9,
    dMax: 0.98,
    grainScale: 0.7,
    grainStrength: 0.018,
    grainDensityBias: 0.48,
    halationRadius: 1.2,
    halationStrength: 0.04,
  },
};

/**
 * Pesatura spettrale RGB lineare per filtri ottici colorati in ripresa.
 * Ogni terna è normalizzata a somma 1.0 per mantenere stabile il grigio medio.
 */
export const OPTICAL_FILTER_WEIGHTS: Record<OpticalFilterId, readonly [number, number, number]> = {
  none: [0.2126, 0.7152, 0.0722],
  yellow: [0.38, 0.56, 0.06],
  orange: [0.6, 0.38, 0.02],
  red: [0.84, 0.15, 0.01],
  green: [0.16, 0.72, 0.12],
};

/**
 * Applica il filtro spettrale su una terna RGB lineare e restituisce la luminanza scalare.
 */
export function applySpectralFilter(
  r: number,
  g: number,
  b: number,
  filter: OpticalFilterId = 'none',
): number {
  const [wr, wg, wb] = OPTICAL_FILTER_WEIGHTS[filter];
  return Math.max(0, r * wr + g * wg + b * wb);
}

/**
 * Curva caratteristica H&D (sigmoide in log-esposizione) semplificata per il negativo virtuale.
 * Restituisce densità normalizzata nell'intervallo [baseFog .. dMax].
 */
export function evaluateHDCharacteristic(
  exposure: number,
  profile: FilmProfile,
  effectiveGamma: number = profile.gammaRef,
): number {
  const safeExp = Math.max(1e-5, exposure);
  // 0.18 è il grigio medio di riferimento (Zona V)
  const logE = Math.log10(safeExp / 0.18);
  const k = Math.max(0.25, effectiveGamma) * 1.45;
  const shift = (profile.toeLength - 0.12) * 0.4;
  const sigmoid = 1 / (1 + Math.exp(-k * (logE - shift)));

  // Mappa dolcemente tra baseFog e dMax con lieve compressione di spalla
  const shouldered = Math.pow(sigmoid, 2 - profile.shoulderRoll);
  return profile.baseFog + shouldered * (profile.dMax - profile.baseFog);
}
