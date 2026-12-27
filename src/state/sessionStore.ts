import { create } from 'zustand';
import type {
  AgitationPattern,
  DeveloperId,
  EnlargerParams,
  FilmId,
  LinearImage,
  OpticalFilterId,
  PrintLog,
  SplitGradeParams,
  TankParams,
  ToningId,
  ZoneAnalysis,
  ZoneDevelopment,
} from '../types/pipeline';
import type { BathStage, SafelightMode } from '../engine/webglPipeline';
import { applySpectralFilter, FILM_PROFILES } from '../core/filmProfiles';
import {
  DEFAULT_DODGE_BURN_BRUSH,
  computeDodgeBurnStats,
  createDodgeBurnMaskForAspect,
  resetDodgeBurnMask,
  stampDodgeBurnBrush,
  strokeDodgeBurnSegment,
  type DodgeBurnBrush,
  type DodgeBurnMask,
  type DodgeBurnStats,
  type DodgeBurnTool,
} from '../core/dodgeBurnMask';
import {
  DEFAULT_ENLARGER_CROP,
  mapPaperToNegativeUv,
  normalizeEnlargerCrop,
} from '../core/enlargerGeometry';
import { DEFAULT_SPLIT_GRADE } from '../core/paperCurves';
import { DEVELOPER_PROFILES } from '../core/tankChemistry';
import { analyzeZoneSystem, luminanceToZone } from '../core/zoneSystem';
import type { EnlargerCropParams } from '../types/pipeline';
import type { ChoreographyKind } from '../scene3d/choreographyTimeline';

export type BenchMode = 'dry' | 'wet';
export type ViewPass = 'negative' | 'enlarger' | 'bath' | 'safelight';

export interface ActiveTransition {
  id: number;
  kind: ChoreographyKind;
}

export const PRINT_LOG_VERSION = '1.0';

export interface SpotMeterReading {
  x: number;
  y: number;
  luminance: number;
  zone: number;
}

export interface SessionSettings {
  filmId: FilmId;
  filter: OpticalFilterId;
  cameraExposureEV: number;
  enableGrain: boolean;
  enableHalation: boolean;
  enableAcutance: boolean;
  tank: TankParams;
  enlarger: EnlargerParams;
  testStripCount: number;
  testStripStepSec: number;
  toning: ToningId;
  toningStrength: number;
}

export const DEFAULT_TANK_PARAMS: TankParams = {
  developerId: 'd76',
  tempC: 20,
  timeSec: 540,
  agitation: 'standard',
  zoneDevelopment: 'N',
};

export const DEFAULT_ENLARGER_PARAMS: EnlargerParams = {
  grade: 2.5,
  exposureTimeSec: 12,
  referenceTimeSec: 12,
  preFlash: 0,
  splitGrade: { ...DEFAULT_SPLIT_GRADE },
  crop: { ...DEFAULT_ENLARGER_CROP },
};

export const DEFAULT_SETTINGS: SessionSettings = {
  filmId: 'trix400',
  filter: 'yellow',
  cameraExposureEV: 0,
  enableGrain: true,
  enableHalation: true,
  enableAcutance: true,
  tank: { ...DEFAULT_TANK_PARAMS },
  enlarger: { ...DEFAULT_ENLARGER_PARAMS },
  testStripCount: 0,
  testStripStepSec: 4,
  toning: 'neutral',
  toningStrength: 0.75,
};

const VALID_FILMS: readonly FilmId[] = ['trix400', 'hp5plus', 'delta100'];
const VALID_FILTERS: readonly OpticalFilterId[] = ['none', 'yellow', 'orange', 'red', 'green'];
const VALID_DEVS: readonly DeveloperId[] = ['d76', 'rodinal', 'hc110'];
const VALID_AGITATION: readonly AgitationPattern[] = ['gentle', 'standard', 'vigorous'];
const VALID_ZONES: readonly ZoneDevelopment[] = ['N-2', 'N-1', 'N', 'N+1', 'N+2'];
const VALID_TONING: readonly ToningId[] = ['neutral', 'selenium', 'sepia'];

