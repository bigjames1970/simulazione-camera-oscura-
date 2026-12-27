import React, { useRef, useState } from 'react';
import type {
  AgitationPattern,
  DeveloperId,
  FilmId,
  OpticalFilterId,
  ZoneDevelopment,
} from '../../types/pipeline';
import type { DodgeBurnTool } from '../../core/dodgeBurnMask';
import {
  DEFAULT_ENLARGER_CROP,
  MAX_ENLARGER_ZOOM,
  MIN_ENLARGER_ZOOM,
  computeCompensatedExposureSec,
  getMaxPanForZoom,
} from '../../core/enlargerGeometry';
import { FILM_PROFILES } from '../../core/filmProfiles';
import { DEVELOPER_PROFILES, computeTankResponse } from '../../core/tankChemistry';
import { ACCEPTED_IMAGE_INPUT, loadImageFile } from '../../input/fileLoader';
import { createZoneStepWedge } from '../../input/linearFallback';
import { createSampleLandscape } from '../../input/sampleScene';
import { useSessionStore } from '../../state/sessionStore';

const DODGE_BURN_TOOLS: ReadonlyArray<{ id: DodgeBurnTool; label: string }> = [
  { id: 'none', label: 'Off' },
  { id: 'dodge', label: 'Dodge −' },
  { id: 'burn', label: 'Burn +' },
  { id: 'erase', label: 'Gomma' },
];

const FILTER_OPTIONS: ReadonlyArray<{ id: OpticalFilterId; label: string }> = [
  { id: 'none', label: 'Nessuno' },
  { id: 'yellow', label: 'Giallo' },
  { id: 'orange', label: 'Arancio' },
  { id: 'red', label: 'Rosso' },
  { id: 'green', label: 'Verde' },
];

const ZONE_DEV_OPTIONS: readonly ZoneDevelopment[] = ['N-2', 'N-1', 'N', 'N+1', 'N+2'];
const AGITATION_OPTIONS: ReadonlyArray<{ id: AgitationPattern; label: string }> = [
  { id: 'gentle', label: 'Dolce' },
  { id: 'standard', label: 'Standard' },
  { id: 'vigorous', label: 'Energica' },
];
const ROMAN_ZONES = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export interface DryBenchPanelProps {
  activeSection?: 'source' | 'film' | 'tank' | 'enlarger' | 'dodgeburn';
  onExposeToWet?: () => void;
}

