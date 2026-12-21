# Documento di Architettura Tecnica — Camera Oscura Digitale

**Data:** 20 Dicembre 2026  
**Progetto Drive:** `CameraOscuraDigitale`  
**Obiettivo:** Simulare in modo credibile e appagante il processo fotografico analogico in bianco e nero — ispirato ai metodi di Ansel Adams (Sistema Zonale, stampa controllata, sviluppo ragionato) — partendo da un file DNG digitale fino all'emersione dell'immagine sulla carta fotografica nelle bacinelle chimiche.

---

## 1. Visione e Principi Architetturali

Il progetto nasce dall'idea di rallentare il flusso digitale recuperando la fisicità, il controllo e il rituale della camera oscura tradizionale. Partire da un **DNG** è ideale perché contiene dati sensore lineari, molto più vicini alla risposta fisica della luce su un'emulsione rispetto a un JPEG già elaborato.

### Principi guida
1. **Local-first / Client-side:** il DNG resta sul computer dell'utente; nessun server remoto richiesto per l'elaborazione pesante.
2. **Separazione netta tra Fisica e Scenografia:** il motore matematico/sensitometrico è completamente disaccoppiato dall'interfaccia grafica della camera oscura.
3. **Fisica percettivamente onesta:** invece di simulare la chimica a livello molecolare, si usano curve caratteristiche (H&D), modelli spettrali e shader GPU tarati sui *datasheet* classici (Kodak, Ilford).
4. **Modularità stretta (AI-friendly):** ogni modulo ha una sola responsabilità e sta preferibilmente sotto le `250–300` righe di codice. Questo rende il codice più manutenibile e abbatte drasticamente il consumo di token durante lo sviluppo assistito.

### Non-obiettivi della v1
- Niente stanza 3D completa (si parte da un **2.5D immersivo** con *safelight* dinamica).
- Niente backend cloud o account utente obbligatori.
- Niente simulazione di processi a colori (C-41 / RA-4) finché il bianco e nero non è maturo.

---

## 2. Architettura di Alto Livello

```mermaid
flowchart TD
    subgraph INPUT["1. Input Layer"]
        DNG["File DNG / TIFF / PNG lineare"]
        DEC["DNGDecoderAdapter (LibRaw WASM / Fallback 16-bit)"]
        DNG --> DEC
    end

    subgraph CORE["2. Core Sensitometrico (Funzioni Pure TS)"]
        SPEC["SpectralFilter (Giallo/Arancio/Rosso/Verde)"]
        ZONE["ZoneSystemAnalyzer (Zone 0 - X, Spot Meter)"]
        FILM["FilmProfiles (Tri-X 400, HP5+, Delta 100)"]
        TANK["TankChemistry (D-76, Rodinal, Temp, Tempo, Agitazione)"]
        PAPER["PaperProfiles (Gradi 00-5, Split-Grade, Viraggio)"]
    end

    subgraph GPU["3. Motore Rendering GPU (WebGL2 / GLSL)"]
        NEG["Pass 1: Negativo Virtuale (Curva H&D + Halation + Grana)"]
        ENL["Pass 2: Ingranditore (Crop, Esposizione, Test Strip, Dodge/Burn)"]
        BATH["Pass 3: Emersione Chimica (Induzione Sviluppo, Arresto, Fissaggio)"]
        SAFE["Pass 4: Illuminazione Camera Oscura (Safelight Rossa/Ambra)"]
        NEG --> ENL --> BATH --> SAFE
    end

    subgraph UI["4. Stato, Audio e UI 2.5D"]
        STORE["SessionStore (Zustand + print_log.json)"]
        AUDIO["AudioEngine (Timer, Click, Acqua)"]
        VIEW["Workbench UI (Banco Asciutto / Tank / Banco Umido)"]
    end

    DEC --> SPEC --> ZONE --> FILM --> TANK --> NEG
    PAPER --> ENL
    STORE <--> CORE
    STORE <--> GPU
    UI <--> STORE
```

### Strategia a doppia risoluzione (*Dual-Resolution Pipeline*)
- **Preview interattiva (`1600–2048 px` lato lungo):** caricata in texture WebGL2 a 60 fps per slider, esposimetro spot, *dodge & burn* gestuale e animazione dei bagni chimici.
- **Export finale (*full-res*):** rielaborazione non interattiva dell'intera matrice (eventualmente a *tile*) in PNG/TIFF 16-bit più esportazione della scheda tecnica `print_log.json`.

---

## 3. Modello Tecnico della Pipeline Fotografica

