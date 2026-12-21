import type {
  AgitationPattern,
  DeveloperId,
  DeveloperProfile,
  EffectiveTankResponse,
  FilmProfile,
  TankParams,
  ZoneDevelopment,
} from '../types/pipeline';

export const DEVELOPER_PROFILES: Record<DeveloperId, DeveloperProfile> = {
  d76: {
    id: 'd76',
    label: 'Kodak D-76',
    dilution: '1+1',
    referenceTempC: 20,
    referenceTimeSec: 540,
    gammaMultiplier: 1.0,
    shadowSpeedShiftEV: 0.0,
    grainMultiplier: 1.0,
    acutanceBonus: 0.1,
  },
  rodinal: {
    id: 'rodinal',
    label: 'Rodinal',
    dilution: '1+50',
    referenceTempC: 20,
    referenceTimeSec: 780,
    gammaMultiplier: 1.08,
    shadowSpeedShiftEV: -0.25,
    grainMultiplier: 1.35,
    acutanceBonus: 0.35,
  },
  hc110: {
    id: 'hc110',
    label: 'Kodak HC-110',
    dilution: 'B (1+31)',
    referenceTempC: 20,
    referenceTimeSec: 360,
    gammaMultiplier: 1.12,
    shadowSpeedShiftEV: -0.1,
    grainMultiplier: 1.08,
    acutanceBonus: 0.18,
  },
};

const ZONE_GAMMA_MULTIPLIER: Record<ZoneDevelopment, number> = {
  'N-2': 0.72,
  'N-1': 0.85,
  N: 1.0,
  'N+1': 1.18,
  'N+2': 1.35,
};

const AGITATION_MULTIPLIER: Record<AgitationPattern, number> = {
  gentle: 0.92,
  standard: 1.0,
  vigorous: 1.1,
};

/**
 * Calcola la risposta sensitometrica effettiva della tank combinando pellicola,
 * rivelatore, temperatura, tempo, agitazione e compensazione zonale (N).
 */
export function computeTankResponse(
  film: FilmProfile,
  tank: TankParams,
): EffectiveTankResponse {
  const dev = DEVELOPER_PROFILES[tank.developerId];
  const zoneMul = ZONE_GAMMA_MULTIPLIER[tank.zoneDevelopment];
  const agitMul = AGITATION_MULTIPLIER[tank.agitation];

  // Semplificazione arrhenius-like: ogni +1 °C accelera ~8% la reazione
  const tempFactor = Math.pow(1.08, tank.tempC - dev.referenceTempC);
  const effectiveTimeRatio = (tank.timeSec * tempFactor) / dev.referenceTimeSec;
  const clampedTimeFactor = Math.max(0.55, Math.min(1.6, Math.pow(effectiveTimeRatio, 0.55)));

  const effectiveGamma =
    film.gammaRef * dev.gammaMultiplier * zoneMul * agitMul * clampedTimeFactor;

  const shadowShiftEV = dev.shadowSpeedShiftEV + (clampedTimeFactor - 1) * 0.35;
  const grainMultiplier = dev.grainMultiplier * (0.85 + 0.15 * agitMul) * clampedTimeFactor;

  return {
    effectiveGamma,
    shadowShiftEV,
    grainMultiplier,
    acutanceBonus: dev.acutanceBonus,
    zoneMultiplier: zoneMul,
  };
}
