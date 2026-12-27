import React, { useRef, useState } from 'react';
import { getDarkroomAudioEngine } from '../../audio/darkroomAudio';
import type { SafelightMode } from '../../engine/webglPipeline';
import { ACCEPTED_IMAGE_INPUT, loadImageFile } from '../../input/fileLoader';
import { useSessionStore } from '../../state/sessionStore';

interface DarkroomHeaderProps {
  onOpenPrintLog: () => void;
}

const SAFELIGHT_OPTIONS: ReadonlyArray<{ id: SafelightMode; label: string }> = [
  { id: 'red', label: 'Rossa' },
  { id: 'amber', label: 'Ambra' },
  { id: 'white', label: 'Luce naturale' },
];

export function DarkroomHeader({ onOpenPrintLog }: DarkroomHeaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const safelightMode = useSessionStore((s) => s.safelightMode);
  const setSafelightMode = useSessionStore((s) => s.setSafelightMode);
  const safelightIntensity = useSessionStore((s) => s.safelightIntensity);
  const setSafelightIntensity = useSessionStore((s) => s.setSafelightIntensity);
  const audioEnabled = useSessionStore((s) => s.audioEnabled);
  const audioVolume = useSessionStore((s) => s.audioVolume);
  const toggleAudio = useSessionStore((s) => s.toggleAudio);
  const setAudioVolume = useSessionStore((s) => s.setAudioVolume);
  const setSourceImage = useSessionStore((s) => s.setSourceImage);

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    toggleAudio();
    if (next) {
      const engine = getDarkroomAudioEngine();
      engine.setVolume(audioVolume);
      engine.setEnabled(true);
      engine.playShutterClick();
    }
  };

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
      <div className="header-inner">
        <div className="brand">
          <span className={`safelight-bulb mode-${safelightMode}`} aria-hidden="true" />
          <div className="brand-text">
            <h1>Camera Oscura</h1>
            <span className="brand-sub">Laboratorio B/N · WebGL2</span>
          </div>
        </div>

        <div className="header-actions" role="toolbar" aria-label="Comandi globali">
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_IMAGE_INPUT}
            hidden
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="btn-secondary header-btn"
            disabled={isLoadingFile}
            title={loadError ?? 'Carica un file DNG/RAW (LibRaw WASM) o PNG/JPEG'}
            onClick={() => fileInputRef.current?.click()}
          >
            {isLoadingFile ? 'Decodifica…' : 'Apri'}
          </button>

          <button
            type="button"
            className={`btn-secondary header-btn audio-toggle ${audioEnabled ? 'active' : ''}`}
            aria-pressed={audioEnabled}
            title="Audio procedurale camera oscura (Web Audio API)"
            onClick={handleToggleAudio}
          >
            {audioEnabled ? 'Audio ON' : 'Audio OFF'}
          </button>

          <button
            type="button"
            className={`btn-secondary header-btn ${optionsOpen ? 'active' : ''}`}
            aria-expanded={optionsOpen}
            aria-controls="header-ambient-drawer"
            title="Impostazioni luce di sicurezza e volume audio"
            onClick={() => setOptionsOpen((v) => !v)}
          >
            Luce
          </button>

          <button
            type="button"
            className="btn-primary header-btn"
            title="Esporta PNG/TIFF full-res o gestisci la ricetta print_log.json"
            onClick={onOpenPrintLog}
          >
            Esporta
          </button>
        </div>
      </div>

      {loadError && (
        <div className="header-error-bar" role="alert">
          {loadError}
        </div>
      )}

      {optionsOpen && (
        <div id="header-ambient-drawer" className="header-ambient-drawer">
          <div className="ambient-group">
            <span className="ambient-label">Lampada di sicurezza</span>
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
          </div>

          <label className="ambient-slider">
            <span>Intensità luce</span>
            <input
              type="range"
              aria-label="Intensità safelight"
              min={0.3}
              max={1.4}
              step={0.05}
              value={safelightIntensity}
              onChange={(e) => setSafelightIntensity(Number(e.target.value))}
            />
          </label>

          <label className="ambient-slider">
            <span>Volume audio</span>
            <input
              type="range"
              aria-label="Volume audio"
              min={0}
              max={1}
              step={0.05}
              disabled={!audioEnabled}
              value={audioVolume}
              onChange={(e) => setAudioVolume(Number(e.target.value))}
            />
          </label>
        </div>
      )}
    </header>
  );
}
