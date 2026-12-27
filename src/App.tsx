import React, { useEffect, useState } from 'react';
import { useDarkroomAudio } from './audio/useDarkroomAudio';
import { createSampleLandscape } from './input/sampleScene';
import { useSessionStore } from './state/sessionStore';
import { DarkroomHeader } from './components/Shared/DarkroomHeader';
import { DarkroomCanvas } from './components/Shared/DarkroomCanvas';
import { PrintLogModal } from './components/Shared/PrintLogModal';
import {
  FlowFooterNav,
  FlowStepper,
  type FlowStepId,
} from './components/Shared/GuidedFlow';
import { DryBenchPanel } from './components/DryBench/DryBenchPanel';
import { WetBenchPanel } from './components/WetBench/WetBenchPanel';

export function App() {
  const [printLogOpen, setPrintLogOpen] = useState(false);
  const [activeStep, setActiveStep] = useState<FlowStepId>('source');
  useDarkroomAudio();

  const benchMode = useSessionStore((s) => s.benchMode);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const sourceImage = useSessionStore((s) => s.sourceImage);
  const setSourceImage = useSessionStore((s) => s.setSourceImage);

  // Sincronizza il passo attivo quando si passa al banco umido (es. transizione 3D)
  useEffect(() => {
    if (benchMode === 'wet' && activeStep !== 'wet') {
      setActiveStep('wet');
    } else if (benchMode === 'dry' && activeStep === 'wet') {
      setActiveStep('dodgeburn');
    }
  }, [benchMode, activeStep]);

  // Carica subito la scena alpina sintetica così il canvas WebGL2 è vivo al primo avvio
  useEffect(() => {
    if (!sourceImage) {
      setSourceImage(createSampleLandscape());
    }
  }, [sourceImage, setSourceImage]);

  return (
    <div className="darkroom-app" data-safelight={safelightMode}>
      <DarkroomHeader onOpenPrintLog={() => setPrintLogOpen(true)} />

      <main className="darkroom-workspace">
        <div className="stage-shell">
          <DarkroomCanvas />
        </div>

        <section className="flow-controls-shell" aria-label="Controlli guidati">
          <FlowStepper activeStep={activeStep} onSelectStep={setActiveStep} />

          <div className="flow-step-body">
            {activeStep !== 'wet' ? (
              <DryBenchPanel
                activeSection={activeStep}
                onExposeToWet={() => setActiveStep('wet')}
              />
            ) : (
              <WetBenchPanel />
            )}
          </div>

          <FlowFooterNav activeStep={activeStep} onSelectStep={setActiveStep} />
        </section>
      </main>

      <PrintLogModal open={printLogOpen} onClose={() => setPrintLogOpen(false)} />
    </div>
  );
}
