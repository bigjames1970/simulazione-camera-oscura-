import React from 'react';
import { FILM_PROFILES } from './core/filmProfiles';
import { DEVELOPER_PROFILES } from './core/tankChemistry';

export function App() {
  return (
    <main style={{ maxWidth: 720, margin: '3rem auto', padding: '0 1.5rem' }}>
      <h1 style={{ marginBottom: '0.25rem' }}>Camera Oscura Digitale — Fase 0</h1>
      <p style={{ color: '#aaa', marginTop: 0 }}>
        Core sensitometrico inizializzato. L&apos;interfaccia 2.5D WebGL2 arriva nella Fase 1.
      </p>
      <section style={{ marginTop: '1.5rem', lineHeight: 1.7 }}>
        <div>
          <strong>Pellicole caricate:</strong>{' '}
          {Object.values(FILM_PROFILES)
            .map((f) => f.label)
            .join(', ')}
        </div>
        <div>
          <strong>Rivelatori caricati:</strong>{' '}
          {Object.values(DEVELOPER_PROFILES)
            .map((d) => d.label)
            .join(', ')}
        </div>
      </section>
    </main>
  );
}