### 3.1 Ingresso DNG lineare
- Attraverso un'interfaccia unica (`ImageInputAdapter`), il motore riceve sempre una struttura normalizzata: `{ width, height, linearRGB: Float32Array, metadata }`.
- **Fase 0–1 (sviluppo rapido):** supporto immediato a PNG/TIFF lineari e immagini di test piccole.
- **Fase 1–2 (produzione):** innesto di **LibRaw compilato in WebAssembly (WASM)** per leggere direttamente i DNG reali nel browser.

### 3.2 Sistema Zonale e Filtri di ripresa
- Conversione da RGB lineare a luminanza pesata in base al filtro ottico scelto davanti all'obiettivo virtuale (nessuno, giallo, arancio, rosso, verde).
- Mappatura logaritmica in **Zone da `0` a `X`** ($\text{EV} = \log_2(L / L_{\text{mid}})$).
- **Esposimetro Spot virtuale:** cliccando o passando il cursore sull'anteprima, si legge la Zona esatta del punto e si suggerisce la variazione di sviluppo (`N-1`, `N`, `N+1`).

### 3.3 Pellicole virtuali e Tank di sviluppo
Ogni pellicola è definita da un oggetto JSON compatto:
- Parametri curva H&D: `baseFog`, `toeLength`, `gammaRef`, `shoulderRoll`, `dMax`.
- Profilo grana: `grainScale`, `grainStrength`, `densityBias` (la grana è più percepibile nei mezzitoni).
- Profilo alazione: `halationRadius`, `halationStrength`.

La **Tank di sviluppo** modula i parametri reali del negativo virtuale:
- **Chimica:** `D-76 / ID-11` (equilibrato), `Rodinal` (alta acutanza, grana più viva), `HC-110` (rapido, versatilità di contrasto).
- **Variabili:** temperatura (`18–24 °C`), tempo (secondi), diluizione, regime di agitazione.
- **Effetto matematico:** variazione controllata del *Contrast Index* ($\gamma_{\text{eff}}$), della densità delle ombre (velocità effettiva) e del micro-contrasto (acutanza).

### 3.4 Ingranditore e Carta fotografica
- **Controlli fisici:** altezza testa (fattore di ingrandimento/inquadratura), diaframma (`f/stop`), tempo di esposizione.
- **Test Strip (Provino scalare):** modalità a strisce che applica esposizioni cumulative (es. `4s / 8s / 12s / 16s / 20s`) su una singola schermata per trovare il tempo base prima della stampa vera.
- **Multigrade (00–5) e Split-Grade:** interpolazione tra curva della carta morbida (grado 00) e dura (grado 5). In modalità *Split-Grade*, il foglio accumula due esposizioni separate (luce morbida per le alte luci, luce dura per i neri profondi).
- **Dodge & Burn gestuale:** una texture di accumulo `Float32` registra il movimento del pennello/paletta virtuale durante il conto alla rovescia dell'esposizione, scalando localmente i fotoni ricevuti dalla carta.

### 3.5 Bacinelle chimiche (Emersione in tempo reale)
Uno shader GLSL dedicato simula il comportamento visivo dello sviluppo su carta:
1. **Periodo di induzione:** nei primi secondi la carta resta quasi bianca.
2. **Emersione progressiva:** per ogni pixel, la densità ottica cresce con una curva temporale non lineare in funzione dell'esposizione ricevuta e del tempo trascorso nella bacinella (le ombre dense affiorano per prime, poi i mezzitoni, infine le luci alte).
3. **Arresto (*Stop Bath*):** blocca istantaneamente il timer di reazione (`devProgress`).
4. **Fissaggio (*Fixer*):** rimuove progressivamente la componente lattiginosa (*milkiness*), portando il supporto alla trasparenza/brillantezza definitiva.
5. **Viraggio opzionale (Fase 2):** *split-toning* leggero verso selenio (freddo/violaceo nelle ombre) o seppia (caldo).

---

## 4. Stack Tecnologico Consigliato

| Livello | Tecnologia | Motivazione |
| :--- | :--- | :--- |
| **Framework UI** | React + TypeScript + Vite | Ecosistema maturo, build istantanea, ottimo supporto AI. |
| **Styling** | Tailwind CSS | Veloce per UI scura/rossa coerente con l'ambiente di camera oscura. |
| **Rendering GPU** | WebGL2 + shader GLSL | Prestazioni elevate (60 fps), compatibilità ampia su tutti i browser moderni. |
| **Stato applicativo** | Zustand | Leggerissimo, evita boilerplate eccessivo (risparmio token e complessità). |
| **Decoder DNG** | LibRaw (WASM) + Adapter | Elaborazione raw locale senza upload su server. |
| **Test** | Vitest | Test unitari rapidi e deterministici per curve H&D, Zone e chimica. |
| **Audio (opzionale)** | Web Audio API | Zero librerie pesanti per timer meccanico e feedback sonoro. |
| **Desktop (Fase 3)** | Tauri (Rust) | Packaging nativo opzionale riutilizzando l'intera web app. |

