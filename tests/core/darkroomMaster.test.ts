import { describe, expect, it } from 'vitest';
import { getMasterAdvice, type DarkroomMasterInput } from '../../src/core/darkroomMaster';

function baseInput(overrides: Partial<DarkroomMasterInput> = {}): DarkroomMasterInput {
  return {
    step: 'source',
    zoneAnalysis: {
      midGreyLuminance: 0.18,
      dynamicRangeEV: 5.5,
      histogram: [0.02, 0.05, 0.08, 0.1, 0.2, 0.25, 0.15, 0.08, 0.04, 0.02, 0.01],
      suggestedDevelopment: 'N',
    },
    filmId: 'trix400',
    filter: 'none',
    cameraExposureEV: 0,
    tank: {
      developerId: 'd76',
      tempC: 20,
      timeSec: 540,
      zoneDevelopment: 'N',
      agitation: 'standard',
    },
    enlarger: {
      grade: 2.5,
      exposureTimeSec: 12,
    },
    testStripCount: 0,
    dodgeBurnHasEdits: false,
    bathStage: 'developer',
    devSeconds: 0,
    fixerProgress: 0,
    toning: 'neutral',
    ...overrides,
  };
}

describe('darkroomMaster', () => {
  it('consiglia compressione su scene ad alto contrasto', () => {
    const advice = getMasterAdvice(
      baseInput({
        step: 'source',
        zoneAnalysis: {
          midGreyLuminance: 0.18,
          dynamicRangeEV: 8.5,
          histogram: [0.1, 0.1, 0.05, 0.05, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
          suggestedDevelopment: 'N-1',
        },
      }),
    );
    expect(advice.headline).toContain('alto contrasto');
    expect(advice.tip).toContain('N-1');
  });

  it('spiega il filtro rosso nel passo pellicola', () => {
    const advice = getMasterAdvice(baseInput({ step: 'film', filter: 'red' }));
    expect(advice.headline).toContain('Rosso');
  });

  it('guida la stampa Split-Grade nel passo ingranditore', () => {
    const advice = getMasterAdvice(
      baseInput({
        step: 'enlarger',
        enlarger: {
          grade: 2,
          exposureTimeSec: 10,
          splitGrade: { enabled: true, softGrade: 0, softTimeSec: 6, hardGrade: 5, hardTimeSec: 4 },
        },
      }),
    );
    expect(advice.headline).toContain('Split-Grade');
  });

  it('riconosce la fase di viraggio al selenio nel banco umido', () => {
    const advice = getMasterAdvice(
      baseInput({ step: 'wet', bathStage: 'washed', fixerProgress: 1, toning: 'selenium' }),
    );
    expect(advice.headline).toContain('Selenio');
  });
});