function clamp(v: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, v));
}

function isOneOf<T extends string>(val: unknown, list: readonly T[]): val is T {
  return typeof val === 'string' && (list as readonly string[]).includes(val);
}

/** Calcola l'analisi del Sistema Zonale sull'immagine lineare corrente col filtro selezionato. */
export function computeZoneAnalysisForImage(
  image: LinearImage | null,
  filter: OpticalFilterId,
  cameraExposureEV: number,
): ZoneAnalysis | null {
  if (!image || image.width === 0 || image.height === 0) return null;
  const total = image.width * image.height;
  // Campioniamo fino a ~65k pixel per reattivita 60fps sugli slider
  const step = Math.max(1, Math.floor(total / 65536));
  const sampleCount = Math.ceil(total / step);
  const lum = new Float32Array(sampleCount);
  const expMul = Math.pow(2, cameraExposureEV);
  let out = 0;
  for (let i = 0; i < total; i += step) {
    const p = i * 3;
    lum[out++] =
      applySpectralFilter(
        image.linearRGB[p],
        image.linearRGB[p + 1],
        image.linearRGB[p + 2],
        filter,
      ) * expMul;
  }
  return analyzeZoneSystem(out === lum.length ? lum : lum.subarray(0, out));
}

/** Costruisce il payload PrintLog conforme al contratto src/types/pipeline.ts. */
export function buildPrintLog(
  state: Pick<
    SessionState,
    'sourceImage' | 'filmId' | 'filter' | 'cameraExposureEV' | 'tank' | 'enlarger' | 'toning'
  >,
): PrintLog {
  return {
    version: PRINT_LOG_VERSION,
    timestamp: new Date().toISOString(),
    sourceName: state.sourceImage?.metadata.sourceName ?? 'nessuna-immagine',
    filmId: state.filmId,
    filter: state.filter,
    cameraExposureEV: state.cameraExposureEV,
    tank: { ...state.tank },
    enlarger: {
      grade: state.enlarger.grade,
      exposureTimeSec: state.enlarger.exposureTimeSec,
      referenceTimeSec: state.enlarger.referenceTimeSec ?? 12,
      preFlash: state.enlarger.preFlash ?? 0,
      ...(state.enlarger.splitGrade ? { splitGrade: { ...state.enlarger.splitGrade } } : {}),
      ...(state.enlarger.crop ? { crop: { ...state.enlarger.crop } } : {}),
    },
    toning: state.toning,
  };
}

/** Serializza un PrintLog in JSON formattato pronto per il download di print_log.json. */
export function serializePrintLog(log: PrintLog): string {
  return JSON.stringify(log, null, 2);
}

/** Normalizza e applica clamp a un oggetto SplitGradeParams parziale o proveniente da JSON. */
export function normalizeSplitGrade(raw: unknown, base: SplitGradeParams = DEFAULT_SPLIT_GRADE): SplitGradeParams {
  if (!raw || typeof raw !== 'object') return { ...base };
  const sg = raw as Record<string, unknown>;
  return {
    enabled: typeof sg.enabled === 'boolean' ? sg.enabled : base.enabled,
    softGrade: clamp(Number(sg.softGrade ?? base.softGrade), 0, 5, base.softGrade),
    softTimeSec: clamp(Number(sg.softTimeSec ?? base.softTimeSec), 0, 60, base.softTimeSec),
    hardGrade: clamp(Number(sg.hardGrade ?? base.hardGrade), 0, 5, base.hardGrade),
    hardTimeSec: clamp(Number(sg.hardTimeSec ?? base.hardTimeSec), 0, 60, base.hardTimeSec),
  };
}

