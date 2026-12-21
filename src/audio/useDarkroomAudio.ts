import { useEffect, useRef } from 'react';
import { useSessionStore } from '../state/sessionStore';
import { getDarkroomAudioEngine } from './darkroomAudio';

const TARGET_DEV_SECONDS = 90;

/**
 * Collega gli eventi dello store Zustand al motore audio procedurale.
 * Mantiene il silenzio finche l'utente non abilita l'audio dall'header.
 */
export function useDarkroomAudio(): void {
  const audioEnabled = useSessionStore((s) => s.audioEnabled);
  const audioVolume = useSessionStore((s) => s.audioVolume);
  const benchMode = useSessionStore((s) => s.benchMode);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const bathStage = useSessionStore((s) => s.bathStage);
  const devSeconds = useSessionStore((s) => s.devSeconds);
  const isTimerRunning = useSessionStore((s) => s.isTimerRunning);

  const prevWholeSecRef = useRef<number>(Math.floor(devSeconds));
  const bellPlayedRef = useRef<boolean>(devSeconds >= TARGET_DEV_SECONDS);
  const prevBathStageRef = useRef(bathStage);
  const prevBenchModeRef = useRef(benchMode);
  const prevSafelightRef = useRef(safelightMode);

  // Sincronizza volume, abilitazione e sottofondo d'ambiente
  useEffect(() => {
    const engine = getDarkroomAudioEngine();
    engine.setVolume(audioVolume);
    engine.setEnabled(audioEnabled);
    engine.setAmbientHum(audioEnabled);
  }, [audioEnabled, audioVolume]);

  // Tick meccanico del timer e campanello di fine sviluppo a 90 s
  useEffect(() => {
    const engine = getDarkroomAudioEngine();
    const wholeSec = Math.floor(devSeconds);

    if (devSeconds < TARGET_DEV_SECONDS) {
      bellPlayedRef.current = false;
    }

    if (audioEnabled && isTimerRunning && bathStage === 'developer') {
      if (wholeSec > prevWholeSecRef.current) {
        const accent = wholeSec % 10 === 0;
        engine.playTimerTick(accent);
      }
      if (!bellPlayedRef.current && devSeconds >= TARGET_DEV_SECONDS) {
        bellPlayedRef.current = true;
        engine.playTimerBell();
      }
    }

    prevWholeSecRef.current = wholeSec;
  }, [audioEnabled, bathStage, devSeconds, isTimerRunning]);

  // Suono di immersione quando la stampa cambia bacinella
  useEffect(() => {
    if (prevBathStageRef.current !== bathStage) {
      prevBathStageRef.current = bathStage;
      if (audioEnabled) {
        getDarkroomAudioEngine().playBathSplash(bathStage);
      }
    }
  }, [audioEnabled, bathStage]);

  // Scatto interruttore al cambio banco o safelight
  useEffect(() => {
    const changed =
      prevBenchModeRef.current !== benchMode || prevSafelightRef.current !== safelightMode;
    prevBenchModeRef.current = benchMode;
    prevSafelightRef.current = safelightMode;
    if (changed && audioEnabled) {
      getDarkroomAudioEngine().playShutterClick();
    }
  }, [audioEnabled, benchMode, safelightMode]);
}
