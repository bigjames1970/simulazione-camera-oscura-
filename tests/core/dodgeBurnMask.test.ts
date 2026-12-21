import { describe, expect, it } from 'vitest';
import {
  DODGE_BURN_MAX_EV,
  computeDodgeBurnStats,
  createDodgeBurnMask,
  createDodgeBurnMaskForAspect,
  dodgeBurnEvToFactor,
  packDodgeBurnMaskToRgba8,
  resetDodgeBurnMask,
  stampDodgeBurnBrush,
  strokeDodgeBurnSegment,
} from '../../src/core/dodgeBurnMask';
import { printThroughEnlarger } from '../../src/core/paperCurves';

describe('Fase 2B — Dodge & Burn gestuale (dodgeBurnMask.ts)', () => {
  it('crea maschere neutre proporzionali alle dimensioni dell’immagine', () => {
    const mask = createDodgeBurnMaskForAspect(1600, 1000, 256);
    expect(mask.width).toBe(256);
    expect(mask.height).toBe(160);
    expect(mask.data.length).toBe(256 * 160);
    expect(computeDodgeBurnStats(mask)).toEqual({ minEV: 0, maxEV: 0, hasEdits: false });
  });

  it('converte EV in fattori lineari e applica clamp a ±maxEV', () => {
    expect(dodgeBurnEvToFactor(0)).toBeCloseTo(1, 6);
    expect(dodgeBurnEvToFactor(1)).toBeCloseTo(2, 6);
    expect(dodgeBurnEvToFactor(-1)).toBeCloseTo(0.5, 6);
    expect(dodgeBurnEvToFactor(10)).toBeCloseTo(Math.pow(2, DODGE_BURN_MAX_EV), 6);
    expect(dodgeBurnEvToFactor(-10)).toBeCloseTo(Math.pow(2, -DODGE_BURN_MAX_EV), 6);
  });

  it('applica dodge (negativo), burn (positivo), gomma e reset correttamente', () => {
    const mask = createDodgeBurnMask(64, 64);

    // Tool 'none' non modifica la maschera
    expect(
      stampDodgeBurnBrush(mask, 0.5, 0.5, {
        tool: 'none',
        radius: 0.2,
        strength: 0.5,
        hardness: 0.2,
      }),
    ).toBe(false);

    // Burn al centro aumenta l'esposizione locale (+EV)
    expect(
      stampDodgeBurnBrush(mask, 0.5, 0.5, {
        tool: 'burn',
        radius: 0.2,
        strength: 0.8,
        hardness: 0.3,
      }),
    ).toBe(true);
    const centerIdx = 32 * 64 + 32;
    const burnVal = mask.data[centerIdx];
    expect(burnVal).toBeGreaterThan(0);

    // Dodge in un altro quadrante riduce l'esposizione (-EV)
    stampDodgeBurnBrush(mask, 0.2, 0.2, {
      tool: 'dodge',
      radius: 0.15,
      strength: 0.8,
      hardness: 0.5,
    });
    const cornerIdx = 12 * 64 + 12;
    expect(mask.data[cornerIdx]).toBeLessThan(0);

    const stats = computeDodgeBurnStats(mask);
    expect(stats.hasEdits).toBe(true);
    expect(stats.minEV).toBeLessThan(0);
    expect(stats.maxEV).toBeGreaterThan(0);

    // Gomma riduce l'intensita al centro verso 0
    stampDodgeBurnBrush(mask, 0.5, 0.5, {
      tool: 'erase',
      radius: 0.2,
      strength: 1.0,
      hardness: 0.5,
    });
    expect(mask.data[centerIdx]).toBeLessThan(burnVal);
    expect(mask.data[centerIdx]).toBeGreaterThanOrEqual(0);

    // Reset riporta tutto esattamente a 0
    resetDodgeBurnMask(mask);
    expect(computeDodgeBurnStats(mask)).toEqual({ minEV: 0, maxEV: 0, hasEdits: false });
  });

  it('interpola un tratto continuo senza buchi con strokeDodgeBurnSegment', () => {
    const mask = createDodgeBurnMask(100, 100);
    const changed = strokeDodgeBurnSegment(mask, 0.1, 0.5, 0.9, 0.5, {
      tool: 'burn',
      radius: 0.08,
      strength: 0.6,
      hardness: 0.2,
    });
    expect(changed).toBe(true);
    // Verifica che il punto medio lungo il segmento sia stato toccato
    const midVal = mask.data[50 * 100 + 50];
    expect(midVal).toBeGreaterThan(0);
    // Verifica che i bordi verticali lontani restino intatti
    expect(mask.data[5 * 100 + 50]).toBe(0);
  });

  it('codifica RGBA8 con zero esatto a byte 128 e limiti [-maxEV, +maxEV]', () => {
    const mask = createDodgeBurnMask(3, 1);
    mask.data[0] = -DODGE_BURN_MAX_EV;
    mask.data[1] = 0;
    mask.data[2] = DODGE_BURN_MAX_EV;

    const rgba = packDodgeBurnMaskToRgba8(mask);
    expect(rgba[0]).toBe(1); // -3.0 EV -> byte 1
    expect(rgba[4]).toBe(128); // 0.0 EV -> byte 128 esatto
    expect(rgba[8]).toBe(255); // +3.0 EV -> byte 255
    expect(rgba[3]).toBe(255);
    expect(rgba[7]).toBe(255);
    expect(rgba[11]).toBe(255);
  });

  it('verifica effetto fisico di Dodge (piu chiaro) e Burn (piu scuro) in printThroughEnlarger', () => {
    const base = { grade: 2.5, exposureTimeSec: 12, referenceTimeSec: 12 };
    const neutralLum = printThroughEnlarger(0.5, base, 0);
    const dodgedLum = printThroughEnlarger(0.5, base, -1.0);
    const burnedLum = printThroughEnlarger(0.5, base, +1.0);

    expect(dodgedLum).toBeGreaterThan(neutralLum);
    expect(burnedLum).toBeLessThan(neutralLum);

    const split = {
      ...base,
      splitGrade: { enabled: true, softGrade: 0, softTimeSec: 8, hardGrade: 5, hardTimeSec: 4 },
    };
    const splitNeutral = printThroughEnlarger(0.5, split, 0);
    expect(printThroughEnlarger(0.5, split, -1.0)).toBeGreaterThan(splitNeutral);
    expect(printThroughEnlarger(0.5, split, +1.0)).toBeLessThan(splitNeutral);
  });
});
