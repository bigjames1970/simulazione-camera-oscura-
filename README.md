# Camera Oscura Digitale

Simulazione **100% client-side** di una camera oscura analogica in bianco e nero ispirata ai metodi di Ansel Adams (Sistema Zonale, tank di sviluppo, ingranditore, stampa split-grade, *dodge & burn* gestuale ed emersione chimica nelle bacinelle).

**Demo live:** https://bigjames1970.github.io/simulazione-camera-oscura-/  
**Manuale d'uso:** [Leggi la guida completa per iniziare](./docs/manuale_utente.md)

Tutti i file restano sul dispositivo dell'utente: nessun server remoto, nessuna telemetria e nessun upload.

## Funzionalità principali

- **Ingresso DNG / RAW reale:** decodifica lineare locale tramite **LibRaw WASM** (`@colorhythm/libraw-wasm`), oltre a fallback `PNG`/`JPEG`/`WebP` e scena alpina demo integrata. Supporto DNG/RAW disponibile sia da **Apri DNG** nell'header sia da **Carica DNG/IMG** nel Banco Asciutto.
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

Il progetto usa `base: './'` in [vite.config.ts](./vite.config.ts), quindi lo stesso build `dist/` funziona sia su sottopercorsi (**GitHub Pages**) sia sulla root (**Cloudflare Pages**).

- **GitHub Pages (attivo):** ogni push su `main` pubblica automaticamente l'app tramite [.github/workflows/deploy-pages.yml](./.github/workflows/deploy-pages.yml) su `https://bigjames1970.github.io/simulazione-camera-oscura-/`.
- **Cloudflare Pages (alternativa):** collega il repository pubblico con build command `npm run build` e output directory `dist`. Il file [public/_headers](./public/_headers) imposta automaticamente gli header di cache per asset immutabili, `sw.js` e `manifest.webmanifest`.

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

## Privacy

Questa applicazione è interamente statica e locale:
- Le fotografie (`DNG`, `RAW`, `PNG`, `JPEG`, `WebP`) vengono elaborate nella memoria del browser e **non vengono mai inviate a server esterni**.
- Non sono presenti cookie di profilazione, analytics né tracciamenti di terze parti.
- L'export (`PNG`, `TIFF 16-bit`, `print_log.json`) avviene esclusivamente tramite download locale.

## Licenza e Note Legali

- **Codice sorgente:** distribuito sotto licenza **MIT** — vedi [LICENSE](./LICENSE).
- **Dipendenze di terze parti:** vedi [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) per l'elenco completo, inclusa la doppia licenza **LGPL 2.1 / CDDL 1.0** della libreria **LibRaw** contenuta in `@colorhythm/libraw-wasm`.
- **Marchi registrati:** i riferimenti a pellicole, chimici, carte e metodi fotografici storici (es. *Kodak Tri-X 400*, *D-76*, *HC-110*, *Ilford HP5 Plus*, *Delta 100*, *ID-11*, *Rodinal*, *Multigrade*, *Ansel Adams*) hanno puro scopo descrittivo e didattico; questo progetto non è affiliato né sponsorizzato dai rispettivi titolari.
- **Fixture di test:** il file `PXL_20260717_121101364.RAW-02.ORIGINAL.dng` nella root è incluso esclusivamente come campione di test per `tests/input/realDng.test.ts`.
- **Packaging desktop:** il packaging nativo opzionale con **Tauri (Rust)** rimane disponibile come estensione futura (consigliato via GitHub Actions per Windows, macOS e Linux).
