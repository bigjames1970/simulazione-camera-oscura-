import React, { useRef, useState } from 'react';
import type { SafelightMode } from '../../engine/webglPipeline';
import { ACCEPTED_IMAGE_INPUT, loadImageFile } from '../../input/fileLoader';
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const benchMode = useSessionStore((s) => s.benchMode);
  const setBenchMode = useSessionStore((s) => s.setBenchMode);
  const safelightMode = useSessionStore((s) => s.safelightMode);
  const setSafelightMode = useSessionStore((s) => s.setSafelightMode);
  const safelightIntensity = useSessionStore((s) => s.safelightIntensity);
  const setSafelightIntensity = useSessionStore((s) => s.setSafelightIntensity);
  const setSourceImage = useSessionStore((s) => s.setSourceImage);

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsLoadingFile(true);
    setLoadError(null);
    try {
      const image = await loadImageFile(file);
      setSourceImage(image);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore nel caricamento del file.';
      setLoadError(message);
    } finally {
      setIsLoadingFile(false);
    }
  };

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

        <input
          ref={fileInputRef}
          type="file"
          accept={ACCEPTED_IMAGE_INPUT}
          hidden
          onChange={handleFileChange}
        />
        <button
          type="button"
          className="btn-secondary"
          disabled={isLoadingFile}
          title={loadError ?? 'Carica un file DNG/RAW (LibRaw WASM) o PNG/JPEG'}
          onClick={() => fileInputRef.current?.click()}
        >
          {isLoadingFile ? 'Decodifica…' : 'Apri DNG'}
        </button>

        {loadError && (
          <span
            role="alert"
            title={loadError}
            style={{
              fontSize: '0.72rem',
              color: '#ff8a80',
              maxWidth: '180px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {loadError}
          </span>
        )}

        <button type="button" className="btn-secondary" onClick={onOpenPrintLog}>
          print_log.json
        </button>
      </div>
    </header>
  );
}
