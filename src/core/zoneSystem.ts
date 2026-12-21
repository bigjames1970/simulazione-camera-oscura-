import type { ZoneAnalysis, ZoneDevelopment } from '../types/pipeline';

export const MIDDLE_GREY_LINEAR = 0.18;

/**
 * Converte una luminanza lineare in Zona (0..10) secondo il Sistema Zonale di Ansel Adams.
 * Zona V corrisponde al grigio medio 0.18.
 */
export function luminanceToZone(
  luminance: number,
  midGrey: number = MIDDLE_GREY_LINEAR,
): number {
  const safeLum = Math.max(1e-6, luminance);
  const safeMid = Math.max(1e-6, midGrey);
  const ev = Math.log2(safeLum / safeMid);
  return Math.max(0, Math.min(10, 5 + ev));
}

/**
 * Suggerisce la compensazione di sviluppo zonale in base all'estensione dinamica della scena.
 */
export function suggestZoneDevelopment(dynamicRangeEV: number): ZoneDevelopment {
  if (dynamicRangeEV >= 10.5) return 'N-2';
  if (dynamicRangeEV >= 8.5) return 'N-1';
  if (dynamicRangeEV <= 4.5) return 'N+2';
  if (dynamicRangeEV <= 6.0) return 'N+1';
  return 'N';
}

/**
 * Analizza un buffer di luminanza lineare restituendo istogramma sulle 11 Zone,
 * intervallo dinamico (percentile 2%..98%) e sviluppo consigliato.
 */
export function analyzeZoneSystem(
  luminance: Float32Array,
  midGrey: number = MIDDLE_GREY_LINEAR,
): ZoneAnalysis {
  const bins = new Array<number>(11).fill(0);
  const len = luminance.length;
  if (len === 0) {
    return {
      midGreyLuminance: midGrey,
      dynamicRangeEV: 0,
      histogram: bins,
      suggestedDevelopment: 'N',
    };
  }

  for (let i = 0; i < len; i++) {
    const z = Math.round(luminanceToZone(luminance[i], midGrey));
    bins[Math.max(0, Math.min(10, z))] += 1;
  }

  const histogram = bins.map((c) => c / len);

  // Stima percentile 2% e 98% tramite campionamento leggero
  const sampleStep = Math.max(1, Math.floor(len / 4096));
  const samples: number[] = [];
  for (let i = 0; i < len; i += sampleStep) {
    samples.push(Math.max(1e-5, luminance[i]));
  }
  samples.sort((a, b) => a - b);
  const p02 = samples[Math.floor(samples.length * 0.02)] ?? midGrey;
  const p98 = samples[Math.floor(samples.length * 0.98)] ?? midGrey;
  const dynamicRangeEV = Math.max(0, Math.log2(p98 / p02));

  return {
    midGreyLuminance: midGrey,
    dynamicRangeEV,
    histogram,
    suggestedDevelopment: suggestZoneDevelopment(dynamicRangeEV),
  };
}
