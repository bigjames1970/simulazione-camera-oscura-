import { describe, expect, it } from 'vitest';
import {
  BATH_SPLASH_PROGRESS,
  EXPOSURE_TO_BATH_DURATION_MS,
  evaluateExposeToBathPose,
} from '../../src/scene3d/choreographyTimeline';
import { useSessionStore } from '../../src/state/sessionStore';

describe('evaluateExposeToBathPose', () => {
  it('parte sul piano ingranditore con flash in salita e nessun splash', () => {
    const start = evaluateExposeToBathPose(0);
    expect(EXPOSURE_TO_BATH_DURATION_MS).toBeGreaterThanOrEqual(800);
    expect(start.paperX).toBeCloseTo(-0.95, 3);
    expect(start.paperCurl).toBeCloseTo(0, 3);
    expect(start.splashTriggered).toBe(false);
    expect(start.rippleStrength).toBe(0);
  });

  it('mostra il flash iniziale di esposizione nei primi frame', () => {
    const peak = evaluateExposeToBathPose(0.06);
    const later = evaluateExposeToBathPose(0.35);
    expect(peak.flash).toBeGreaterThan(0.8);
    expect(later.flash).toBe(0);
  });

  it('solleva e incurva il foglio a meta volo verso la bacinella', () => {
    const mid = evaluateExposeToBathPose(0.36);
    expect(mid.paperY).toBeGreaterThan(0.35);
    expect(mid.paperCurl).toBeGreaterThan(0.5);
    expect(mid.paperX).toBeGreaterThan(-0.95);
    expect(mid.paperX).toBeLessThan(0);
  });

  it('attiva lo splash e l onda radiale al raggiungimento del bagno', () => {
    const before = evaluateExposeToBathPose(BATH_SPLASH_PROGRESS - 0.05);
    const at = evaluateExposeToBathPose(BATH_SPLASH_PROGRESS + 0.06);
    expect(before.splashTriggered).toBe(false);
    expect(before.rippleStrength).toBe(0);
    expect(at.splashTriggered).toBe(true);
    expect(at.rippleStrength).toBeGreaterThan(0.5);
    expect(at.rippleProgress).toBeGreaterThan(0);
  });

  it('atterra piatto al centro con fade-out completo alla fine', () => {
    const end = evaluateExposeToBathPose(1);
    expect(end.paperX).toBeCloseTo(0, 3);
    expect(end.paperCurl).toBeCloseTo(0, 3);
    expect(end.overlayOpacity).toBe(0);
    expect(end.splashTriggered).toBe(true);
    expect(end.cameraPos[0]).toBeCloseTo(0, 3);
  });

  it('esegue clamp sicuro su valori fuori range o NaN', () => {
    const low = evaluateExposeToBathPose(-5);
    const high = evaluateExposeToBathPose(5);
    const nan = evaluateExposeToBathPose(Number.NaN);

    expect(low).toEqual(evaluateExposeToBathPose(0));
    expect(high).toEqual(evaluateExposeToBathPose(1));
    expect(nan).toEqual(evaluateExposeToBathPose(0));
  });
});

describe('sessionStore choreography state', () => {
  it('avvia e chiude transizioni rispettando choreographyEnabled', () => {
    const store = useSessionStore.getState();
    store.setChoreographyEnabled(true);
    store.clearTransition();

    expect(useSessionStore.getState().choreographyEnabled).toBe(true);
    expect(useSessionStore.getState().activeTransition).toBeNull();

    store.triggerTransition('expose-to-bath');
    const active = useSessionStore.getState().activeTransition;
    expect(active).not.toBeNull();
    expect(active?.kind).toBe('expose-to-bath');

    // clearTransition con id diverso non chiude la transizione corrente
    store.clearTransition((active?.id ?? 0) + 99);
    expect(useSessionStore.getState().activeTransition?.id).toBe(active?.id);

    // clearTransition con id corretto chiude la transizione
    store.clearTransition(active?.id);
    expect(useSessionStore.getState().activeTransition).toBeNull();

    // Se disabilitata, triggerTransition non avvia nulla
    store.toggleChoreography();
    expect(useSessionStore.getState().choreographyEnabled).toBe(false);
    store.triggerTransition('expose-to-bath');
    expect(useSessionStore.getState().activeTransition).toBeNull();

    // Ripristina default
    store.setChoreographyEnabled(true);
  });
});