/** Valida e normalizza una stringa JSON come PrintLog sicuro. */
export function parsePrintLog(rawJson: string): PrintLog {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('JSON print_log non valido: impossibile analizzare la sintassi.');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('JSON print_log non valido: atteso un oggetto.');
  }
  const obj = parsed as Record<string, unknown>;
  const tankRaw = (obj.tank ?? {}) as Record<string, unknown>;
  const enlRaw = (obj.enlarger ?? {}) as Record<string, unknown>;

  if (!isOneOf(obj.filmId, VALID_FILMS)) {
    throw new Error(`filmId non supportato nel print_log: ${String(obj.filmId)}`);
  }
  if (!isOneOf(obj.filter, VALID_FILTERS)) {
    throw new Error(`filter non supportato nel print_log: ${String(obj.filter)}`);
  }
  if (!isOneOf(tankRaw.developerId, VALID_DEVS)) {
    throw new Error(`developerId non supportato nel print_log: ${String(tankRaw.developerId)}`);
  }

  const dev = DEVELOPER_PROFILES[tankRaw.developerId];

  return {
    version: typeof obj.version === 'string' ? obj.version : PRINT_LOG_VERSION,
    timestamp: typeof obj.timestamp === 'string' ? obj.timestamp : new Date().toISOString(),
    sourceName: typeof obj.sourceName === 'string' ? obj.sourceName : 'importato',
    filmId: obj.filmId,
    filter: obj.filter,
    cameraExposureEV: clamp(Number(obj.cameraExposureEV ?? 0), -4, 4, 0),
    tank: {
      developerId: tankRaw.developerId,
      tempC: clamp(Number(tankRaw.tempC ?? dev.referenceTempC), 16, 26, dev.referenceTempC),
      timeSec: clamp(Number(tankRaw.timeSec ?? dev.referenceTimeSec), 60, 1800, dev.referenceTimeSec),
      agitation: isOneOf(tankRaw.agitation, VALID_AGITATION) ? tankRaw.agitation : 'standard',
      zoneDevelopment: isOneOf(tankRaw.zoneDevelopment, VALID_ZONES)
        ? tankRaw.zoneDevelopment
        : 'N',
    },
    enlarger: {
      grade: clamp(Number(enlRaw.grade ?? 2.5), 0, 5, 2.5),
      exposureTimeSec: clamp(Number(enlRaw.exposureTimeSec ?? 12), 1, 60, 12),
      referenceTimeSec: clamp(Number(enlRaw.referenceTimeSec ?? 12), 1, 60, 12),
      preFlash: clamp(Number(enlRaw.preFlash ?? 0), 0, 0.15, 0),
      splitGrade: normalizeSplitGrade(enlRaw.splitGrade),
      crop: normalizeEnlargerCrop(enlRaw.crop),
    },
    toning: isOneOf(obj.toning, VALID_TONING) ? obj.toning : 'neutral',
  };
}

export interface SessionState extends SessionSettings {
  benchMode: BenchMode;
  viewPass: ViewPass;
  sourceImage: LinearImage | null;
  zoneAnalysis: ZoneAnalysis | null;
  spotMeter: SpotMeterReading | null;

  // Bacinella / WetBench
  bathStage: BathStage;
  devSeconds: number;
  isTimerRunning: boolean;
  fixerProgress: number;

  // Safelight / Camera Oscura
  safelightMode: SafelightMode;
  safelightIntensity: number;
  wetSheen: number;

  // Audio procedurale (Web Audio API)
  audioEnabled: boolean;
  audioVolume: number;

  // Coreografia transizioni 3D (lazy-loaded Three.js)
  choreographyEnabled: boolean;
  activeTransition: ActiveTransition | null;

  // Dodge & Burn gestuale
  dodgeBurnBrush: DodgeBurnBrush;
  dodgeBurnMask: DodgeBurnMask | null;
  dodgeBurnVersion: number;
  dodgeBurnStats: DodgeBurnStats;

  // Azioni UI / navigazione
  setBenchMode: (mode: BenchMode) => void;
  setViewPass: (pass: ViewPass) => void;
  setSourceImage: (image: LinearImage | null) => void;
  sampleSpotMeter: (normX: number, normY: number) => void;
  clearSpotMeter: () => void;