---

## 5. Struttura Cartelle Proposta

```text
camera-oscura-digitale/
├── docs/
│   └── architettura_camera_oscura_digitale.md
├── src/
│   ├── types/
│   │   └── pipeline.ts          # Contratti TypeScript condivisi (piccolo e stabile)
│   ├── core/                    # Logica pura (senza React né WebGL)
│   │   ├── zoneSystem.ts        # Calcolo EV, Zone 0-X, suggerimenti N-1/N/N+1
│   │   ├── filmProfiles.ts      # Tri-X, HP5+, Delta 100
│   │   ├── tankChemistry.ts     # D-76, Rodinal, HC-110
│   │   └── paperCurves.ts       # Gradi 00-5, Split-Grade, viraggi
│   ├── input/
│   │   ├── adapter.ts           # Interfaccia unica di caricamento immagine
│   │   ├── linearFallback.ts    # PNG/TIFF per dev veloce e test
│   │   └── librawWasm.ts        # Integrazione DNG reale
│   ├── shaders/                 # Shader GLSL piccoli e separati
│   │   ├── negative.frag
│   │   ├── enlarger.frag
│   │   ├── bath.frag
│   │   └── safelight.frag
│   ├── engine/
│   │   └── webglPipeline.ts     # Gestione texture, framebuffer e pass GPU
│   ├── state/
│   │   └── sessionStore.ts      # Zustand + salvataggio print_log.json
│   └── components/
│       ├── DryBench/            # Tank, Esposimetro Zonale, Ingranditore
│       ├── WetBench/            # Bacinelle Sviluppo/Arresto/Fissaggio
│       └── Shared/              # Timer, Safelight toggle, Print Log
├── tests/
│   └── core/                    # Test unitari Vitest (zero UI)
└── package.json
```

---

## 6. Gestione Rischi Tecnici

| Rischio | Impatto | Mitigazione |
| :--- | :--- | :--- |
| Compilazione/peso di LibRaw WASM | Medio-Alto | Disaccoppiare subito con `ImageInputAdapter` e sviluppare il cuore dell'app con immagini di test lineari leggere prima di integrare WASM. |
| Limiti di memoria/precisione WebGL2 | Medio | Pipeline *dual-resolution*; verificare `EXT_color_buffer_float` all'avvio con fallback controllato a 16-bit half-float. |
| Deriva visiva delle curve B/N | Basso-Medio | Fissare 2–3 immagini campione di riferimento (es. alto contrasto, ritratto morbido) per confronti coerenti durante lo sviluppo. |
| Scope creep (aggiungere troppe feature insieme) | Alto | Rispettare rigorosamente le fasi MVP → v1 → v2. |

---

## 7. Roadmap a Fasi e Stime Realistiche

| Fase | Scope | Ritmo hobbistico (6–10 h/sett) | Full-time | Criterio di completamento |
| :--- | :--- | :--- | :--- | :--- |
| **Fase 0 — Core Matematico** | Setup repo, `types/pipeline.ts`, curve H&D base, test Vitest, caricamento fallback lineare | 1–2 settimane | 3–5 giorni | Pipeline lineare → negativo → stampa verificata da test automatici. |
| **Fase 1 — MVP Camera Oscura** | Interfaccia 2.5D *safelight*, 3 pellicole, tank base, ingranditore (*test strip*, gradi 00–5), bacinella animata | 4–6 settimane | 2–3 settimane | Flusso completo funzionante dal caricamento alla stampa in bacinella. |
| **Fase 2 — Tecniche Ansel Adams** | Sistema Zonale interattivo (spot meter, N-1/N/N+1), *dodge & burn* gestuale, *split-grade*, grana/alazione, viraggio selenio/seppia, LibRaw WASM | 4–6 settimane | 2 settimane | Supporto DNG reale e controllo artistico completo della stampa. |
| **Fase 3 — Esperienza & Export** | Audio procedurale, `print_log.json` esportabile/importabile, export TIFF/PNG full-res, packaging opzionale Tauri | 4–8 settimane | 2–3 settimane | App rifinita, salvabile e utilizzabile con archivio ricette di stampa. |

---

## 8. Analisi del Consumo di Token e Ottimizzazione Quota Abbonamento

