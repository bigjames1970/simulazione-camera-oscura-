export type SafelightMode = 'white' | 'red' | 'amber';

export interface SafelightPassParams {
  /** Modalita illuminazione: 'red' (Ilford 906), 'amber' (Kodak OC), 'white' (verifica). */
  mode?: SafelightMode;
  /** Intensita luminosa della lampada [0.15 .. 1.5] (default 1.0). */
  intensity?: number;
  /** Vignettatura radiale del cono della lampada [0 .. 1] (default 0.45 red/amber, 0.0 white). */
  vignetteStrength?: number;
  /** Posizione normalizzata della lampada sopra la bacinella [0..1, 0..1] (default [0.5, 0.5]). */
  lampPosition?: readonly [number, number];
  /** Fondo luminoso ambientale della camera oscura [0 .. 0.15] (default 0.025 red/amber, 0.0 white). */
  ambientFloor?: number;
  /** Riflesso speculare del bagno liquido sulla carta bagnata [0 .. 1] (default 0.0). */
  wetSheen?: number;
}

export interface SafelightUniforms {
  resolution: readonly [number, number];
  safelightMode: number;
  lampColor: readonly [number, number, number];
  intensity: number;
  vignetteStrength: number;
  lampPosition: readonly [number, number];
  ambientFloor: number;
  wetSheen: number;
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/** Converte SafelightMode nel codice intero atteso da safelight.frag. */
export function safelightModeToCode(mode: SafelightMode): number {
  if (mode === 'red') return 1;
  if (mode === 'amber') return 2;
  return 0;
}

/**
 * Restituisce lo spettro RGB lineare della lampada di camera oscura.
 * I valori sono tarati in spazio lineare affinche, dopo la codifica gamma sRGB (1/2.2),
 * riproducano fedelmente il rosso profondo (Ilford 906) e l'ambra (Kodak OC).
 */
export function safelightModeToLampColor(
  mode: SafelightMode,
): readonly [number, number, number] {
  if (mode === 'red') {
    return [0.82, 0.018, 0.006];
  }
  if (mode === 'amber') {
    return [0.92, 0.24, 0.015];
  }
  return [1.0, 1.0, 1.0];
}

/**
 * Calcola gli uniform del Pass 4 (Illuminazione Camera Oscura / Safelight) in TS puro.
 * In modalita 'white' con i default, l'output preserva la fedelta tonale della stampa fissata.
 */
export function buildSafelightUniforms(
  params: SafelightPassParams = {},
  width: number,
  height: number,
): SafelightUniforms {
  const safeW = Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1;
  const safeH = Number.isFinite(height) ? Math.max(1, Math.floor(height)) : 1;
  const mode: SafelightMode = params.mode ?? 'red';
  const isWhite = mode === 'white';

  const defaultVignette = isWhite ? 0 : 0.45;
  const defaultAmbient = isWhite ? 0 : 0.025;

  const intensity = clamp(params.intensity ?? 1.0, 0.15, 1.5, 1.0);
  const vignetteStrength = clamp(
    params.vignetteStrength ?? defaultVignette,
    0,
    1,
    defaultVignette,
  );
  const lampX = clamp(params.lampPosition?.[0] ?? 0.5, 0, 1, 0.5);
  const lampY = clamp(params.lampPosition?.[1] ?? 0.5, 0, 1, 0.5);
  const ambientFloor = clamp(
    params.ambientFloor ?? defaultAmbient,
    0,
    0.15,
    defaultAmbient,
  );
  const wetSheen = clamp(params.wetSheen ?? 0, 0, 1, 0);

  return {
    resolution: [safeW, safeH],
    safelightMode: safelightModeToCode(mode),
    lampColor: safelightModeToLampColor(mode),
    intensity,
    vignetteStrength,
    lampPosition: [lampX, lampY],
    ambientFloor,
    wetSheen,
  };
}