  // Azioni Negativo & Tank
  setFilmId: (filmId: FilmId) => void;
  setFilter: (filter: OpticalFilterId) => void;
  setCameraExposureEV: (ev: number) => void;
  toggleEffect: (key: 'enableGrain' | 'enableHalation' | 'enableAcutance') => void;
  updateTank: (patch: Partial<TankParams>) => void;
  setDeveloperId: (developerId: DeveloperId) => void;

  // Azioni Ingranditore
  updateEnlarger: (patch: Partial<EnlargerParams>) => void;
  updateSplitGrade: (patch: Partial<SplitGradeParams>) => void;
  updateEnlargerCrop: (patch: Partial<EnlargerCropParams>) => void;
  resetEnlargerCrop: () => void;
  setTestStrip: (count: number, stepSec?: number) => void;

  // Azioni Dodge & Burn
  setDodgeBurnTool: (tool: DodgeBurnTool) => void;
  updateDodgeBurnBrush: (patch: Partial<DodgeBurnBrush>) => void;
  applyDodgeBurnStroke: (normX: number, normY: number, prevNorm?: readonly [number, number] | null) => void;
  clearDodgeBurn: () => void;

  // Azioni Bacinella
  setBathStage: (stage: BathStage) => void;
  setDevSeconds: (seconds: number) => void;
  tickDevTimer: (deltaSec: number) => void;
  setTimerRunning: (running: boolean) => void;
  resetBath: () => void;
  setFixerProgress: (progress: number) => void;
  setToning: (toning: ToningId) => void;
  setToningStrength: (strength: number) => void;

  // Azioni Safelight
  setSafelightMode: (mode: SafelightMode) => void;
  setSafelightIntensity: (intensity: number) => void;
  setWetSheen: (wetSheen: number) => void;

  // Azioni Audio
  setAudioEnabled: (enabled: boolean) => void;
  toggleAudio: () => void;
  setAudioVolume: (volume: number) => void;

  // Azioni Coreografia 3D
  setChoreographyEnabled: (enabled: boolean) => void;
  toggleChoreography: () => void;
  triggerTransition: (kind: ChoreographyKind) => void;
  clearTransition: (id?: number) => void;

  // Print Log JSON
  exportPrintLog: () => PrintLog;
  importPrintLog: (log: PrintLog | string) => void;
  resetSession: () => void;
}

let nextTransitionId = 1;

