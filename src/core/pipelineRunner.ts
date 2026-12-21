import type {
  EnlargerParams,
  FilmId,
  LinearImage,
  OpticalFilterId,
  PrintOutput,
  TankParams,
} from '../types/pipeline';
import { applySpectralFilter, evaluateHDCharacteristic, FILM_PROFILES } from './filmProfiles';
import { computeTankResponse } from './tankChemistry';
import { printThroughEnlarger } from './paperCurves';

export interface PipelineOptions {
  filmId: FilmId;
  filter: OpticalFilterId;
  cameraExposureEV: number;
  tank: TankParams;
  enlarger: EnlargerParams;
}

/**
 * Esegue la pipeline lineare completa (Fase 0, CPU pura):
 * RGB lineare -> filtro spettrale -> negativo virtuale H&D (tank) -> stampa carta.
 */
export function runPhase0Pipeline(
  input: LinearImage,
  options: PipelineOptions,
): { negativeDensity: Float32Array; print: PrintOutput } {
  const { width, height, linearRGB } = input;
  const pixelCount = width * height;
  const film = FILM_PROFILES[options.filmId];
  const tankResponse = computeTankResponse(film, options.tank);
  const exposureMultiplier = Math.pow(2, options.cameraExposureEV + tankResponse.shadowShiftEV);

  const negativeDensity = new Float32Array(pixelCount);
  const paperLuminance = new Float32Array(pixelCount);

  for (let i = 0; i < pixelCount; i++) {
    const j = i * 3;
    const lum = applySpectralFilter(
      linearRGB[j],
      linearRGB[j + 1],
      linearRGB[j + 2],
      options.filter,
    );
    const density = evaluateHDCharacteristic(
      lum * exposureMultiplier,
      film,
      tankResponse.effectiveGamma,
    );
    negativeDensity[i] = density;
    paperLuminance[i] = printThroughEnlarger(density, options.enlarger);
  }

  return {
    negativeDensity,
    print: {
      width,
      height,
      paperLuminance,
    },
  };
}
