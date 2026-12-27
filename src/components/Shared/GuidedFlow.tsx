import React, { useEffect, useState } from 'react';
import { getMasterAdvice } from '../../core/darkroomMaster';
import { useSessionStore } from '../../state/sessionStore';

export type FlowStepId = 'source' | 'film' | 'tank' | 'enlarger' | 'dodgeburn' | 'wet';

export interface FlowStepDef {
  id: FlowStepId;
  number: number;
  shortLabel: string;
  title: string;
  bench: 'dry' | 'wet';
  description: string;
}

export const FLOW_STEPS: ReadonlyArray<FlowStepDef> = [
  {
    id: 'source',
    number: 1,
    shortLabel: 'Sorgente',
    title: 'Sorgente & Sistema Zonale',
    bench: 'dry',
    description:
      'Carica un file DNG/RAW o usa la scena di prova. L’istogramma mostra la distribuzione tonale nelle 11 zone di Ansel Adams (0 = nero puro, V = grigio medio, X = bianco puro) e suggerisce lo sviluppo ideale.',
  },
  {
    id: 'film',
    number: 2,
    shortLabel: 'Pellicola',
    title: 'Pellicola & Ripresa',
    bench: 'dry',
    description:
      'Scegli l’emulsione bianco e nero e l’eventuale filtro ottico (es. Giallo o Rosso per scurire il cielo). Regola l’esposizione in EV e attiva grana, alazione o acutanza.',
  },
  {
    id: 'tank',
    number: 3,
    shortLabel: 'Tank',
    title: 'Tank di Sviluppo',
    bench: 'dry',
    description:
      'Controlla il contrasto del negativo (γ) scegliendo il rivelatore, la temperatura, il tempo e l’agitazione. Lo sviluppo zonale (N−2 … N+2) comprime o espande la gamma dinamica.',
  },
  {
    id: 'enlarger',
    number: 4,
    shortLabel: 'Ingranditore',
    title: 'Ingranditore & Provino',
    bench: 'dry',
    description:
      'Imposta il grado di contrasto della carta Multigrade (00–5) o usa la stampa Split-Grade a doppia esposizione. Attiva il provino scalare per confrontare i tempi e regola zoom/ritaglio con compensazione automatica.',
  },
  {
    id: 'dodgeburn',
    number: 5,
    shortLabel: 'Dodge/Burn',
    title: 'Dodge & Burn gestuale',
    bench: 'dry',
    description:
      'Scegli Dodge (schiarisci), Burn (scurisci) o Gomma e dipingi direttamente sulla foto in alto con il dito o il mouse. Quando sei pronto, esponi e immergi la carta in bacinella.',
  },
  {
    id: 'wet',
    number: 6,
    shortLabel: 'Banco Umido',
    title: 'Sviluppo in Bacinella & Viraggio',
    bench: 'wet',
    description:
      'Avvia il timer per vedere l’immagine emergere nello sviluppo, poi passa ad Arresto, Fissaggio e Lavaggio. Infine sperimenta i viraggi chimici (Selenio o Seppia) e l’effetto bagnato.',
  },
];

interface FlowStepperProps {
  activeStep: FlowStepId;
  onSelectStep: (step: FlowStepId) => void;
}

