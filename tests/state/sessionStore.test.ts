import { beforeEach, describe, expect, it } from 'vitest';
import { createZoneStepWedge } from '../../src/input/linearFallback';
import {
  DEFAULT_SETTINGS,
  parsePrintLog,
  serializePrintLog,
  useSessionStore,
} from '../../src/state/sessionStore';

describe('sessionStore (Zustand + print_log.json)', () => {
  beforeEach(() => {
    useSessionStore.getState().setSourceImage(null);
    useSessionStore.getState().resetSession();
  });

  it('imposta sourceImage e calcola automaticamente l’analisi del Sistema Zonale', () => {
    const wedge = createZoneStepWedge(4, 11);
    useSessionStore.getState().setSourceImage(wedge);

    const state = useSessionStore.getState();
    expect(state.zoneAnalysis).not.toBeNull();
    expect(state.zoneAnalysis?.histogram).toHaveLength(11);
    expect(state.zoneAnalysis?.dynamicRangeEV).toBeGreaterThan(7);
  });

  it('aggiorna il spot meter sulla scala zonale', () => {
    const wedge = createZoneStepWedge(2, 11);
    useSessionStore.getState().setSourceImage(wedge);
    useSessionStore.getState().sampleSpotMeter(0.5, 0.5);

    const spot = useSessionStore.getState().spotMeter;
    expect(spot).not.toBeNull();
    expect(spot?.zone).toBeCloseTo(5, 0);
  });

  it('serializza e reimporta fedelmente print_log.json', () => {
    const store = useSessionStore.getState();
    store.setSourceImage(createZoneStepWedge(2, 11));
    store.setFilmId('delta100');
    store.setFilter('red');
    store.setCameraExposureEV(0.7);
    store.setDeveloperId('rodinal');
    store.updateTank({ tempC: 21, agitation: 'gentle', zoneDevelopment: 'N-1' });
    store.updateEnlarger({ grade: 3.5, exposureTimeSec: 18, preFlash: 0.04 });
    store.setToning('selenium');

    const json = serializePrintLog(useSessionStore.getState().exportPrintLog());
    const parsed = parsePrintLog(json);

    expect(parsed.filmId).toBe('delta100');
    expect(parsed.filter).toBe('red');
    expect(parsed.cameraExposureEV).toBeCloseTo(0.7, 5);
    expect(parsed.tank.developerId).toBe('rodinal');
    expect(parsed.tank.tempC).toBe(21);
    expect(parsed.tank.agitation).toBe('gentle');
    expect(parsed.tank.zoneDevelopment).toBe('N-1');
    expect(parsed.enlarger.grade).toBe(3.5);
    expect(parsed.enlarger.exposureTimeSec).toBe(18);
    expect(parsed.enlarger.preFlash).toBeCloseTo(0.04, 5);
    expect(parsed.toning).toBe('selenium');

    // Reset e reimportazione nello store
    useSessionStore.getState().resetSession();
    expect(useSessionStore.getState().filmId).toBe(DEFAULT_SETTINGS.filmId);
    useSessionStore.getState().importPrintLog(json);
    expect(useSessionStore.getState().filmId).toBe('delta100');
    expect(useSessionStore.getState().toning).toBe('selenium');
    expect(useSessionStore.getState().tank.zoneDevelopment).toBe('N-1');
  });

  it('rifiuta JSON print_log non valido o con filmId/developerId sconosciuti', () => {
    expect(() => parsePrintLog('{broken')).toThrow(/JSON print_log non valido/);
    expect(() =>
      parsePrintLog(
        JSON.stringify({
          filmId: 'unknown',
          filter: 'none',
          tank: { developerId: 'd76' },
        }),
      ),
    ).toThrow(/filmId non supportato/);
    expect(() =>
      parsePrintLog(
        JSON.stringify({
          filmId: 'trix400',
          filter: 'none',
          tank: { developerId: 'mystery' },
        }),
      ),
    ).toThrow(/developerId non supportato/);
  });

  it('gestisce timer di sviluppo, arresto e reset della bacinella', () => {
    useSessionStore.getState().resetBath();
    expect(useSessionStore.getState().benchMode).toBe('wet');
    expect(useSessionStore.getState().bathStage).toBe('developer');
    expect(useSessionStore.getState().isTimerRunning).toBe(true);
    expect(useSessionStore.getState().devSeconds).toBe(0);

    useSessionStore.getState().tickDevTimer(12.5);
    expect(useSessionStore.getState().devSeconds).toBeCloseTo(12.5, 4);

    useSessionStore.getState().setBathStage('stop');
    expect(useSessionStore.getState().isTimerRunning).toBe(false);
    useSessionStore.getState().tickDevTimer(10);
    expect(useSessionStore.getState().devSeconds).toBeCloseTo(12.5, 4);

    useSessionStore.getState().setBathStage('washed');
    expect(useSessionStore.getState().fixerProgress).toBe(1);
  });

  it('clampa i parametri critici di ingranditore, tank e test strip', () => {
    const store = useSessionStore.getState();
    store.updateEnlarger({ grade: 99, exposureTimeSec: -5, preFlash: 2 });
    store.updateTank({ tempC: 45, timeSec: 10 });
    store.setTestStrip(1);
    expect(useSessionStore.getState().enlarger.grade).toBe(5);
    expect(useSessionStore.getState().enlarger.exposureTimeSec).toBe(1);
    expect(useSessionStore.getState().enlarger.preFlash).toBe(0.15);
    expect(useSessionStore.getState().tank.tempC).toBe(26);
    expect(useSessionStore.getState().tank.timeSec).toBe(60);
    expect(useSessionStore.getState().testStripCount).toBe(0);

    store.setTestStrip(5, 3);
    expect(useSessionStore.getState().testStripCount).toBe(5);
    expect(useSessionStore.getState().testStripStepSec).toBe(3);

    store.updateSplitGrade({
      enabled: true,
      softGrade: -1,
      softTimeSec: 120,
      hardGrade: 9,
      hardTimeSec: -3,
    });
    const sg = useSessionStore.getState().enlarger.splitGrade;
    expect(sg?.enabled).toBe(true);
    expect(sg?.softGrade).toBe(0);
    expect(sg?.softTimeSec).toBe(60);
    expect(sg?.hardGrade).toBe(5);
    expect(sg?.hardTimeSec).toBe(0);

    const roundTripped = parsePrintLog(serializePrintLog(useSessionStore.getState().exportPrintLog()));
    expect(roundTripped.enlarger.splitGrade).toEqual(sg);
  });
});
