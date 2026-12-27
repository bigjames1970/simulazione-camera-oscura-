# Avvisi di Terze Parti (Third-Party Notices)

**Camera Oscura Digitale** utilizza i seguenti componenti open-source di runtime. Per la licenza del codice sorgente del repository, vedi [LICENSE](./LICENSE).

---

## Dipendenze Runtime

### 1. `@colorhythm/libraw-wasm` (`1.1.1`)
- **Repository:** https://github.com/colorhythm/libraw-wasm
- **Wrapper TypeScript / WebAssembly:** licenza **MIT** — Copyright (c) 2023 TOMIKAWA Sotaro; fork mantenuto da Colorhythm.
- **Libreria nativa inclusa — LibRaw:** https://github.com/LibRaw/LibRaw (sviluppata da LibRaw LLC e collaboratori).
  - Rilasciata in doppia licenza a scelta dell'utente: **LGPL 2.1** (`LibRaw/LICENSE.LGPL`) oppure **CDDL 1.0** (`LibRaw/LICENSE.CDDL`).
  - Vedere inoltre `LibRaw/COPYRIGHT` distribuito nel pacchetto npm `@colorhythm/libraw-wasm` per gli avvisi dei componenti interni di LibRaw.

### 2. `react` e `react-dom` (`18.3.1`)
- **Repository:** https://github.com/facebook/react
- **Licenza:** **MIT**

### 3. `zustand` (`5.1.0`)
- **Repository:** https://github.com/pmndrs/zustand
- **Licenza:** **MIT**

### 4. `three`
- **Repository:** https://github.com/mrdoob/three.js
- **Licenza:** **MIT**
- **Uso:** caricato dinamicamente (*lazy-load*) esclusivamente durante le transizioni 3D coreografate tra le fasi di stampa.

---

## Marchi e Riferimenti Storici

I nomi di pellicole, bagni di sviluppo, carte fotografiche e tecniche citati a scopo puramente descrittivo e didattico (es. *Kodak*, *Tri-X 400*, *D-76*, *HC-110*, *Ilford*, *HP5 Plus*, *Delta 100*, *ID-11*, *Rodinal*, *Multigrade*, *Ansel Adams* / *Sistema Zonale*) appartengono ai rispettivi titolari.

Questo progetto è indipendente e **non è affiliato, approvato né sponsorizzato** da alcuno dei rispettivi produttori o eredi.

---

## File di Test Inclusi nel Repository

Il file `PXL_20260717_121101364.RAW-02.ORIGINAL.dng` presente nella root è utilizzato esclusivamente come fixture per il test automatico di integrazione (`tests/input/realDng.test.ts`). Non viene caricato nell'interfaccia pubblica di default né inviato a servizi terzi.
