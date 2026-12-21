import type { ToningId } from '../types/pipeline';

export type BathStage = 'developer' | 'stop' | 'fixer' | 'washed';

export interface BathPassParams {
  /** Tempo trascorso nella bacinella di sviluppo (secondi, nominalmente 0..90s). */
  devSeconds: number;
  /** Stato opzionale della sequenza bacinelle (default inferito da isStopped/fixerProgress). */
  stage?: BathStage;
  /** Se true, il bagno d'arresto (Stop Bath) ha bloccato la reazione chimica. */
  isStopped?: boolean;
  /** Progresso del fissaggio [0..1]: 0 = lattiginoso, 1 = trasparente/definitivo. */
  fixerProgress?: number;
  /** Viraggio chimico della carta ('neutral' | 'selenium' | 'sepia'). */
  toning?: ToningId;
  /** Intensita del viraggio [0..1] (default 1.0). */
  toningStrength?: number;
}

export interface BathUniforms {
  resolution: readonly [number, number];
  devSeconds: number;
  isStopped: number;
  fixerProgress: number;
  toningMode: number;
  toningStrength: number;
}

/** Converte ToningId nel codice intero usato da bath.frag. */
export function toningIdToCode(toning: ToningId): number {
  if (toning === 'selenium') return 1;
  if (toning === 'sepia') return 2;
  return 0;
}

/**
 * Calcola gli uniform del Pass 3 (Bacinella / Emersione chimica e Viraggio) in TS puro,
 * mantenendo parita matematica con src/core/paperCurves.ts.
 */
export function buildBathUniforms(
  params: BathPassParams,
  width: number,
  height: number,
): BathUniforms {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const devSeconds = Number.isFinite(params.devSeconds)
    ? Math.max(0, params.devSeconds)
    : 0;

  const isStoppedBool =
    params.isStopped !== undefined
      ? params.isStopped
      : params.stage === 'stop' || params.stage === 'fixer' || params.stage === 'washed';

  let rawFixer: number;
  if (params.fixerProgress !== undefined) {
    rawFixer = params.fixerProgress;
  } else if (params.stage === 'washed') {
    rawFixer = 1;
  } else if (params.stage === 'fixer') {
    rawFixer = 0.5;
  } else if (params.stage === 'developer' || params.stage === 'stop') {
    rawFixer = 0;
  } else {
    // Default 1.0 quando chiamato direttamente senza stage: parita esatta con evaluateBathEmergence().
    rawFixer = 1;
  }
  const fixerProgress = Number.isFinite(rawFixer) ? Math.max(0, Math.min(1, rawFixer)) : 1;

  const toning = params.toning ?? 'neutral';
  const rawStrength = params.toningStrength ?? 1;
  const toningStrength = Number.isFinite(rawStrength)
    ? Math.max(0, Math.min(1, rawStrength))
    : 1;

  return {
    resolution: [safeW, safeH],
    devSeconds,
    isStopped: isStoppedBool ? 1 : 0,
    fixerProgress,
    toningMode: toningIdToCode(toning),
    toningStrength,
  };
}