export const useSessionStore = create<SessionState>((set, get) => ({
  ...DEFAULT_SETTINGS,
  tank: { ...DEFAULT_TANK_PARAMS },
  enlarger: { ...DEFAULT_ENLARGER_PARAMS, splitGrade: { ...DEFAULT_SPLIT_GRADE } },

  benchMode: 'dry',
  viewPass: 'safelight',
  sourceImage: null,
  zoneAnalysis: null,
  spotMeter: null,

  bathStage: 'washed',
  devSeconds: 90,
  isTimerRunning: false,
  fixerProgress: 1.0,

  safelightMode: 'red',
  safelightIntensity: 1.05,
  wetSheen: 0.25,

  audioEnabled: false,
  audioVolume: 0.6,

  choreographyEnabled: true,
  activeTransition: null,

  dodgeBurnBrush: { ...DEFAULT_DODGE_BURN_BRUSH },
  dodgeBurnMask: null,
  dodgeBurnVersion: 0,
  dodgeBurnStats: { minEV: 0, maxEV: 0, hasEdits: false },

  setBenchMode: (benchMode) =>
    set((s) => ({
      benchMode,
      // Quando si passa al banco umido, mostriamo la stampa in bacinella/safelight
      viewPass: benchMode === 'wet' && s.viewPass === 'negative' ? 'safelight' : s.viewPass,
    })),

  setViewPass: (viewPass) => set({ viewPass }),

  setSourceImage: (sourceImage) =>
    set((s) => ({
      sourceImage,
      spotMeter: null,
      zoneAnalysis: computeZoneAnalysisForImage(sourceImage, s.filter, s.cameraExposureEV),
      dodgeBurnMask: sourceImage
        ? createDodgeBurnMaskForAspect(sourceImage.width, sourceImage.height)
        : null,
      dodgeBurnVersion: s.dodgeBurnVersion + 1,
      dodgeBurnStats: { minEV: 0, maxEV: 0, hasEdits: false },
    })),

  sampleSpotMeter: (normX, normY) => {
    const { sourceImage, filter, cameraExposureEV, viewPass, enlarger } = get();
    if (!sourceImage) return;
    const [srcX, srcY] =
      viewPass === 'negative'
        ? [normX, normY]
        : mapPaperToNegativeUv(normX, normY, enlarger.crop);
    const x = Math.max(0, Math.min(sourceImage.width - 1, Math.floor(srcX * sourceImage.width)));
    const y = Math.max(0, Math.min(sourceImage.height - 1, Math.floor(srcY * sourceImage.height)));
    const idx = (y * sourceImage.width + x) * 3;
    const lum =
      applySpectralFilter(
        sourceImage.linearRGB[idx],
        sourceImage.linearRGB[idx + 1],
        sourceImage.linearRGB[idx + 2],
        filter,
      ) * Math.pow(2, cameraExposureEV);
    set({
      spotMeter: {
        x,
        y,
        luminance: lum,
        zone: luminanceToZone(lum),
      },
    });
  },

  clearSpotMeter: () => set({ spotMeter: null }),

  setFilmId: (filmId) => {
    if (!FILM_PROFILES[filmId]) return;
    set({ filmId });
  },

  setFilter: (filter) =>
    set((s) => ({
      filter,
      zoneAnalysis: computeZoneAnalysisForImage(s.sourceImage, filter, s.cameraExposureEV),
    })),

  setCameraExposureEV: (ev) => {
    const cameraExposureEV = clamp(ev, -4, 4, 0);
    set((s) => ({
      cameraExposureEV,
      zoneAnalysis: computeZoneAnalysisForImage(s.sourceImage, s.filter, cameraExposureEV),
    }));
  },

  toggleEffect: (key) => set((s) => ({ [key]: !s[key] })),

  updateTank: (patch) =>
    set((s) => ({
      tank: {
        ...s.tank,
        ...patch,
        tempC: clamp(patch.tempC ?? s.tank.tempC, 16, 26, s.tank.tempC),
        timeSec: clamp(patch.timeSec ?? s.tank.timeSec, 60, 1800, s.tank.timeSec),
      },
    })),

  setDeveloperId: (developerId) => {
    const profile = DEVELOPER_PROFILES[developerId];
    set((s) => ({
      tank: {
        ...s.tank,
        developerId,
        tempC: profile.referenceTempC,
        timeSec: profile.referenceTimeSec,
      },
    }));
  },

  updateEnlarger: (patch) =>
    set((s) => ({
      enlarger: {
        ...s.enlarger,
        ...patch,
        grade: clamp(patch.grade ?? s.enlarger.grade, 0, 5, s.enlarger.grade),
        exposureTimeSec: clamp(
          patch.exposureTimeSec ?? s.enlarger.exposureTimeSec,
          1,
          60,
          s.enlarger.exposureTimeSec,
        ),
        preFlash: clamp(patch.preFlash ?? s.enlarger.preFlash ?? 0, 0, 0.15, 0),
        splitGrade: patch.splitGrade
          ? normalizeSplitGrade(patch.splitGrade, s.enlarger.splitGrade ?? DEFAULT_SPLIT_GRADE)
          : { ...(s.enlarger.splitGrade ?? DEFAULT_SPLIT_GRADE) },
        crop: patch.crop
          ? normalizeEnlargerCrop(patch.crop, s.enlarger.crop ?? DEFAULT_ENLARGER_CROP)
          : { ...(s.enlarger.crop ?? DEFAULT_ENLARGER_CROP) },
      },
    })),

  updateSplitGrade: (patch) =>
    set((s) => ({
      enlarger: {
        ...s.enlarger,
        splitGrade: normalizeSplitGrade(
          patch,
          s.enlarger.splitGrade ?? DEFAULT_SPLIT_GRADE,
        ),
      },
    })),

  updateEnlargerCrop: (patch) =>
    set((s) => ({
      enlarger: {
        ...s.enlarger,
        crop: normalizeEnlargerCrop(patch, s.enlarger.crop ?? DEFAULT_ENLARGER_CROP),
      },
    })),

  resetEnlargerCrop: () =>
    set((s) => ({
      enlarger: {
        ...s.enlarger,
        crop: { ...DEFAULT_ENLARGER_CROP },
      },
    })),

  setTestStrip: (count, stepSec) =>
    set((s) => ({
      testStripCount: count >= 2 ? Math.min(9, Math.floor(count)) : 0,
      testStripStepSec: clamp(stepSec ?? s.testStripStepSec, 0.5, 16, s.testStripStepSec),
    })),

  setDodgeBurnTool: (tool) =>
    set((s) => ({
      dodgeBurnBrush: { ...s.dodgeBurnBrush, tool },
    })),

  updateDodgeBurnBrush: (patch) =>
    set((s) => ({
      dodgeBurnBrush: {
        tool: patch.tool ?? s.dodgeBurnBrush.tool,
        radius: clamp(patch.radius ?? s.dodgeBurnBrush.radius, 0.02, 0.45, s.dodgeBurnBrush.radius),
        strength: clamp(
          patch.strength ?? s.dodgeBurnBrush.strength,
          0.05,
          1.0,
          s.dodgeBurnBrush.strength,
        ),
        hardness: clamp(
          patch.hardness ?? s.dodgeBurnBrush.hardness,
          0.0,
          1.0,
          s.dodgeBurnBrush.hardness,
        ),
      },
    })),

  applyDodgeBurnStroke: (normX, normY, prevNorm) => {
    const s = get();
    if (s.dodgeBurnBrush.tool === 'none' || !s.sourceImage) return;
    const mask =
      s.dodgeBurnMask ?? createDodgeBurnMaskForAspect(s.sourceImage.width, s.sourceImage.height);
    const changed = prevNorm
      ? strokeDodgeBurnSegment(mask, prevNorm[0], prevNorm[1], normX, normY, s.dodgeBurnBrush)
      : stampDodgeBurnBrush(mask, normX, normY, s.dodgeBurnBrush);
    if (!changed && s.dodgeBurnMask === mask) return;
    set({
      dodgeBurnMask: mask,
      dodgeBurnVersion: s.dodgeBurnVersion + 1,
      dodgeBurnStats: computeDodgeBurnStats(mask),
    });
  },

  clearDodgeBurn: () =>
    set((s) => {
      if (s.dodgeBurnMask) {
        resetDodgeBurnMask(s.dodgeBurnMask);
      }
      return {
        dodgeBurnVersion: s.dodgeBurnVersion + 1,
        dodgeBurnStats: { minEV: 0, maxEV: 0, hasEdits: false },
      };
    }),

  setBathStage: (bathStage) =>
    set((s) => {
      if (bathStage === 'developer') {
        return {
          bathStage,
          isTimerRunning: s.devSeconds < 90,
          fixerProgress: 0,
          wetSheen: Math.max(s.wetSheen, 0.35),
        };
      }
      if (bathStage === 'stop') {
        return {
          bathStage,
          isTimerRunning: false,
          fixerProgress: 0,
          wetSheen: Math.max(s.wetSheen, 0.28),
        };
      }
      if (bathStage === 'fixer') {
        return {
          bathStage,
          isTimerRunning: false,
          fixerProgress: Math.min(0.6, Math.max(0.15, s.fixerProgress)),
          wetSheen: 0.24,
        };
      }
      return {
        bathStage: 'washed',
        isTimerRunning: false,
        fixerProgress: 1.0,
        wetSheen: 0.18,
      };
    }),

  setDevSeconds: (seconds) => set({ devSeconds: clamp(seconds, 0, 120, 0) }),

  tickDevTimer: (deltaSec) =>
    set((s) => {
      if (!s.isTimerRunning || s.bathStage !== 'developer') return s;
      const next = Math.min(120, s.devSeconds + Math.max(0, deltaSec));
      return { devSeconds: next, isTimerRunning: next < 120 };
    }),

  setTimerRunning: (running) =>
    set((s) => ({
      isTimerRunning: running,
      bathStage: running ? 'developer' : s.bathStage,
    })),

  resetBath: () =>
    set((s) => ({
      benchMode: 'wet',
      viewPass: 'safelight',
      bathStage: 'developer',
      devSeconds: 0,
      isTimerRunning: true,
      fixerProgress: 0,
      wetSheen: 0.38,
      dodgeBurnBrush: { ...s.dodgeBurnBrush, tool: 'none' },
    })),

  setFixerProgress: (progress) => set({ fixerProgress: clamp(progress, 0, 1, 0) }),

  setToning: (toning) => set({ toning }),

  setToningStrength: (strength) => set({ toningStrength: clamp(strength, 0, 1, 0.75) }),

  setSafelightMode: (safelightMode) => set({ safelightMode }),

  setSafelightIntensity: (intensity) => set({ safelightIntensity: clamp(intensity, 0.15, 1.5, 1.0) }),

  setWetSheen: (wetSheen) => set({ wetSheen: clamp(wetSheen, 0, 1, 0) }),

  setAudioEnabled: (audioEnabled) => set({ audioEnabled }),

  toggleAudio: () => set((s) => ({ audioEnabled: !s.audioEnabled })),

  setAudioVolume: (volume) => set({ audioVolume: clamp(volume, 0, 1, 0.6) }),

  setChoreographyEnabled: (choreographyEnabled) =>
    set((s) => ({
      choreographyEnabled,
      activeTransition: choreographyEnabled ? s.activeTransition : null,
    })),

  toggleChoreography: () =>
    set((s) => {
      const next = !s.choreographyEnabled;
      return {
        choreographyEnabled: next,
        activeTransition: next ? s.activeTransition : null,
      };
    }),

  triggerTransition: (kind) =>
    set((s) => {
      if (!s.choreographyEnabled) return s;
      return {
        activeTransition: { id: nextTransitionId++, kind },
      };
    }),

  clearTransition: (id) =>
    set((s) => {
      if (!s.activeTransition) return s;
      if (id !== undefined && s.activeTransition.id !== id) return s;
      return { activeTransition: null };
    }),

  exportPrintLog: () => buildPrintLog(get()),

  importPrintLog: (log) => {
    const parsed = typeof log === 'string' ? parsePrintLog(log) : parsePrintLog(JSON.stringify(log));
    set((s) => ({
      filmId: parsed.filmId,
      filter: parsed.filter,
      cameraExposureEV: parsed.cameraExposureEV,
      tank: { ...parsed.tank },
      enlarger: { ...parsed.enlarger },
      toning: parsed.toning,
      zoneAnalysis: computeZoneAnalysisForImage(
        s.sourceImage,
        parsed.filter,
        parsed.cameraExposureEV,
      ),
    }));
  },

  resetSession: () =>
    set((s) => {
      if (s.dodgeBurnMask) {
        resetDodgeBurnMask(s.dodgeBurnMask);
      }
      return {
        ...DEFAULT_SETTINGS,
        tank: { ...DEFAULT_TANK_PARAMS },
        enlarger: {
          ...DEFAULT_ENLARGER_PARAMS,
          splitGrade: { ...DEFAULT_SPLIT_GRADE },
          crop: { ...DEFAULT_ENLARGER_CROP },
        },
        dodgeBurnBrush: { ...DEFAULT_DODGE_BURN_BRUSH },
        dodgeBurnVersion: s.dodgeBurnVersion + 1,
        dodgeBurnStats: { minEV: 0, maxEV: 0, hasEdits: false },
        bathStage: 'washed',
        devSeconds: 90,
        isTimerRunning: false,
        fixerProgress: 1.0,
        zoneAnalysis: computeZoneAnalysisForImage(
          s.sourceImage,
          DEFAULT_SETTINGS.filter,
          DEFAULT_SETTINGS.cameraExposureEV,
        ),
      };
    }),
}));
