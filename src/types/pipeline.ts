/**
 * Contratti TypeScript condivisi per Camera Oscura Digitale.
 * Questo file è la "mappa minima" del progetto: va mantenuto piccolo e stabile.
 */

export type FilmId = 'trix400' | 'hp5plus' | 'delta100';
export type OpticalFilterId = 'none' | 'yellow' | 'orange' | 'red' | 'green';
export type DeveloperId = 'd76' | 'rodinal' | 'hc110';
export type ZoneDevelopment = 'N-2' | 'N-1' | 'N' | 'N+1' | 'N+2';
export type ToningId = 'neutral' | 'selenium' | 'sepia';

export interface ImageMetadata {
  sourceName: string;
  cameraMake?: string;
  cameraModel?: string;
  isRawLinear: boolean;
  bitDepth: number;
  orientation?: 1 | 3 | 6 | 8;
}

/**
 * Struttura normalizzata emessa da qualunque ImageInputAdapter
 * (fallback lineare in Fase 0, LibRaw WASM in Fase 2).
 */
export interface LinearImage {
  width: number;
  height: number;
  /** Buffer RGB lineare in virgola mobile [0..∞), tipicamente [0..1], layout RGBA? No: RGB interlacciato (w*h*3). */
  linearRGB: Float32Array;
  metadata: ImageMetadata;
}

export interface FilmProfile {
  id: FilmId;
  label: string;
  iso: number;
  /** Base + velatura minima sulla curva H&D. */
  baseFog: number;
  /** Lunghezza/morbidezza del piede della curva (toe). */
  toeLength: number;
  /** Pendenza gamma di riferimento a sviluppo N. */
  gammaRef: number;
  /** Morbidezza della spalla (shoulder). */
  shoulderRoll: number;
  /** Densità massima normalizzata. */
  dMax: number;
  /** Parametri grana procedurale. */
  grainScale: number;
  grainStrength: number;
  /** Peso della grana sui mezzitoni. */
  grainDensityBias: number;
  /** Parametri alazione (halation) sulle alte luci. */
  halationRadius: number;
  halationStrength: number;
}

export interface DeveloperProfile {
  id: DeveloperId;
  label: string;
  dilution: string;
  referenceTempC: number;
  referenceTimeSec: number;
  gammaMultiplier: number;
  shadowSpeedShiftEV: number;
  grainMultiplier: number;
  acutanceBonus: number;
}

export type AgitationPattern = 'gentle' | 'standard' | 'vigorous';

export interface TankParams {
  developerId: DeveloperId;
  tempC: number;
  timeSec: number;
  agitation: AgitationPattern;
  zoneDevelopment: ZoneDevelopment;
}

export interface EffectiveTankResponse {
  effectiveGamma: number;
  shadowShiftEV: number;
  grainMultiplier: number;
  acutanceBonus: number;
  zoneMultiplier: number;
}

export interface ZoneAnalysis {
  /** Luminanza media di riferimento (Zona V). */
  midGreyLuminance: number;
  /** Intervallo dinamico stimato in stop (EV). */
  dynamicRangeEV: number;
  /** Istogramma sulle 11 Zone (0..X), normalizzato [0..1]. */
  histogram: number[];
  /** Suggerimento automatico di sviluppo zonale. */
  suggestedDevelopment: ZoneDevelopment;
}

export interface SplitGradeParams {
  /** Attiva la doppia esposizione morbida (alte luci) + dura (ombre). */
  enabled: boolean;
  /** Grado morbido (tipicamente 0.0 / 00) per la tessitura delle alte luci. */
  softGrade: number;
  /** Tempo di esposizione con filtro morbido in secondi. */
  softTimeSec: number;
  /** Grado duro (tipicamente 5.0) per neri profondi e micro-contrasto nelle ombre. */
  hardGrade: number;
  /** Tempo di esposizione con filtro duro in secondi. */
  hardTimeSec: number;
}

export interface EnlargerCropParams {
  /** Fattore di ingrandimento / altezza testa [1.0 .. 4.0]. Default 1.0 (intero negativo). */
  zoom: number;
  /** Spostamento orizzontale normalizzato del centro [-0.5 .. +0.5]. Default 0. */
  panX: number;
  /** Spostamento verticale normalizzato del centro [-0.5 .. +0.5]. Default 0. */
  panY: number;
  /** Se true compensa automaticamente l'esposizione con la legge dell'inverso del quadrato. */
  autoCompensateExposure: boolean;
}

export interface EnlargerParams {
  /** Grado Multigrade [0.0 .. 5.0]. */
  grade: number;
  /** Tempo di esposizione in secondi. */
  exposureTimeSec: number;
  /** Tempo nominale di riferimento per la densità media (default 12s). */
  referenceTimeSec?: number;
  /** Pre-flash opzionale della carta [0..0.15]. */
  preFlash?: number;
  /** Configurazione opzionale per stampa Split-Grade (doppia esposizione). */
  splitGrade?: SplitGradeParams;
  /** Configurazione opzionale di zoom/pan/ritaglio dell'ingranditore. */
  crop?: EnlargerCropParams;
}

export interface PrintOutput {
  width: number;
  height: number;
  /** Luminanza finale sulla carta fotografica [0..1]. */
  paperLuminance: Float32Array;
}

export interface PrintLog {
  version: string;
  timestamp: string;
  sourceName: string;
  filmId: FilmId;
  filter: OpticalFilterId;
  cameraExposureEV: number;
  tank: TankParams;
  enlarger: EnlargerParams;
  toning: ToningId;
}
