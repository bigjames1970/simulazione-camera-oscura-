import React, { useMemo, useRef, useState } from 'react';
import { exportPrintToBlob, type ExportColorSpace, type ExportFormat } from '../../export/printExporter';
import { serializePrintLog, useSessionStore } from '../../state/sessionStore';

interface PrintLogModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrintLogModal({ open, onClose }: PrintLogModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<ExportFormat | null>(null);
  const [tiffColorSpace, setTiffColorSpace] = useState<ExportColorSpace>('srgb');
  const [applyBath, setApplyBath] = useState<boolean>(true);

  const exportPrintLog = useSessionStore((s) => s.exportPrintLog);
  const importPrintLog = useSessionStore((s) => s.importPrintLog);
  const sourceImage = useSessionStore((s) => s.sourceImage);
  const filmId = useSessionStore((s) => s.filmId);
  const filter = useSessionStore((s) => s.filter);
  const cameraExposureEV = useSessionStore((s) => s.cameraExposureEV);
  const tank = useSessionStore((s) => s.tank);
  const enlarger = useSessionStore((s) => s.enlarger);
  const toning = useSessionStore((s) => s.toning);
  const toningStrength = useSessionStore((s) => s.toningStrength);
  const dodgeBurnMask = useSessionStore((s) => s.dodgeBurnMask);
  const dodgeBurnStats = useSessionStore((s) => s.dodgeBurnStats);
  const devSeconds = useSessionStore((s) => s.devSeconds);
  const fixerProgress = useSessionStore((s) => s.fixerProgress);
  const bathStage = useSessionStore((s) => s.bathStage);

  const jsonText = useMemo(
    () => serializePrintLog(exportPrintLog()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, filmId, filter, cameraExposureEV, tank, enlarger, toning, exportPrintLog],
  );

  if (!open) return null;

  const triggerDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownload = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    triggerDownload(blob, 'print_log.json');
    setFeedback('Download avviato: print_log.json');
    setError(null);
  };

  const handleExportImage = async (format: ExportFormat) => {
    if (!sourceImage) {
      setError('Nessuna immagine caricata da esportare.');
      return;
    }
    setIsExporting(format);
    setError(null);
    setFeedback(null);
    try {
      const { blob, filename, width, height } = await exportPrintToBlob(
        sourceImage,
        {
          filmId,
          filter,
          cameraExposureEV,
          tank,
          enlarger,
          toning,
          toningStrength,
          dodgeBurnMask,
          dodgeBurnHasEdits: dodgeBurnStats.hasEdits,
          applyBathEmergence: applyBath,
          devSeconds,
          fixerProgress: bathStage === 'washed' ? 1 : fixerProgress,
          colorSpace: tiffColorSpace,
        },
        format,
      );
      triggerDownload(blob, filename);
      setFeedback(`Esportato ${filename} (${width}×${height})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore durante export immagine.');
    } finally {
      setIsExporting(null);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setFeedback('Copiato negli appunti.');
      setError(null);
    } catch {
      setError('Impossibile accedere agli appunti in questo contesto.');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importPrintLog(text);
      setFeedback(`Ricetta importata da ${file.name}`);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore importazione print_log.json.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Scheda tecnica print_log.json">
      <div className="modal-card">
        <div className="modal-header">
          <h2>Scheda di Stampa &amp; Export</h2>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Chiudi
          </button>
        </div>

        <pre className="log-preview">{jsonText}</pre>

        {feedback && <p className="inline-ok">{feedback}</p>}
        {error && <p className="inline-error">{error}</p>}

        <div className="btn-row">
          <button
            type="button"
            className="btn-primary"
            disabled={!sourceImage || isExporting !== null}
            onClick={() => handleExportImage('png')}
          >
            {isExporting === 'png' ? 'Esportazione PNG…' : 'Esporta PNG full-res'}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!sourceImage || isExporting !== null}
            onClick={() => handleExportImage('tiff16')}
          >
            {isExporting === 'tiff16' ? 'Esportazione TIFF…' : 'Esporta TIFF 16-bit'}
          </button>
          <select
            aria-label="Spazio colore TIFF"
            value={tiffColorSpace}
            onChange={(e) => setTiffColorSpace(e.target.value as ExportColorSpace)}
            disabled={isExporting !== null}
          >
            <option value="srgb">TIFF: sRGB (γ 2.2)</option>
            <option value="linear">TIFF: Lineare</option>
          </select>
        </div>

        <div className="toggle-row">
          <button
            type="button"
            className={`toggle-chip ${applyBath ? 'on' : ''}`}
            onClick={() => setApplyBath((v) => !v)}
          >
            Includi sviluppo bacinella ({bathStage} · {devSeconds.toFixed(0)} s)
          </button>
        </div>

        <div className="btn-row">
          <button type="button" className="btn-secondary" onClick={handleDownload}>
            Esporta print_log.json
          </button>
          <button type="button" className="btn-secondary" onClick={handleCopy}>
            Copia JSON
          </button>
          <button type="button" className="btn-secondary" onClick={() => fileRef.current?.click()}>
            Importa JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={handleImportFile}
          />
        </div>
      </div>
    </div>
  );
}
