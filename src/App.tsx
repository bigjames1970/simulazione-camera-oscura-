import React, { useEffect, useState } from 'react';
import { useDarkroomAudio } from './audio/useDarkroomAudio';
import { createSampleLandscape } from './input/sampleScene';
import { useSessionStore } from './state/sessionStore';
import { DarkroomHeader } from './components/Shared/DarkroomHeader';
import { DarkroomCanvas } from './components/Shared/DarkroomCanvas';
import { PrintLogModal } from './components/Shared/PrintLogModal';
import { DryBenchPanel } from './components/DryBench/DryBenchPanel';
import { WetBenchPanel } from './components/WetBench/WetBenchPanel';

export function App() {
  const [printLogOpen, setPrintLogOpen] = useState(false);
  useDarkroomAudio();

  const benchMode = useSessionStore((s) => s.benchMode);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const sourceImage = useSessionStore((s) => s.sourceImage);
  const setSourceImage = useSessionStore((s) => s.setSourceImage);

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
        <DarkroomCanvas />
        {benchMode === 'dry' ? <DryBenchPanel /> : <WetBenchPanel />}
      </main>

      <PrintLogModal open={printLogOpen} onClose={() => setPrintLogOpen(false)} />
    </div>
  );
}
