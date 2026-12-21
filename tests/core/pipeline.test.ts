import { describe, expect, it } from 'vitest';
import {
  applySpectralFilter,
  evaluateHDCharacteristic,
  FILM_PROFILES,
} from '../../src/core/filmProfiles';
import { computeTankResponse } from '../../src/core/tankChemistry';
import {
  analyzeZoneSystem,
  luminanceToZone,
  MIDDLE_GREY_LINEAR,
  suggestZoneDevelopment,
} from '../../src/core/zoneSystem';
import {
  applyPaperToning,
  evaluateBathEmergence,
  printThroughEnlarger,
} from '../../src/core/paperCurves';
import { runPhase0Pipeline } from '../../src/core/pipelineRunner';
import { createZoneStepWedge, rgba8ToLinearImage } from '../../src/input/linearFallback';

describe('Sistema Zonale', () => {
  it('mappa il grigio medio 0.18 in Zona V', () => {
    expect(luminanceToZone(MIDDLE_GREY_LINEAR)).toBeCloseTo(5, 5);
  });

  it('scala esattamente di 1 zona per stop EV', () => {
    expect(luminanceToZone(MIDDLE_GREY_LINEAR * 4)).toBeCloseTo(7, 5);
    expect(luminanceToZone(MIDDLE_GREY_LINEAR / 4)).toBeCloseTo(3, 5);
  });

  it('suggerisce contrazione per scene ampie ed espansione per scene piatte', () => {
    expect(suggestZoneDevelopment(11)).toBe('N-2');
    expect(suggestZoneDevelopment(9)).toBe('N-1');
    expect(suggestZoneDevelopment(7)).toBe('N');
    expect(suggestZoneDevelopment(5.2)).toBe('N+1');
    expect(suggestZoneDevelopment(3.5)).toBe('N+2');
  });

  it('calcola istogramma normalizzato e range dinamico coerente', () => {
    const wedge = createZoneStepWedge(4, 11);
    const lums = new Float32Array(wedge.width * wedge.height);
    for (let i = 0; i < lums.length; i++) {
      lums[i] = wedge.linearRGB[i * 3];
    }
    const analysis = analyzeZoneSystem(lums);
    const sum = analysis.histogram.reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 5);
    expect(analysis.dynamicRangeEV).toBeGreaterThan(6);
  });
});

describe('Pellicola, Filtri e Tank', () => {
  it('il filtro rosso scurisce il blu e schiarisce il rosso rispetto al filtro off', () => {
    const blueNone = applySpectralFilter(0, 0, 1, 'none');
    const blueRed = applySpectralFilter(0, 0, 1, 'red');
    expect(blueRed).toBeLessThan(blueNone);

    const redNone = applySpectralFilter(1, 0, 0, 'none');
    const redRed = applySpectralFilter(1, 0, 0, 'red');
    expect(redRed).toBeGreaterThan(redNone);
  });

  it('la curva H&D è monotona crescente e compresa in [baseFog .. dMax]', () => {
    const film = FILM_PROFILES.trix400;
    const dLow = evaluateHDCharacteristic(0.001, film);
    const dMid = evaluateHDCharacteristic(0.18, film);
    const dHigh = evaluateHDCharacteristic(2.0, film);

    expect(dLow).toBeGreaterThanOrEqual(film.baseFog);
    expect(dHigh).toBeLessThanOrEqual(film.dMax);
    expect(dLow).toBeLessThan(dMid);
    expect(dMid).toBeLessThan(dHigh);
  });

  it('lo sviluppo N+1 aumenta il gamma effettivo rispetto a N e N-1', () => {
    const film = FILM_PROFILES.hp5plus;
    const base = {
      developerId: 'd76' as const,
      tempC: 20,
      timeSec: 540,
      agitation: 'standard' as const,
    };
    const rMinus = computeTankResponse(film, { ...base, zoneDevelopment: 'N-1' });
    const rNorm = computeTankResponse(film, { ...base, zoneDevelopment: 'N' });
    const rPlus = computeTankResponse(film, { ...base, zoneDevelopment: 'N+1' });

    expect(rMinus.effectiveGamma).toBeLessThan(rNorm.effectiveGamma);
    expect(rNorm.effectiveGamma).toBeLessThan(rPlus.effectiveGamma);
  });
});

