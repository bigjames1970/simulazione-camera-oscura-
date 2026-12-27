export const EXPOSURE_TO_BATH_DURATION_MS = 1250;
export const BATH_SPLASH_PROGRESS = 0.56;

export type ChoreographyKind = 'expose-to-bath';

export interface ChoreographyPose {
  /** Intensita lampada ingranditore [0..1] durante la breve esposizione iniziale. */
  flash: number;
  /** Posizione del foglio fotografico nello spazio 3D. */
  paperX: number;
  paperY: number;
  paperZ: number;
  /** Rotazioni del foglio (radianti). */
  paperRotX: number;
  paperRotY: number;
  paperRotZ: number;
  /** Flessione morbida della carta mentre si solleva e si immerge [0..1]. */
  paperCurl: number;
  /** Progresso dell'onda circolare nella bacinella [0..1]. */
  rippleProgress: number;
  /** Visibilita/intensita dell'onda [0..1]. */
  rippleStrength: number;
  /** Quanto dell'immagine latente emerge durante il tuffo finale [0..1]. */
  revealFactor: number;
  /** Posizione della camera 3D. */
  cameraPos: readonly [number, number, number];
  /** Punto osservato dalla camera. */
  cameraLookAt: readonly [number, number, number];
  /** Opacita dell'overlay 3D [0..1] (fade-out morbido sul piano 2.5D). */
  overlayOpacity: number;
  /** True quando t ha raggiunto o superato il momento dello splash nel bagno. */
  splashTriggered: boolean;
}

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t: number): number {
  const x = 1 - clamp01(t);
  return 1 - x * x * x;
}

/**
 * Calcola la posa completa della coreografia 3D "Esponi e immergi in bacinella"
 * per un progresso normalizzato rawT in [0..1].
 *
 * Fasi:
 * - 0.00..0.16: flash di esposizione sul piano dell'ingranditore
 * - 0.16..0.56: sollevamento, lieve curvatura e volo del foglio verso la bacinella
 * - 0.56..0.78: ingresso nel liquido con onda radiale sincronizzata allo splash audio
 * - 0.78..1.00: riallineamento frontale della camera e fade-out sul piano 2.5D
 */
export function evaluateExposeToBathPose(rawT: number): ChoreographyPose {
  const t = clamp01(rawT);

  // Flash iniziale dell'ingranditore (campana rapida)
  const flashIn = smoothstep(0.0, 0.05, t);
  const flashOut = 1 - smoothstep(0.07, 0.19, t);
  const flash = flashIn * flashOut;

  // Volo laterale/verticale del foglio: dall'ingranditore (sinistra) alla bacinella (centro)
  const liftPhase = smoothstep(0.14, 0.34, t);
  const glidePhase = smoothstep(0.16, 0.58, t);
  const dipPhase = smoothstep(0.46, 0.68, t);
  const settlePhase = smoothstep(0.66, 0.86, t);

  const paperX = lerp(-0.95, 0.0, glidePhase);
  const liftHeight = liftPhase * (1 - dipPhase) * 0.92;
  const submergedOffset = lerp(0.02, -0.04, settlePhase);
  const paperY = liftHeight + submergedOffset * dipPhase;
  const paperZ = lerp(0.28, 0.0, glidePhase);

  // Inclinazione e curvatura della carta fotografica
  const airWeight = smoothstep(0.14, 0.3, t) * (1 - smoothstep(0.54, 0.74, t));
  const paperRotX = -Math.PI / 2 + airWeight * 0.42;
  const paperRotY = airWeight * 0.18;
  const paperRotZ = -airWeight * 0.28;
  const paperCurl = airWeight * 0.85;

  // Onda radiale dopo l'impatto col liquido
  const rippleProgress = clamp01((t - BATH_SPLASH_PROGRESS) / (1.0 - BATH_SPLASH_PROGRESS));
  const rippleStrength =
    t >= BATH_SPLASH_PROGRESS
      ? smoothstep(BATH_SPLASH_PROGRESS, BATH_SPLASH_PROGRESS + 0.04, t) *
        (1 - smoothstep(0.76, 1.0, t))
      : 0;

  // Leggerissima emersione latente mentre scivola nella bacinella
  const revealFactor = smoothstep(0.54, 0.96, t) * 0.22;

  // Movimento camera: parte dall'ingranditore, arretra in prospettiva e riatterra frontale
  const pullBack = smoothstep(0.04, 0.38, t);
  const landFlat = smoothstep(0.7, 1.0, t);

  const camX = lerp(lerp(-0.45, 0.85, pullBack), 0.0, landFlat);
  const camY = lerp(lerp(2.7, 2.35, pullBack), 2.55, landFlat);
  const camZ = lerp(lerp(1.4, 3.15, pullBack), 0.95, landFlat);

  const lookX = lerp(lerp(-0.65, -0.08, pullBack), 0.0, landFlat);
  const lookY = lerp(0.05, 0.0, landFlat);
  const lookZ = lerp(0.12, 0.0, landFlat);

  // Fade-in rapidissimo e fade-out morbido sul canvas 2.5D reale
  const fadeIn = easeOutCubic(t / 0.08);
  const fadeOut = 1 - smoothstep(0.8, 1.0, t);
  const overlayOpacity = clamp01(fadeIn * fadeOut);

  return {
    flash,
    paperX,
    paperY,
    paperZ,
    paperRotX,
    paperRotY,
    paperRotZ,
    paperCurl,
    rippleProgress,
    rippleStrength,
    revealFactor,
    cameraPos: [camX, camY, camZ],
    cameraLookAt: [lookX, lookY, lookZ],
    overlayOpacity,
    splashTriggered: t >= BATH_SPLASH_PROGRESS,
  };
}