Sviluppare un progetto ricco come una camera oscura digitale con il supporto di un assistente AI può consumare rapidamente la quota settimanale/mensile **se si lavora con una sola chat lunghissima e prompt generici**. Al contrario, con disciplina architetturale è realistico **ridurre il consumo di quota del 60–75%** mantenendo alta la qualità del codice.

### 8.1 Dove si brucia davvero la quota
1. **Effetto valanga del contesto:** una conversazione che dura giorni o settimane ritrasmette cronologia e output precedenti ad ogni singolo turno. Un piccolo ritocco CSS in una chat da 80 turni costa molto di più dell'intero modulo originale.
2. **Rilettura ripetuta di file monolitici:** un file `App.tsx` da 1.500 righe costringe l'AI a leggerlo e modificarlo ripetutamente.
3. **File binari o log giganti:** allegare DNG grezzi, screenshot ad altissima risoluzione o stacktrace completi non filtrati spreca molti token visivi/testuali.
4. **Debug "alla cieca" via AI:** incollare più volte "non funziona ancora" senza test unitari locali o messaggi di errore isolati.
5. **Over-engineering in un solo prompt:** chiedere insieme WASM + WebGL2 + Sistema Zonale + grafica completa produce risposte enormi e piene di errori da correggere a cascata.

### 8.2 Stima relativa del consumo di quota per fase

| Fase | Intensità consumo token | Numero consigliato di chat separate | Strategia per il modello AI |
| :--- | :--- | :--- | :--- |
| **Fase 0 — Core & Tipi** | **Bassa** (~10–15% del budget progetto) | 1–2 chat mirate | Modello bilanciato/veloce per scaffolding e test; modello più capace solo per definire formule H&D e `types/pipeline.ts`. |
| **Fase 1 — MVP + Shader WebGL** | **Alta** (~40–45%) | 4–6 chat (1 per modulo: `negative.frag`, `enlarger.frag`, `bath.frag`, UI *safelight*, `Test Strip`) | Riservare il modello più capace per shader GLSL e architettura GPU; usare modello leggero per UI Tailwind, pulsanti, timer e refactoring meccanici. |
| **Fase 2 — Ansel Adams + WASM** | **Media-Alta** (~30–35%) | 3–5 chat (Zone System, Dodge/Burn, LibRaw WASM, Viraggi) | Modello più capace per debugging WASM/WebGL e matematica *split-grade*; testare i file DNG solo in locale. |
| **Fase 3 — Audio, Log, Rifinitura** | **Bassa-Media** (~10–15%) | 2–3 chat | Quasi interamente gestibile con modelli veloci/leggeri perché i contratti sono già stabili. |

### 8.3 Otto regole pratiche per ottimizzare la quota

1. **Una chat = una task atomica:** chiudi la chat appena un modulo funziona e fai `git commit`. Apri una nuova chat pulita per il modulo successivo, passando solo questo documento (o il percorso del singolo file interessato).
2. **Usa `types/pipeline.ts` come "mappa minima":** in ogni nuova chat basta far leggere il file dei tipi (`~80 righe`) e il file su cui lavorare (`~200 righe`), evitando scansioni dell'intero repository.
3. **Niente DNG reali dentro la chat:** per verificare bug visivi o matematici, usa uno script locale o un'immagine di test leggera (`512×512` o `1024×1024` JPEG/PNG compressa solo quando serve un controllo visivo).
4. **Test deterministici locali prima dell'AI:** lancia `npm test` (`Vitest`) e `npm run build` localmente. Se qualcosa si rompe, incolla **solo le ultime 15–20 righe dell'errore**.
5. **Piano breve prima del codice:** per task complessi chiedi *"Proponimi un piano in 5 punti senza scrivere codice"*; approvi in 10 secondi e poi fai eseguire solo i file necessari.
6. **Scegli il tier del modello in base al rischio:**
   - **Veloce/Leggero:** CSS, layout, testi UI, rename, JSON profili pellicola, commenti, test ripetitivi.
   - **Capace/Pro:** matematica sensitometrica, shader GLSL complessi, gestione memoria/framebuffer WebGL2, integrazione LibRaw WASM.
7. **Git come rete di sicurezza:** se una modifica AI prende una brutta piega, fai `git checkout` / `git restore` e riparti con un prompt più chiaro invece di spendere 5 turni a correggere un percorso sbagliato.
8. **Documentazione viva e compatta:** aggiorna un piccolo `CHANGELOG` / stato moduli in Drive o nel repo (`max 1 pagina`) così ogni sessione parte da zero contesto sprecato.

---