describe('Ingranditore, Bacinella e Viraggio', () => {
  it('maggior tempo di esposizione produce una stampa più scura', () => {
    const shortPrint = printThroughEnlarger(0.5, { grade: 2.5, exposureTimeSec: 6 });
    const longPrint = printThroughEnlarger(0.5, { grade: 2.5, exposureTimeSec: 20 });
    expect(longPrint).toBeLessThan(shortPrint);
  });

  it('Split-Grade rispetta i casi limite (solo morbido, solo duro) ed è monotono', () => {
    const onlySoft = printThroughEnlarger(0.55, {
      grade: 2.5,
      exposureTimeSec: 12,
      splitGrade: { enabled: true, softGrade: 0, softTimeSec: 10, hardGrade: 5, hardTimeSec: 0 },
    });
    const singleSoft = printThroughEnlarger(0.55, { grade: 0, exposureTimeSec: 10 });
    expect(onlySoft).toBeCloseTo(singleSoft, 6);

    const onlyHard = printThroughEnlarger(0.35, {
      grade: 2.5,
      exposureTimeSec: 12,
      splitGrade: { enabled: true, softGrade: 0, softTimeSec: 0, hardGrade: 5, hardTimeSec: 8 },
    });
    const singleHard = printThroughEnlarger(0.35, { grade: 5, exposureTimeSec: 8 });
    expect(onlyHard).toBeCloseTo(singleHard, 6);

    const combined = printThroughEnlarger(0.5, {
      grade: 2.5,
      exposureTimeSec: 12,
      splitGrade: { enabled: true, softGrade: 0, softTimeSec: 8, hardGrade: 5, hardTimeSec: 4 },
    });
    const softBase = printThroughEnlarger(0.5, {
      grade: 2.5,
      exposureTimeSec: 12,
      splitGrade: { enabled: true, softGrade: 0, softTimeSec: 8, hardGrade: 5, hardTimeSec: 0 },
    });
    expect(combined).toBeLessThan(softBase);
    expect(combined).toBeGreaterThanOrEqual(0);
    expect(combined).toBeLessThanOrEqual(1);
  });

  it('emersione in bacinella rispetta il periodo di induzione iniziale', () => {
    const t0 = evaluateBathEmergence(0.1, 0.5);
    const tMid = evaluateBathEmergence(0.1, 20);
    const tDone = evaluateBathEmergence(0.1, 60);

    expect(t0).toBeCloseTo(0.94, 5);
    expect(tMid).toBeLessThan(t0);
    expect(tDone).toBeLessThan(tMid);
  });

  it('il viraggio seppia riscalda e il selenio raffredda le ombre', () => {
    const [sr, sg, sb] = applyPaperToning(0.25, 'sepia');
    expect(sr).toBeGreaterThan(sb);
    expect(sr).toBeGreaterThan(sg);

    const [xr, , xb] = applyPaperToning(0.25, 'selenium');
    expect(xb).toBeGreaterThan(xr);
  });
});

describe('Pipeline end-to-end Fase 0', () => {
  it('trasforma correttamente uno step wedge sintetico da lineare a stampa', () => {
    const wedge = createZoneStepWedge(2, 11);
    const { negativeDensity, print } = runPhase0Pipeline(wedge, {
      filmId: 'delta100',
      filter: 'none',
      cameraExposureEV: 0,
      tank: {
        developerId: 'rodinal',
        tempC: 20,
        timeSec: 780,
        agitation: 'standard',
        zoneDevelopment: 'N',
      },
      enlarger: {
        grade: 2.5,
        exposureTimeSec: 12,
      },
    });

    expect(print.width).toBe(11);
    expect(print.height).toBe(2);
    // Zona 0 ha densità negativa minore di Zona X -> risulta più scura in stampa
    expect(negativeDensity[0]).toBeLessThan(negativeDensity[10]);
    expect(print.paperLuminance[0]).toBeLessThan(print.paperLuminance[10]);
  });

  it('converte un buffer RGBA 8-bit in LinearImage', () => {
    const rgba = new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 255,
    ]);
    const img = rgba8ToLinearImage(rgba, 2, 1, 'test.png');
    expect(img.linearRGB[0]).toBe(0);
    expect(img.linearRGB[3]).toBeCloseTo(1, 5);
  });
});
