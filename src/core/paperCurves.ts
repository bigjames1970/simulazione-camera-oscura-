import type { EnlargerParams, SplitGradeParams, ToningId } from '../types/pipeline';
import { dodgeBurnEvToFactor } from './dodgeBurnMask';
import { computeEnlargerLightFalloff } from './enlargerGeometry';

export const DEFAULT_SPLIT_GRADE: SplitGradeParams = {
  enabled: false,
  softGrade: 0.0,
  softTimeSec: 8,
  hardGrade: 5.0,
  hardTimeSec: 4,
};

/**
 * Converte il grado carta Multigrade [0..5] in una pendenza effettiva per la curva di stampa.
 */
export function gradeToContrast(grade: number): number {
  const clamped = Math.max(0, Math.min(5, grade));
  return 0.65 + clamped * 0.48;
}

/**
 * Densità ottica sviluppata dalla carta Multigrade [0..1] data un'esposizione normalizzata.
 */
export function evaluatePaperDensity(paperExposure: number, contrast: number): number {
  const eps = 1e-4;
  const c = Math.max(eps, Math.min(1 - eps, paperExposure));
  const density = 1 / (1 + Math.pow(c / (1 - c), -contrast));
  return Math.max(0, Math.min(1, density));
}

/**
 * Mappa la densità del negativo [0..1] in luminanza finale sulla carta fotografica [0..1]
 * passando attraverso l'esposizione e il grado dell'ingranditore (singolo o Split-Grade)
 * con eventuale correzione locale Dodge & Burn espressa in stop (EV).
 */
export function printThroughEnlarger(
  negativeDensity: number,
  params: EnlargerParams,
  dodgeBurnEV: number = 0,
): number {
  const refTime = Math.max(0.05, params.referenceTimeSec ?? 12);
  const preFlash = Math.max(0, Math.min(0.15, params.preFlash ?? 0));
  const dbFactor = dodgeBurnEV !== 0 ? dodgeBurnEvToFactor(dodgeBurnEV) : 1;
  const lightFactor = dbFactor * computeEnlargerLightFalloff(params.crop);

  // Luce trasmessa dal negativo: zone dense lasciano passare poca luce -> più chiare in stampa
  const transmitted = Math.max(0, 1 - negativeDensity);

  if (params.splitGrade?.enabled) {
    const sg = params.splitGrade;
    const softRatio = Math.max(0, sg.softTimeSec / refTime) * lightFactor;
    const hardRatio = Math.max(0, sg.hardTimeSec / refTime) * lightFactor;
    const softExp = Math.max(0, Math.min(1, transmitted * softRatio + preFlash));
    const hardExp = Math.max(0, Math.min(1, transmitted * hardRatio));

    const dSoft = softExp > 0 ? evaluatePaperDensity(softExp, gradeToContrast(sg.softGrade)) : 0;
    const dHard = hardExp > 0 ? evaluatePaperDensity(hardExp, gradeToContrast(sg.hardGrade)) : 0;
    // Accumulo latente non lineare delle due esposizioni (soft + hard)
    const combinedDensity = 1 - (1 - dSoft) * (1 - dHard);
    return Math.max(0, Math.min(1, 1 - combinedDensity));
  }

  const exposureRatio = Math.max(0.05, params.exposureTimeSec / refTime) * lightFactor;
  const paperExposure = Math.max(0, Math.min(1, transmitted * exposureRatio + preFlash));

  // Curva sigmoide della carta Multigrade attorno al punto medio 0.5
  const paperLight = evaluatePaperDensity(paperExposure, gradeToContrast(params.grade));
  return Math.max(0, Math.min(1, 1 - paperLight));
}

/**
 * Simula la cinetica visiva dell'emersione chimica nella bacinella di sviluppo.
 * @param targetPaperLuminance Luminanza finale attesa sulla carta [0..1]
 * @param devSeconds Tempo trascorso nello sviluppo (nominalmente 0..90s)
 */
export function evaluateBathEmergence(
  targetPaperLuminance: number,
  devSeconds: number,
): number {
  const t = Math.max(0, devSeconds);
  // Periodo di induzione: nei primi ~2.5 secondi la carta resta bianca
  const inductionEnd = 2.5;
  if (t <= inductionEnd) return 0.94;

  const progress = (t - inductionEnd) / 57.5;
  const darkness = 1 - Math.max(0, Math.min(1, targetPaperLuminance));
  // Le ombre emergono più rapidamente dei mezzitoni e delle alte luci
  const rate = 0.55 + darkness * 1.65;
  const developed = Math.min(1, 1 - Math.exp(-progress * 2.55 * rate));

  let out = 0.94 - darkness * developed * 0.92;
  if (t > 65) {
    out -= ((t - 65) / 25) * 0.14;
  }
  return Math.max(0, Math.min(1, out));
}

/**
 * Applica un lieve viraggio chimico (neutro, selenio, seppia) a un valore di luminanza [0..1].
 */
export function applyPaperToning(
  luminance: number,
  toning: ToningId,
): readonly [number, number, number] {
  const v = Math.max(0, Math.min(1, luminance));
  if (toning === 'selenium') {
    const s = 1 - v;
    return [v * (1 - 0.04 * s), v * (1 - 0.08 * s), Math.min(1, v * (1 + 0.05 * s))];
  }
  if (toning === 'sepia') {
    return [Math.min(1, v * 1.06 + 0.02), v * 0.96, v * 0.78];
  }
  return [v, v, v];
}
