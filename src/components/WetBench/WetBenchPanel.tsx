import React from 'react';
import type { ToningId } from '../../types/pipeline';
import type { BathStage } from '../../engine/webglPipeline';
import { useSessionStore } from '../../state/sessionStore';

const BATH_STAGES: ReadonlyArray<{ id: BathStage; label: string; hint: string }> = [
  { id: 'developer', label: '1. Sviluppo', hint: 'Emersione progressiva' },
  { id: 'stop', label: '2. Arresto', hint: 'Blocca la reazione' },
  { id: 'fixer', label: '3. Fissaggio', hint: 'Rimuove velatura lattiginosa' },
  { id: 'washed', label: '4. Lavaggio', hint: 'Stampa definitiva' },
];

const TONING_OPTIONS: ReadonlyArray<{ id: ToningId; label: string }> = [
  { id: 'neutral', label: 'Neutro' },
  { id: 'selenium', label: 'Selenio' },
  { id: 'sepia', label: 'Seppia' },
];

export function WetBenchPanel() {
  const bathStage = useSessionStore((s) => s.bathStage);
  const devSeconds = useSessionStore((s) => s.devSeconds);
  const isTimerRunning = useSessionStore((s) => s.isTimerRunning);
  const fixerProgress = useSessionStore((s) => s.fixerProgress);
  const toning = useSessionStore((s) => s.toning);
  const toningStrength = useSessionStore((s) => s.toningStrength);
  const wetSheen = useSessionStore((s) => s.wetSheen);

  const setBathStage = useSessionStore((s) => s.setBathStage);
  const setDevSeconds = useSessionStore((s) => s.setDevSeconds);
  const setTimerRunning = useSessionStore((s) => s.setTimerRunning);
  const resetBath = useSessionStore((s) => s.resetBath);
  const setFixerProgress = useSessionStore((s) => s.setFixerProgress);
  const setToning = useSessionStore((s) => s.setToning);
  const setToningStrength = useSessionStore((s) => s.setToningStrength);
  const setWetSheen = useSessionStore((s) => s.setWetSheen);

  const progressPct = Math.min(100, (devSeconds / 90) * 100);
  const mins = Math.floor(devSeconds / 60);
  const secs = Math.floor(devSeconds % 60);
  const tenths = Math.floor((devSeconds % 1) * 10);

  return (
    <aside className="bench-panel" aria-label="Banco Umido">
      {/* Timer meccanico di sviluppo */}
      <section className="panel-card timer-card">
        <div className="panel-card-header">
          <h3>Timer Sviluppo</h3>
          <span className={`chip-status ${isTimerRunning ? 'running' : ''}`}>
            {isTimerRunning ? 'In corso' : bathStage === 'developer' ? 'Pausa' : 'Fermo'}
          </span>
        </div>

        <div className="timer-readout" aria-live="polite">
          {mins}:{secs.toString().padStart(2, '0')}
          <span className="timer-tenths">.{tenths}</span>
        </div>

        <div className="progress-track">
          <div className="progress-fill" style={{ width: `${progressPct}%` }} />
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => setTimerRunning(!isTimerRunning)}
          >
            {isTimerRunning ? 'Pausa' : 'Avvia'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setBathStage('stop')}
          >
            Arresto
          </button>
          <button type="button" className="btn-secondary" onClick={resetBath}>
            Ricomincia
          </button>
        </div>

        <label className="field" style={{ marginTop: '0.75rem' }}>
          <div className="field-row">
            <span>Scrub tempo in bacinella</span>
            <strong>{devSeconds.toFixed(0)} / 90 s</strong>
          </div>
          <input
            type="range"
            min={0}
            max={120}
            step={1}
            value={devSeconds}
            onChange={(e) => setDevSeconds(Number(e.target.value))}
          />
        </label>
      </section>

      {/* Sequenza bacinelle */}
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Bacinelle Chimiche</h3>
        </div>

        <div className="tray-steps">
          {BATH_STAGES.map((stage) => (
            <button
              key={stage.id}
              type="button"
              className={`tray-step ${bathStage === stage.id ? 'active' : ''}`}
              onClick={() => setBathStage(stage.id)}
            >
              <strong>{stage.label}</strong>
              <span>{stage.hint}</span>
            </button>
          ))}
        </div>

        <label className="field" style={{ marginTop: '0.75rem' }}>
          <div className="field-row">
            <span>Progresso fissaggio (chiarificazione)</span>
            <strong>{Math.round(fixerProgress * 100)}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={fixerProgress}
            onChange={(e) => setFixerProgress(Number(e.target.value))}
          />
        </label>

        <label className="field">
          <div className="field-row">
            <span>Riflesso liquido (Wet Sheen)</span>
            <strong>{Math.round(wetSheen * 100)}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={wetSheen}
            onChange={(e) => setWetSheen(Number(e.target.value))}
          />
        </label>
      </section>

      {/* Viraggio carta */}
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Viraggio Carta</h3>
        </div>

        <div className="segmented">
          {TONING_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={toning === opt.id ? 'active' : ''}
              onClick={() => setToning(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <label className="field" style={{ marginTop: '0.75rem' }}>
          <div className="field-row">
            <span>Intensità viraggio</span>
            <strong>{Math.round(toningStrength * 100)}%</strong>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            disabled={toning === 'neutral'}
            value={toningStrength}
            onChange={(e) => setToningStrength(Number(e.target.value))}
          />
        </label>
      </section>
    </aside>
  );
}