export function FlowStepper({ activeStep, onSelectStep }: FlowStepperProps) {
  const [isSpeaking, setIsSpeaking] = useState(false);

  const setBenchMode = useSessionStore((s) => s.setBenchMode);
  const setViewPass = useSessionStore((s) => s.setViewPass);
  const resetBath = useSessionStore((s) => s.resetBath);
  const zoneAnalysis = useSessionStore((s) => s.zoneAnalysis);
  const filmId = useSessionStore((s) => s.filmId);
  const filter = useSessionStore((s) => s.filter);
  const cameraExposureEV = useSessionStore((s) => s.cameraExposureEV);
  const tank = useSessionStore((s) => s.tank);
  const enlarger = useSessionStore((s) => s.enlarger);
  const testStripCount = useSessionStore((s) => s.testStripCount);
  const dodgeBurnHasEdits = useSessionStore((s) => s.dodgeBurnStats.hasEdits);
  const bathStage = useSessionStore((s) => s.bathStage);
  const devSeconds = useSessionStore((s) => s.devSeconds);
  const fixerProgress = useSessionStore((s) => s.fixerProgress);
  const toning = useSessionStore((s) => s.toning);

  const currentIndex = FLOW_STEPS.findIndex((s) => s.id === activeStep);
  const current = FLOW_STEPS[currentIndex] ?? FLOW_STEPS[0];

  const advice = getMasterAdvice({
    step: activeStep,
    zoneAnalysis,
    filmId,
    filter,
    cameraExposureEV,
    tank,
    enlarger,
    testStripCount,
    dodgeBurnHasEdits,
    bathStage,
    devSeconds,
    fixerProgress,
    toning,
  });

  const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [activeStep]);

  const handleToggleSpeak = () => {
    if (!canSpeak) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const text = [advice.headline, advice.tip, advice.actionHint].filter(Boolean).join('. ');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'it-IT';
    utterance.rate = 0.98;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const goTo = (step: FlowStepDef) => {
    if (canSpeak) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
    }
    onSelectStep(step.id);
    setBenchMode(step.bench);
    if (step.id === 'source' || step.id === 'film' || step.id === 'tank') {
      setViewPass('negative');
    } else if (step.id === 'enlarger' || step.id === 'dodgeburn') {
      setViewPass('enlarger');
    } else if (step.id === 'wet') {
      setViewPass('bath');
    }
  };

  return (
    <div className="flow-stepper-wrap">
      <nav className="flow-stepper" aria-label="Fasi del flusso di sviluppo">
        {FLOW_STEPS.map((step, idx) => {
          const isActive = step.id === activeStep;
          const isDone = idx < currentIndex;
          return (
            <button
              key={step.id}
              type="button"
              className={`flow-step-pill ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
              aria-current={isActive ? 'step' : undefined}
              onClick={() => goTo(step)}
            >
              <span className="flow-step-num">{step.number}</span>
              <span className="flow-step-label">{step.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <div className="master-advisor-card" role="region" aria-label="Maestro della camera oscura">
        <div className="master-advisor-top">
          <div className="master-advisor-id">
            <span className="master-advisor-dot" aria-hidden="true" />
            <span className="master-advisor-label">Maestro · {advice.headline}</span>
          </div>
          {canSpeak && (
            <button
              type="button"
              className={`btn-secondary master-voice-btn ${isSpeaking ? 'active' : ''}`}
              aria-pressed={isSpeaking}
              onClick={handleToggleSpeak}
            >
              {isSpeaking ? 'Ferma voce' : 'Ascolta'}
            </button>
          )}
        </div>
        <p className="master-advisor-tip">{advice.tip}</p>
        {advice.actionHint && <p className="master-advisor-hint">{advice.actionHint}</p>}
      </div>

      <div className="flow-guide-banner" role="region" aria-label="Guida al passo corrente">
        <div className="flow-guide-header">
          <span className="flow-guide-badge">
            Passo {current.number} di {FLOW_STEPS.length}
          </span>
          <h2 className="flow-guide-title">{current.title}</h2>
        </div>
        <p className="flow-guide-desc">{current.description}</p>
      </div>
    </div>
  );
}

interface FlowFooterNavProps {
  activeStep: FlowStepId;
  onSelectStep: (step: FlowStepId) => void;
}

export function FlowFooterNav({ activeStep, onSelectStep }: FlowFooterNavProps) {
  const setBenchMode = useSessionStore((s) => s.setBenchMode);
  const setViewPass = useSessionStore((s) => s.setViewPass);
  const resetBath = useSessionStore((s) => s.resetBath);
  const idx = FLOW_STEPS.findIndex((s) => s.id === activeStep);
  const prev = idx > 0 ? FLOW_STEPS[idx - 1] : null;
  const next = idx < FLOW_STEPS.length - 1 ? FLOW_STEPS[idx + 1] : null;

  const goTo = (step: FlowStepDef) => {
    onSelectStep(step.id);
    if (step.id === 'wet' && activeStep !== 'wet') {
      resetBath();
      setViewPass('bath');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBenchMode(step.bench);
    if (step.id === 'source' || step.id === 'film' || step.id === 'tank') {
      setViewPass('negative');
    } else if (step.id === 'enlarger' || step.id === 'dodgeburn') {
      setViewPass('enlarger');
    } else if (step.id === 'wet') {
      setViewPass('bath');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="flow-footer-nav">
      {prev ? (
        <button type="button" className="btn-secondary flow-nav-btn" onClick={() => goTo(prev)}>
          ← {prev.number}. {prev.shortLabel}
        </button>
      ) : (
        <span />
      )}
      {next && (
        <button type="button" className="btn-primary flow-nav-btn" onClick={() => goTo(next)}>
          {next.number}. {next.shortLabel} →
        </button>
      )}
    </div>
  );
}
