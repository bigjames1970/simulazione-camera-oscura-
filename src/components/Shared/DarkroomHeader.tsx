import React from 'react';
import type { SafelightMode } from '../../engine/webglPipeline';
import { useSessionStore } from '../../state/sessionStore';

interface DarkroomHeaderProps {
  onOpenPrintLog: () => void;
}

const SAFELIGHT_OPTIONS: ReadonlyArray<{ id: SafelightMode; label: string }> = [
  { id: 'red', label: 'Rossa' },
  { id: 'amber', label: 'Ambra' },
  { id: 'white', label: 'Luce' },
];

export function DarkroomHeader({ onOpenPrintLog }: DarkroomHeaderProps) {
  const benchMode = useSessionStore((s) => s.benchMode);
  const setBenchMode = useSessionStore((s) => s.setBenchMode);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const setSafelightMode = useSessionStore((s) => s.setSafelightMode);
  const safelightIntensity = useSessionStore((s) => s.safelightIntensity);
  const setSafelightIntensity = useSessionStore((s) => s.setSafelightIntensity);

  return (
    <header className="darkroom-header">
      <div className="brand">
        <span className={`safelight-bulb mode-${safelightMode}`} aria-hidden="true" />
        <div>
          <h1>Camera Oscura Digitale</h1>
          <span className="brand-sub">Laboratorio 2.5D · WebGL2</span>
        </div>
      </div>

      <nav className="bench-switcher" aria-label="Cambia banco di lavoro">
        <button
          type="button"
          className={benchMode === 'dry' ? 'active' : ''}
          onClick={() => setBenchMode('dry')}
        >
          Banco Asciutto
        </button>
        <button
          type="button"
          className={benchMode === 'wet' ? 'active' : ''}
          onClick={() => setBenchMode('wet')}
        >
          Banco Umido
        </button>
      </nav>

      <div className="header-actions">
        <div className="safelight-control" title="Illuminazione camera oscura">
          <div className="segmented compact">
            {SAFELIGHT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`${safelightMode === opt.id ? 'active' : ''} lamp-${opt.id}`}
                onClick={() => setSafelightMode(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            aria-label="Intensità safelight"
            min={0.3}
            max={1.4}
            step={0.05}
            value={safelightIntensity}
            onChange={(e) => setSafelightIntensity(Number(e.target.value))}
          />
        </div>

        <button type="button" className="btn-secondary" onClick={onOpenPrintLog}>
          print_log.json
        </button>
      </div>
    </header>
  );
}