export function DryBenchPanel({ activeSection, onExposeToWet }: DryBenchPanelProps = {}) {
  const show = (section: NonNullable<DryBenchPanelProps['activeSection']>) =>
    !activeSection || activeSection === section;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isLoadingFile, setIsLoadingFile] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const filmId = useSessionStore((s) => s.filmId);
  const filter = useSessionStore((s) => s.filter);
  const cameraExposureEV = useSessionStore((s) => s.cameraExposureEV);
  const enableGrain = useSessionStore((s) => s.enableGrain);
  const enableHalation = useSessionStore((s) => s.enableHalation);
  const enableAcutance = useSessionStore((s) => s.enableAcutance);
  const tank = useSessionStore((s) => s.tank);
  const enlarger = useSessionStore((s) => s.enlarger);
  const testStripCount = useSessionStore((s) => s.testStripCount);
  const testStripStepSec = useSessionStore((s) => s.testStripStepSec);
  const dodgeBurnBrush = useSessionStore((s) => s.dodgeBurnBrush);
  const dodgeBurnStats = useSessionStore((s) => s.dodgeBurnStats);
  const zoneAnalysis = useSessionStore((s) => s.zoneAnalysis);

  const setSourceImage = useSessionStore((s) => s.setSourceImage);
  const setFilmId = useSessionStore((s) => s.setFilmId);
  const setFilter = useSessionStore((s) => s.setFilter);
  const setCameraExposureEV = useSessionStore((s) => s.setCameraExposureEV);
  const toggleEffect = useSessionStore((s) => s.toggleEffect);
  const updateTank = useSessionStore((s) => s.updateTank);
  const setDeveloperId = useSessionStore((s) => s.setDeveloperId);
  const updateEnlarger = useSessionStore((s) => s.updateEnlarger);
  const updateSplitGrade = useSessionStore((s) => s.updateSplitGrade);
  const updateEnlargerCrop = useSessionStore((s) => s.updateEnlargerCrop);
  const resetEnlargerCrop = useSessionStore((s) => s.resetEnlargerCrop);
  const setTestStrip = useSessionStore((s) => s.setTestStrip);
  const setDodgeBurnTool = useSessionStore((s) => s.setDodgeBurnTool);
  const updateDodgeBurnBrush = useSessionStore((s) => s.updateDodgeBurnBrush);
  const clearDodgeBurn = useSessionStore((s) => s.clearDodgeBurn);
  const resetBath = useSessionStore((s) => s.resetBath);
  const triggerTransition = useSessionStore((s) => s.triggerTransition);

  const tankResponse = computeTankResponse(FILM_PROFILES[filmId], tank);
  const crop = enlarger.crop ?? DEFAULT_ENLARGER_CROP;
  const maxPan = getMaxPanForZoom(crop.zoom);
  const compensatedSec = computeCompensatedExposureSec(enlarger.exposureTimeSec, crop.zoom);
  const maxBin = Math.max(0.01, ...(zoneAnalysis?.histogram ?? [0.01]));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsLoadingFile(true);
    try {
      setLoadError(null);
      const img = await loadImageFile(file);
      setSourceImage(img);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Errore caricamento immagine.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  return (
    <aside className="bench-panel" aria-label="Banco Asciutto">
      {/* Sorgente & Sistema Zonale */}
      {show('source') && (
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Sorgente &amp; Zone</h3>
          {zoneAnalysis && (
            <span className="chip-accent">
              DR {zoneAnalysis.dynamicRangeEV.toFixed(1)} EV · {zoneAnalysis.suggestedDevelopment}
            </span>
          )}
        </div>

        <div className="btn-row">
          <button
            type="button"
            className="btn-primary"
            disabled={isLoadingFile}
            onClick={() => fileInputRef.current?.click()}
          >
            {isLoadingFile ? 'Decodifica…' : 'Carica DNG/IMG'}
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSourceImage(createSampleLandscape())}
          >
            Paesaggio
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setSourceImage(createZoneStepWedge(128, 11))}
          >
            Scala 0–X
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_IMAGE_INPUT}
            hidden
            onChange={handleFileChange}
          />
        </div>
        {loadError && <p className="inline-error">{loadError}</p>}

        {zoneAnalysis && (
          <div className="zone-histogram" aria-label="Istogramma Sistema Zonale">
            {zoneAnalysis.histogram.map((value, idx) => (
              <div key={idx} className="zone-col" title={`Zona ${ROMAN_ZONES[idx]}: ${(value * 100).toFixed(1)}%`}>
                <div className="zone-bar-track">
                  <div
                    className={`zone-bar-fill ${idx === 5 ? 'is-mid' : ''}`}
                    style={{ height: `${Math.max(4, (value / maxBin) * 100)}%` }}
                  />
                </div>
                <span className="zone-bar-label">{ROMAN_ZONES[idx]}</span>
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Pellicola & Filtro Ottico */}
      {show('film') && (
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Pellicola &amp; Ripresa</h3>
          <span className="chip-muted">ISO {FILM_PROFILES[filmId].iso}</span>
        </div>

        <label className="field">
          <span>Emulsione</span>
          <select value={filmId} onChange={(e) => setFilmId(e.target.value as FilmId)}>
            {Object.values(FILM_PROFILES).map((film) => (
              <option key={film.id} value={film.id}>
                {film.label}
              </option>
            ))}
          </select>
        </label>

        <div className="field">
          <span>Filtro spettrale</span>
          <div className="segmented">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={filter === opt.id ? 'active' : ''}
                onClick={() => setFilter(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <label className="field">
          <div className="field-row">
            <span>Esposizione fotocamera</span>
            <strong>{cameraExposureEV >= 0 ? `+${cameraExposureEV.toFixed(1)}` : cameraExposureEV.toFixed(1)} EV</strong>
          </div>
          <input
            type="range"
            min={-3}
            max={3}
            step={0.1}
            value={cameraExposureEV}
            onChange={(e) => setCameraExposureEV(Number(e.target.value))}
          />
        </label>

        <div className="toggle-row">
          <button
            type="button"
            className={`toggle-chip ${enableGrain ? 'on' : ''}`}
            onClick={() => toggleEffect('enableGrain')}
          >
            Grana
          </button>
          <button
            type="button"
            className={`toggle-chip ${enableHalation ? 'on' : ''}`}
            onClick={() => toggleEffect('enableHalation')}
          >
            Alazione
          </button>
          <button
            type="button"
            className={`toggle-chip ${enableAcutance ? 'on' : ''}`}
            onClick={() => toggleEffect('enableAcutance')}
          >
            Acutanza
          </button>
        </div>
      </section>
      )}

      {/* Tank di sviluppo */}
      {show('tank') && (
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Tank di Sviluppo</h3>
          <span className="chip-muted">γ {tankResponse.effectiveGamma.toFixed(2)}</span>
        </div>

        <label className="field">
          <span>Rivelatore</span>
          <select
            value={tank.developerId}
            onChange={(e) => setDeveloperId(e.target.value as DeveloperId)}
          >
            {Object.values(DEVELOPER_PROFILES).map((dev) => (
              <option key={dev.id} value={dev.id}>
                {dev.label} ({dev.dilution})
              </option>
            ))}
          </select>
        </label>

        <div className="two-col">
          <label className="field">
            <div className="field-row">
              <span>Temp.</span>
              <strong>{tank.tempC.toFixed(1)} °C</strong>
            </div>
            <input
              type="range"
              min={18}
              max={24}
              step={0.5}
              value={tank.tempC}
              onChange={(e) => updateTank({ tempC: Number(e.target.value) })}
            />
          </label>

          <label className="field">
            <div className="field-row">
              <span>Tempo</span>
              <strong>{Math.round(tank.timeSec / 60)}m {(tank.timeSec % 60).toString().padStart(2, '0')}s</strong>
            </div>
            <input
              type="range"
              min={180}
              max={1200}
              step={15}
              value={tank.timeSec}
              onChange={(e) => updateTank({ timeSec: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="field">
          <span>Sviluppo zonale</span>
          <div className="segmented">
            {ZONE_DEV_OPTIONS.map((z) => (
              <button
                key={z}
                type="button"
                className={tank.zoneDevelopment === z ? 'active' : ''}
                onClick={() => updateTank({ zoneDevelopment: z })}
              >
                {z}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>Agitazione</span>
          <div className="segmented">
            {AGITATION_OPTIONS.map((a) => (
              <button
                key={a.id}
                type="button"
                className={tank.agitation === a.id ? 'active' : ''}
                onClick={() => updateTank({ agitation: a.id })}
              >
                {a.label}
              </button>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* Ingranditore & Carta Multigrade */}
      {show('enlarger') && (
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Ingranditore</h3>
          <span className="chip-muted">
            {enlarger.splitGrade?.enabled
              ? `Split ${enlarger.splitGrade.softGrade.toFixed(0)}/${enlarger.splitGrade.hardGrade.toFixed(0)}`
              : `Grado ${enlarger.grade.toFixed(1)}`}
          </span>
        </div>

        <div className="toggle-row">
          <button
            type="button"
            className={`toggle-chip ${enlarger.splitGrade?.enabled ? 'on' : ''}`}
            onClick={() => updateSplitGrade({ enabled: !enlarger.splitGrade?.enabled })}
          >
            Split-Grade (00 + 5)
          </button>
        </div>

        {enlarger.splitGrade?.enabled ? (
          <>
            <div className="two-col">
              <label className="field">
                <div className="field-row">
                  <span>Morbido (Gr. {enlarger.splitGrade.softGrade.toFixed(1)})</span>
                  <strong>{enlarger.splitGrade.softTimeSec.toFixed(1)} s</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={0.5}
                  value={enlarger.splitGrade.softTimeSec}
                  onChange={(e) => updateSplitGrade({ softTimeSec: Number(e.target.value) })}
                />
              </label>

              <label className="field">
                <div className="field-row">
                  <span>Duro (Gr. {enlarger.splitGrade.hardGrade.toFixed(1)})</span>
                  <strong>{enlarger.splitGrade.hardTimeSec.toFixed(1)} s</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={0.5}
                  value={enlarger.splitGrade.hardTimeSec}
                  onChange={(e) => updateSplitGrade({ hardTimeSec: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className="two-col">
              <label className="field">
                <div className="field-row">
                  <span>Grado morbido</span>
                  <strong>{enlarger.splitGrade.softGrade.toFixed(1)}</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={2.5}
                  step={0.5}
                  value={enlarger.splitGrade.softGrade}
                  onChange={(e) => updateSplitGrade({ softGrade: Number(e.target.value) })}
                />
              </label>

              <label className="field">
                <div className="field-row">
                  <span>Grado duro</span>
                  <strong>{enlarger.splitGrade.hardGrade.toFixed(1)}</strong>
                </div>
                <input
                  type="range"
                  min={2.5}
                  max={5}
                  step={0.5}
                  value={enlarger.splitGrade.hardGrade}
                  onChange={(e) => updateSplitGrade({ hardGrade: Number(e.target.value) })}
                />
              </label>
            </div>

            <label className="field">
              <div className="field-row">
                <span>Pre-flash</span>
                <strong>{(enlarger.preFlash ?? 0).toFixed(2)}</strong>
              </div>
              <input
                type="range"
                min={0}
                max={0.15}
                step={0.01}
                value={enlarger.preFlash ?? 0}
                onChange={(e) => updateEnlarger({ preFlash: Number(e.target.value) })}
              />
            </label>
          </>
        ) : (
          <>
            <label className="field">
              <div className="field-row">
                <span>Grado Multigrade (00–5)</span>
                <strong>{enlarger.grade.toFixed(1)}</strong>
              </div>
              <input
                type="range"
                min={0}
                max={5}
                step={0.5}
                value={enlarger.grade}
                onChange={(e) => updateEnlarger({ grade: Number(e.target.value) })}
              />
            </label>

            <div className="two-col">
              <label className="field">
                <div className="field-row">
                  <span>Esposizione</span>
                  <strong>{enlarger.exposureTimeSec.toFixed(1)} s</strong>
                </div>
                <input
                  type="range"
                  min={2}
                  max={40}
                  step={0.5}
                  value={enlarger.exposureTimeSec}
                  onChange={(e) => updateEnlarger({ exposureTimeSec: Number(e.target.value) })}
                />
              </label>

              <label className="field">
                <div className="field-row">
                  <span>Pre-flash</span>
                  <strong>{(enlarger.preFlash ?? 0).toFixed(2)}</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.15}
                  step={0.01}
                  value={enlarger.preFlash ?? 0}
                  onChange={(e) => updateEnlarger({ preFlash: Number(e.target.value) })}
                />
              </label>
            </div>
          </>
        )}

        <div className="field">
          <div className="field-row">
            <span>Provino scalare (Test Strip)</span>
            <strong>{testStripCount >= 2 ? `${testStripCount} strisce` : 'Off'}</strong>
          </div>
          <div className="segmented">
            {[0, 3, 5, 7].map((count) => (
              <button
                key={count}
                type="button"
                className={testStripCount === count ? 'active' : ''}
                onClick={() => setTestStrip(count, testStripStepSec)}
              >
                {count === 0 ? 'Off' : `${count}`}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="field-row">
            <span>Altezza testa (Zoom / Ritaglio)</span>
            <strong>{crop.zoom.toFixed(2)}×</strong>
          </div>
          <input
            type="range"
            min={MIN_ENLARGER_ZOOM}
            max={MAX_ENLARGER_ZOOM}
            step={0.05}
            value={crop.zoom}
            onChange={(e) => updateEnlargerCrop({ zoom: Number(e.target.value) })}
          />
        </div>

        {crop.zoom > 1.01 && (
          <>
            <div className="two-col">
              <label className="field">
                <div className="field-row">
                  <span>Pan X</span>
                  <strong>{crop.panX.toFixed(2)}</strong>
                </div>
                <input
                  type="range"
                  min={-maxPan}
                  max={maxPan}
                  step={0.01}
                  value={crop.panX}
                  onChange={(e) => updateEnlargerCrop({ panX: Number(e.target.value) })}
                />
              </label>

              <label className="field">
                <div className="field-row">
                  <span>Pan Y</span>
                  <strong>{crop.panY.toFixed(2)}</strong>
                </div>
                <input
                  type="range"
                  min={-maxPan}
                  max={maxPan}
                  step={0.01}
                  value={crop.panY}
                  onChange={(e) => updateEnlargerCrop({ panY: Number(e.target.value) })}
                />
              </label>
            </div>

            <div className="toggle-row">
              <button
                type="button"
                className={`toggle-chip ${crop.autoCompensateExposure ? 'on' : ''}`}
                onClick={() =>
                  updateEnlargerCrop({ autoCompensateExposure: !crop.autoCompensateExposure })
                }
                title={`Tempo equivalente (t·z²): ${compensatedSec.toFixed(1)} s`}
              >
                Comp. luce auto (eq. {compensatedSec.toFixed(1)} s)
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={resetEnlargerCrop}
              >
                Reset
              </button>
            </div>
          </>
        )}

        <button
          type="button"
          className="btn-expose"
          onClick={() => {
            triggerTransition('expose-to-bath');
            resetBath();
            onExposeToWet?.();
          }}
        >
          Esponi e immergi in bacinella →
        </button>
      </section>
      )}

      {/* Dodge & Burn gestuale */}
      {show('dodgeburn') && (
      <section className="panel-card">
        <div className="panel-card-header">
          <h3>Dodge &amp; Burn</h3>
          <span className="chip-muted">
            {dodgeBurnStats.hasEdits
              ? `${dodgeBurnStats.minEV.toFixed(1)} / +${dodgeBurnStats.maxEV.toFixed(1)} EV`
              : '0.0 EV'}
          </span>
        </div>

        <div className="field">
          <span>Strumento paletta</span>
          <div className="segmented">
            {DODGE_BURN_TOOLS.map((tool) => (
              <button
                key={tool.id}
                type="button"
                className={dodgeBurnBrush.tool === tool.id ? 'active' : ''}
                onClick={() => setDodgeBurnTool(tool.id)}
              >
                {tool.label}
              </button>
            ))}
          </div>
        </div>

        {dodgeBurnBrush.tool !== 'none' && (
          <>
            <div className="two-col">
              <label className="field">
                <div className="field-row">
                  <span>Raggio</span>
                  <strong>{Math.round(dodgeBurnBrush.radius * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.03}
                  max={0.4}
                  step={0.01}
                  value={dodgeBurnBrush.radius}
                  onChange={(e) => updateDodgeBurnBrush({ radius: Number(e.target.value) })}
                />
              </label>

              <label className="field">
                <div className="field-row">
                  <span>Intensità</span>
                  <strong>{Math.round(dodgeBurnBrush.strength * 100)}%</strong>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={dodgeBurnBrush.strength}
                  onChange={(e) => updateDodgeBurnBrush({ strength: Number(e.target.value) })}
                />
              </label>
            </div>

            <label className="field">
              <div className="field-row">
                <span>Durezza bordo</span>
                <strong>{Math.round(dodgeBurnBrush.hardness * 100)}%</strong>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={dodgeBurnBrush.hardness}
                onChange={(e) => updateDodgeBurnBrush({ hardness: Number(e.target.value) })}
              />
            </label>
          </>
        )}

        <div className="btn-row">
          <button
            type="button"
            className="btn-secondary"
            disabled={!dodgeBurnStats.hasEdits}
            onClick={clearDodgeBurn}
          >
            Azzera maschera
          </button>
        </div>

        <button
          type="button"
          className="btn-expose"
          onClick={() => {
            triggerTransition('expose-to-bath');
            resetBath();
            onExposeToWet?.();
          }}
        >
          Esponi e immergi in bacinella →
        </button>
      </section>
      )}
    </aside>
  );
}
