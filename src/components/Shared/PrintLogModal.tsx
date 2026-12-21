import React, { useMemo, useRef, useState } from 'react';
import { serializePrintLog, useSessionStore } from '../../state/sessionStore';

interface PrintLogModalProps {
  open: boolean;
  onClose: () => void;
}

export function PrintLogModal({ open, onClose }: PrintLogModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const exportPrintLog = useSessionStore((s) => s.exportPrintLog);
  const importPrintLog = useSessionStore((s) => s.importPrintLog);
  const filmId = useSessionStore((s) => s.filmId);
  const filter = useSessionStore((s) => s.filter);
  const cameraExposureEV = useSessionStore((s) => s.cameraExposureEV);
  const tank = useSessionStore((s) => s.tank);
  const enlarger = useSessionStore((s) => s.enlarger);
  const toning = useSessionStore((s) => s.toning);

  const jsonText = useMemo(
    () => serializePrintLog(exportPrintLog()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open, filmId, filter, cameraExposureEV, tank, enlarger, toning, exportPrintLog],
  );

  if (!open) return null;

  const handleDownload = () => {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'print_log.json';
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Download avviato: print_log.json');
    setError(null);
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
          <h2>Scheda di Stampa — print_log.json</h2>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Chiudi
          </button>
        </div>

        <pre className="log-preview">{jsonText}</pre>

        {feedback && <p className="inline-ok">{feedback}</p>}
        {error && <p className="inline-error">{error}</p>}

        <div className="btn-row">
          <button type="button" className="btn-primary" onClick={handleDownload}>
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
