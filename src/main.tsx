import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles/darkroom.css';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // Fallimento silenzioso se il browser o l'hosting blocca i service worker
    });
  });
}
