# Camera Oscura Digitale

Simulazione **100% client-side** di una camera oscura analogica in bianco e nero ispirata ai metodi di Ansel Adams (Sistema Zonale, tank di sviluppo, ingranditore, stampa split-grade, *dodge & burn* gestuale ed emersione chimica nelle bacinelle).

Tutti i file restano sul dispositivo dell'utente: nessun server remoto e nessun upload.

## Funzionalità principali

- **Ingresso DNG / RAW reale:** decodifica lineare locale tramite **LibRaw WASM** (`@colorhythm/libraw-wasm`), oltre a fallback `PNG`/`JPEG` e scena alpina demo integrata.
- **Motore WebGL2 a 4 pass:**
  1. Negativo virtuale (curve H&D, pellicole *Tri-X 400*, *HP5+*, *Delta 100*, grana, *halation*, acutanza, tank *D-76* / *Rodinal* / *HC-110*).
  2. Ingranditore (gradi *Multigrade* 00–5, **Split-Grade**, *Test Strip*, *pre-flash*, **Dodge & Burn** gestuale).
  3. Emersione chimica in tempo reale (Sviluppo → Arresto → Fissaggio → Lavaggio, viraggi *Selenio* e *Seppia*).
  4. Illuminazione *safelight* 2.5D (Rossa / Ambra / Luce) e riflesso liquido.
- **Sistema Zonale interattivo:** esposimetro spot, istogramma Zone `0–X` e suggerimento sviluppo (`N-2` … `N+2`).
- **Audio procedurale (Web Audio API):** tick meccanico del timer, campanello a 90 s, splash bacinelle, scatto interruttori e lieve sottofondo (disattivato di default, attivabile dall'header).
- **Archivio ed export:** `print_log.json` esportabile/importabile ed export full-res **PNG / TIFF 16-bit**.
- **PWA offline:** installabile come applicazione standalone dal browser e utilizzabile anche offline dopo il primo caricamento.

## Requisiti browser

- Browser moderno con supporto **WebGL2** e **WebAssembly** (Chrome, Edge, Firefox, Safari).
- Per l'audio procedurale: attivare il pulsante **Audio OFF/ON** nella barra superiore.

## Sviluppo locale

```bash
npm ci
npm run dev      # server di sviluppo Vite
npm test         # suite di test Vitest
npm run build    # controllo TypeScript + build statico in dist/
```

## Deploy statico

Il progetto usa `base: './'` in `vite.config.ts`, quindi lo stesso build `dist/` funziona sia su sottopercorsi (GitHub Pages) sia sulla root (Cloudflare Pages).

### GitHub Pages (automatico)

1. Nel repository GitHub apri **Settings → Pages**.
2. Alla voce **Build and deployment → Source** seleziona **GitHub Actions**.
3. Ad ogni push su `main`, il workflow `.github/workflows/deploy-pages.yml` compila e pubblica l'app automaticamente.

### Cloudflare Pages

1. Connetti il repository `bigjames1970/simulazione-camera-oscura-` in **Cloudflare Dashboard → Workers & Pages**.
2. Imposta:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Il file `public/_headers` applica automaticamente le intestazioni di cache ottimali per asset immutabili, `sw.js` e `manifest.webmanifest`.

## Struttura del repository

```text
src/
  audio/        # Motore audio procedurale Web Audio API e hook store
  components/   # UI 2.5D (Banco Asciutto, Banco Umido, Header, Canvas, Print Log)
  core/         # Logica sensitometrica pura (Zone, pellicole, tank, carte, Dodge & Burn)
  engine/       # Pipeline WebGL2 multi-pass e helper uniform
  export/       # Export full-res PNG e TIFF 16-bit
  input/        # Adapter LibRaw WASM, fallback lineare e scena demo
  shaders/      # Shader GLSL (negative, enlarger, bath, safelight)
  state/        # Store Zustand e serializzazione print_log.json
public/         # Asset PWA (manifest.webmanifest, sw.js, icone, _headers)
tests/          # Test unitari e integrazione Vitest
docs/           # Documento di architettura tecnica
```

## Note per la condivisione

- Verifica se desideri mantenere pubblico il file di test `PXL_20260717_121101364.RAW-02.ORIGINAL.dng` presente nella root del repository (usato dal test `tests/input/realDng.test.ts`).
- Il packaging desktop nativo opzionale con **Tauri (Rust)** rimane disponibile come estensione futura (consigliato via GitHub Actions per compilare su Windows, macOS e Linux senza installare le librerie GTK/WebKit in locale).