## 9. Riferimenti Open-Source e Riutilizzo

Una verifica su GitHub conferma che **non esiste ancora un progetto web/open-source completo** che unisca bianco e nero alla Ansel Adams, *safelight* interattiva, tank, ingranditore ed emersione progressiva in bacinella. Esistono però ottimi riferimenti tecnici da studiare (rispettando le relative licenze) per evitare di reinventare la ruota e risparmiare tempo e quota token nelle Fasi 0–2.

| Progetto GitHub | Ambito principale | Cosa riutilizzare / studiare | Limiti rispetto al nostro progetto |
| :--- | :--- | :--- | :--- |
| **[andreavolpato/spektrafilm](https://github.com/andreavolpato/spektrafilm)** *(ex `agx-emulsion`)* | Simulazione spettrale di pellicola e stampa (Python/numpy) | Struttura della pipeline *negativo → ingranditore → carta → scanner*, modellazione di *halation*, grana stocastica e *pre-flash* | Orientato al **colore** (manca un focus B/N e Sistema Zonale); non è una camera oscura interattiva nel browser. *(Licenze: verificare GPLv3 / CC BY-SA 4.0 per dati e profili.)* |
| **[JamesQiu2005/SpektraLab](https://github.com/JamesQiu2005/SpektraLab)** | Porting macOS (C++/Metal) di `spektrafilm` | Strategie di accelerazione GPU e UX desktop reattiva per il flusso RAW → stampa | Solo macOS, eredita il focus su pellicole colore di `spektrafilm`. |
| **[thetechgeekko/Spektrafilm-android](https://github.com/thetechgeekko/Spektrafilm-android)** | Pipeline RAW/DNG → stampa su Android | Flusso mobile e gestione export 16-bit *(GPLv3)* | Piattaforma Android, nessuna esperienza *safelight*/bacinella. |
| **[kskvarci/rapidraw-mono-film-sims](https://github.com/kskvarci/rapidraw-mono-film-sims)** | Emulsioni B/N e viraggi carta (RapidRAW) | Catalogazione di emulsioni monochrome classiche e 6 viraggi di carta da camera oscura | Preset/simulazioni statiche dentro un editor esterno. |
| **[TomPoczos/PoLUT](https://github.com/TomPoczos/PoLUT)** | LUT 3D basate su curve H&D (anche Tri-X) | Confronto tra approccio *Classic* (fedele alla curva H&D fisica) e *Modern* (correzioni percettive) per il B/N | Output statico `.cube` per darktable, privo di tank/ingranditore/bacinella interattivi. |
| **[falevian/Herramientas-Capture-One](https://github.com/falevian/Herramientas-Capture-One)** | Script Python/AppleScript per Capture One | Idee di UX per *zone map* (Sistema Zonale), *paper grades* e *darkroom test strip* | Dipendente da Capture One Pro. |
| **[thedevmark/film-lab](https://github.com/thedevmark/film-lab)** | Piccolo tool locale browser (Python + Flask + numpy) | Struttura leggera per pipeline locale con grana e *halation* su RAW/JPEG | Non modella tank, ingranditore né emersione chimica. |

### Linea guida su licenze e riutilizzo
- **Preferire l'ispirazione architetturale e matematica** (formule pubblicate, struttura dei profili JSON, idee UX) rispetto alla copia diretta di codice, così da mantenere il nostro repository pulito e libero da vincoli di licenza non voluti.
- **Se si decide di riusare codice o dati** da progetti `GPLv3` o `CC BY-SA 4.0` (es. profili `spektrafilm`), verificare e rispettare la compatibilità della licenza fin dal primo commit e attribuire sempre correttamente gli autori.
- **Impatto sul consumo token:** partire da questi riferimenti riduce lo sforzo esplorativo della Fase 0 e consente di chiedere direttamente implementazioni mirate nei moduli `core/` e `shaders/`.

---

## 10. Prossimi Passi Consigliati (Checklist Decisionale)

Prima di iniziare lo sviluppo della **Fase 0**, confermare:
- [ ] Conferma dell'approccio **2.5D WebGL2** (Browser-first, Tauri rinviato alla Fase 3).
- [ ] Scelta delle prime **3 pellicole** (consigliato: *Tri-X 400*, *Ilford HP5 Plus*, *Ilford Delta 100*).
- [ ] Scelta di **1–2 immagini di riferimento** (una scena ad alto contrasto tipo paesaggio per tarare il Sistema Zonale).
- [ ] Partenza con un **prototipo minimo interattivo** (emersione in bacinella + gradi 00–5) per validare subito la resa visiva prima di integrare LibRaw WASM.

