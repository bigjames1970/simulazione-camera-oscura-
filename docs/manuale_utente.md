# Manuale d'Uso — Camera Oscura Digitale

Benvenuto! Questo manuale ti guida passo dopo passo nell'uso di **Camera Oscura Digitale**, **senza dare per scontato che tu conosca la fotografia analogica**. Ogni termine e ogni strumento è spiegato in parole semplici, così puoi iniziare a stampare in bianco e nero fin da subito.

**App online:** https://bigjames1970.github.io/simulazione-camera-oscura-/

---

## 1. Come funziona una camera oscura (in 30 secondi)

Prima dei computer, per ottenere una foto stampata in bianco e nero si seguivano quattro passaggi:

1. **Pellicola (lo scatto):** la luce entra nella fotocamera e impressiona una pellicola sensibile.
2. **Tank di sviluppo (il negativo):** si lava la pellicola in un liquido chimico (*rivelatore*). Il risultato è un **negativo**, dove i chiari e gli scuri sono invertiti.
3. **Ingranditore (la stampa):** si proietta luce attraverso il negativo su un foglio di carta fotografica. Qui si decide quanto sarà scura e quanto contrastata la foto, e si può perfino schiarire o scurire singole zone con le mani (*Dodge & Burn*).
4. **Bacinelle chimiche (l'emersione):** si immerge la carta in quattro bagni liquidi finché l'immagine appare magicamente, si blocca, diventa trasparente/definitiva e si lava.

La app simula esattamente questo viaggio — ma senza chimici, senza stanza buia e con la possibilità di sperimentare all'infinito sui tuoi file digitali (`DNG`, `RAW`, `PNG`, `JPEG`, `WebP`).

---

## 2. La tua prima stampa in 5 minuti

1. **Apri l'app:** all'avvio trovi già caricata una foto dimostrativa (`paesaggio-alpino-demo.linear`). Per usare una tua foto clicca **Apri DNG** (in alto) oppure **Carica DNG/IMG** (nel pannello a destra).
2. **Scegli l'atmosfera:** in alto lascia **Rossa** per l'effetto camera oscura classica, oppure passa a **Luce** se vuoi valutare la foto con luce bianca neutra. Se ti piace il suono del timer e dei liquidi, clicca **Audio OFF** per attivarlo (**Audio ON**).
3. **Dai carattere alla pellicola:** nel pannello **Pellicola & Ripresa**, prova a cambiare **Filtro spettrale** (ad esempio da *Nessuno* a *Arancio* o *Rosso*) e guarda come il cielo diventa più drammatico.
4. **Trova il contrasto:** in **Ingranditore**, regola **Grado Multigrade (00–5)** (più alto = più contrasto) e **Esposizione** (più secondi = foto più scura).
5. **Sviluppa la carta:** clicca il pulsante rosso **Esponi e immergi in bacinella →**. Si aprirà automaticamente il **Banco Umido**, partirà il timer e vedrai la foto emergere lentamente nel liquido di sviluppo!
6. **Salva il risultato:** clicca **print_log.json** in alto a destra per esportare la foto in alta risoluzione (**PNG** o **TIFF 16-bit**) oppure salvare la tua "ricetta".

---

## 3. Orientarsi nella schermata

### Barra superiore (Header)

| Controllo | A cosa serve |
| :--- | :--- |
| **Banco Asciutto / Banco Umido** | Passa tra l'area di preparazione (**Banco Asciutto**: pellicola, tank, ingranditore, pennelli) e l'area con i liquidi (**Banco Umido**: timer, bacinelle, viraggio). |
| **Rossa / Ambra / Luce** + slider | Cambia la luce (*safelight*) della camera oscura. *Rossa* e *Ambra* simulano le luci di sicurezza storiche; *Luce* è la luce bianca neutra ideale per valutare bene bianchi, neri e viraggi finali. Lo slider accanto regola la luminosità. |
| **Audio OFF / ON** + slider | Attiva o disattiva gli effetti sonori procedurali (ticchettio del timer, campanello di fine sviluppo, scatto dei pulsanti, suono dell'acqua e lieve sottofondo). Parte sempre spento finché non lo attivi tu. |
| **Apri DNG** | Carica una fotografia dal tuo computer o telefono (`DNG`, altri formati `RAW`, `PNG`, `JPEG`, `WebP`). |
| **print_log.json** | Apre la finestra **Scheda di Stampa & Export** per salvare l'immagine finale o esportare/importare i parametri usati. |

### Area centrale (Piano di stampa)

È il tavolo davanti a te: nel Banco Asciutto funziona come piano dell'ingranditore (*cornice*), nel Banco Umido diventa una bacinella con un leggero riflesso liquido.

- **Spostare la luce:** quando non stai usando un pennello di *Dodge & Burn*, muovendo il puntatore sull'immagine nella vista **4. Safelight** sposti virtualmente la lampada sopra il foglio, creando ombre e riflessi realistici.
- **Esposimetro spot (riquadro flottante):** passando il cursore sopra un punto della foto compare un piccolo indicatore con:
  - **Zona (0–X):** quanto è chiaro o scuro quel punto sulla scala tonale (0 = nero assoluto, V = grigio medio, X = bianco puro).
  - **L:** il valore numerico di luminosità lineare del punto.
- **Barra degli stadi (in basso sotto la foto):** ti permette di sbirciare la stessa foto in momenti diversi del processo:
  - **1. Negativo:** come appare la pellicola sviluppata (toni invertiti, come una striscia di negativo controluce).
  - **2. Ingranditore:** il risultato proiettato sulla carta fotografica in bianco e nero puro, prima dei bagni e della luce rossa.
  - **3. Bacinella:** la foto mentre emerge nei liquidi chimici (incluso l'eventuale viraggio *Selenio* o *Seppia*).
  - **4. Safelight:** la vista immersiva finale illuminata dalla lampada della camera oscura.
- **Informazioni tecniche:** in basso a destra trovi il nome del file, le dimensioni di anteprima e il badge `GPU float32` (o simile), che conferma l'accelerazione hardware attiva.

---

## 4. Banco Asciutto (tutti gli strumenti)

Nel Banco Asciutto prepari tutto ciò che avviene **prima** di bagnare la carta.

### Sorgente & Zone

Questa scheda gestisce la foto di partenza e misura la gamma di luci e ombre.

- **Carica DNG/IMG:** carica un file dal tuo dispositivo (supporta `DNG`, `CR2`, `CR3`, `NEF`, `ARW`, `RAF`, `ORF`, `RW2`, `PEF`, `SRW`, `IIQ`, `PNG`, `JPEG`, `WebP`). Durante la decodifica di un file RAW compare brevemente la scritta `Decodifica…`.
- **Paesaggio:** ricarica la scena alpina dimostrativa.
- **Scala 0–X:** carica una striscia di 11 rettangoli dal nero al bianco puro. È utilissima per vedere con i tuoi occhi come reagiscono contrasto, carta e sviluppo.
- **Istogramma Sistema Zonale (`0 … X`):** mostra dove si trovano i toni della tua foto.
  - Le colonne a sinistra (**0–III**) sono le ombre.
  - La colonna rossa centrale (**V**) è il grigio medio.
  - Le colonne a destra (**VII–X**) sono le luci alte.
- **Badge in alto a destra (es. `DR 4.6 EV · N+1`):**
  - **DR (Dynamic Range):** misura quanta distanza c'è tra le ombre più scure e le luci più chiare (in *stop* EV).
  - **Suggerimento (`N-2 … N+2`):** l'app ti suggerisce automaticamente quale **Sviluppo zonale** impostare nella *Tank di Sviluppo* per ottenere una stampa equilibrata (`N` = normale; `N+1`/`N+2` = aumenta il contrasto per scene piatte; `N-1`/`N-2` = ammorbidisce scene troppo dure).

### Pellicola & Ripresa

Qui scegli il "tipo di pellicola" e cosa era montato davanti all'obiettivo quando è stata scattata la foto.

- **Emulsione** (menu a tendina):
  - **Kodak Tri-X 400:** il grande classico. Grana viva, contrasto deciso, resa molto espressiva.
  - **Ilford HP5 Plus:** più morbida e flessibile, ideale quando ci sono sia ombre scure che luci forti.
  - **Ilford Delta 100:** moderna, grana finissima e grande nitidezza, ottima per paesaggi e dettagli fini.
- **Filtro spettrale:** in bianco e nero, i filtri colorati davanti all'obiettivo schiariscono il proprio colore e scuriscono il colore opposto. Non "colorano" la foto, ma cambiano il tono di grigio degli oggetti:
  - **Nessuno:** conversione neutra naturale.
  - **Giallo:** leggermente più contrasto; scurisce appena il cielo e rende la pelle luminosa.
  - **Arancio:** scurisce nettamente i cieli azzurri, fa risaltare le nuvole bianche e pulisce la foschia.
  - **Rosso:** effetto drammatico estremo — cieli quasi neri, nuvole bianchissime e forte contrasto.
  - **Verde:** schiarisce foglie e vegetazione, separa bene i verdi nei boschi e dà un aspetto più intenso ai ritratti.
- **Esposizione fotocamera (`-3.0 EV` … `+3.0 EV`):** simula la quantità di luce entrata nella fotocamera. Sposta verso destra per schiarire (recuperare dettagli nelle ombre) o verso sinistra per scurire (proteggere le alte luci).
- **Interruttori di resa pellicola:**
  - **Grana:** aggiunge la tipica texture organica dell'argento fotografico (più evidente nei mezzitoni).
  - **Alazione:** aggiunge un leggero alone luminoso attorno ai punti molto chiari, come avviene sulle pellicole reali.
  - **Acutanza:** enfatizza la nitidezza dei contorni fini (micro-contrasto).

### Tank di Sviluppo

Simula il cilindro chiuso in cui si sviluppa il negativo. In alto a destra leggi **`γ`** (*gamma*): è un numero che indica la forza del contrasto del negativo (più alto = più contrasto).

- **Rivelatore** (menu a tendina):
  - **Kodak D-76 (1+1):** equilibrato e affidabile, ottimo punto di partenza per qualsiasi foto.
  - **Rodinal (1+50):** molto nitido (*alta acutanza*), grana più croccante e contrasto deciso.
  - **Kodak HC-110 (B 1+31):** rapido, energico, contrasto più sostenuto del D-76.
- **Temp. (`18.0 – 24.0 °C`):** temperatura del liquido. I bagni più caldi agiscono più velocemente aumentando il contrasto.
- **Tempo (`3m – 20m`):** durata dell'immersione nella tank. Più tempo = negativo più contrastato.
- **Sviluppo zonale (`N-2`, `N-1`, `N`, `N+1`, `N+2`):** scorciatoia ispirata al Sistema Zonale di Ansel Adams.
  - `N-2` / `N-1` = *contrazione* (riduce il contrasto se hai ombre troppo nere e cieli bruciati).
  - `N` = *normale*.
  - `N+1` / `N+2` = *espansione* (aumenta il contrasto se la foto è grigia o piatta, ad esempio in giornate nuvolose).
- **Agitazione (`Dolce`, `Standard`, `Energica`):** quanto spesso si capovolge il cilindro. Un'agitazione più energica aumenta leggermente il contrasto.

### Ingranditore

È il proiettore che stampa il negativo sulla carta fotografica.

- **Grado Multigrade (`00 – 5`):** nelle carte analogiche moderne si controlla il contrasto con un filtro colorato sotto la lampada.
  - **0 – 1.5:** stampa morbida (tanti grigi intermedi, utile se la foto è già molto dura).
  - **2 – 3:** contrasto standard naturale.
  - **3.5 – 5:** stampa dura (neri profondi, bianchi brillanti, molto drammatica).
- **Esposizione (`2.0 – 40.0 s`):** quanti secondi la lampada resta accesa. Più secondi = stampa più scura; meno secondi = stampa più chiara.
- **Pre-flash (`0.00 – 0.15`):** un lampo debolissimo di luce uniforme dato al foglio prima della stampa. Serve a "svegliare" le zone più bianche per recuperare dettaglio nelle alte luci (es. nuvole troppo bianche) senza scurire il resto.
- **Split-Grade (`00 + 5`):** tecnica avanzata resa facilissima dall'app. Invece di scegliere un solo grado di contrasto, dai **due esposizioni** allo stesso foglio:
  - **Morbido** (grado basso + tempo in secondi): controlla la dolcezza delle alte luci e dei mezzitoni chiari.
  - **Duro** (grado alto + tempo in secondi): decide la profondità e il mordente dei neri.
- **Provino scalare (`Test Strip`: `Off`, `3`, `5`, `7`):** divide la foto in strisce verticali con tempi di esposizione crescenti. In camera oscura si usa per trovare a colpo d'occhio l'esposizione migliore prima di usare un foglio intero!
- **Esponi e immergi in bacinella →:** porta la stampa nel **Banco Umido**, azzera il timer e avvia l'emersione dell'immagine dal bianco.

### Dodge & Burn

È la versione gestuale delle palette e maschere di cartoncino che i fotografi muovevano sotto l'ingranditore per correggere zone specifiche della foto.

- **Off:** disattiva il pennello (così muovendo il mouse sposti la lampada safelight).
- **Dodge − (mascheratura / schiarisci):** blocca parte della luce su una zona, rendendola **più chiara** (utile per far emergere dettagli in un volto in ombra o sotto gli alberi).
- **Burn + (bruciatura / scurisci):** aggiunge luce locale, rendendo una zona **più scura** (utile per dare peso a un cielo troppo chiaro o agli angoli).
- **Gomma:** cancella localmente le pennellate effettuate.
- **Raggio:** grandezza del pennello (`3% – 40%`).
- **Intensità:** quanto forte agisce ogni passata (`5% – 100%`).
- **Durezza bordo:** `0%` = sfumatura morbidissima e invisibile; `100%` = bordo netto.
- **Azzera maschera:** ripulisce tutte le modifiche locali in un clic.

*(Nota: il pennello funziona nelle viste `2. Ingranditore`, `3. Bacinella` e `4. Safelight`.)*

---

## 5. Banco Umido (tutti gli strumenti)

Nel Banco Umido segui la nascita fisica della stampa nelle bacinelle chimiche.

### Timer Sviluppo

- **Display (`m:ss.d`):** indica da quanti secondi la carta è nel bagno di sviluppo. Il tempo standard di riferimento è **90 secondi** (`1:30.0`).
- **Stato (`In corso`, `Pausa`, `Fermo`):** indica se la reazione chimica sta procedendo.
- **Avvia / Pausa:** fa partire o mette in pausa il cronometro (con audio attivo sentirai il tick meccanico, più accentuato ogni 10 secondi, e un campanello a 90 s).
- **Arresto:** passa immediatamente al bagno di arresto bloccando lo sviluppo.
- **Ricomincia:** rimette un foglio nuovo nello sviluppo partendo da `0:00.0`.
- **Scrub tempo in bacinella (`0 – 120 s`):** ti permette di trascinare il tempo avanti o indietro a piacere per osservare come appaiono prima le ombre profonde, poi i mezzitoni e infine le alte luci.

### Bacinelle Chimiche

Seleziona in ordine i quattro bagni della stampa analogica:

1. **1. Sviluppo:** la foto emerge gradualmente sulla carta bianca.
2. **2. Arresto:** ferma istantaneamente lo sviluppo così la foto non continua a scurirsi.
3. **3. Fissaggio:** scioglie l'argento non impressionato. Finché non è completato, la foto appare velata/lattiginosa (*milkiness*).
4. **4. Lavaggio:** rimuove ogni residuo chimico e porta la stampa alla nitidezza definitiva.

Slider dedicati:
- **Progresso fissaggio (chiarificazione):** regola manualmente la sparizione della patina lattiginosa (`0%` = velata, `100%` = limpida).
- **Riflesso liquido (Wet Sheen):** regola quanto appare bagnata e lucida la superficie della foto sotto la lampada.

### Viraggio Carta

Trattamento chimico opzionale che dà una leggera sfumatura di colore alle stampe in bianco e nero:

- **Neutro:** bianco e nero puro.
- **Selenio:** freddo, profondo, leggermente blu-violaceo nelle ombre (rende i neri molto intensi).
- **Seppia:** caldo, avvolgente, con toni bruno-dorati dal gusto classico.
- **Intensità viraggio (`0 – 100%`):** regola la delicatezza o la forza del viraggio (si attiva quando selezioni *Selenio* o *Seppia*).

---

## 6. Scheda di Stampa & Export (`print_log.json`)

Cliccando **print_log.json** nell'header si apre la finestra finale con due funzioni:

### Esportare la fotografia (risoluzione piena)
L'anteprima interattiva viene scalata per restare sempre fluida, ma quando esporti l'app rielabora l'immagine alla **risoluzione completa originale**:
- **Esporta PNG full-res:** formato standard universale, subito pronto per la condivisione o la stampa online.
- **Esporta TIFF 16-bit:** file di qualità da laboratorio fotografico con moltissime sfumature tonali per eventuali rifiniture in altri editor. Puoi scegliere lo spazio colore:
  - **TIFF: sRGB (γ 2.2):** consigliato per la maggior parte degli schermi e dei programmi.
  - **TIFF: Lineare:** per chi vuole il massimo controllo matematico in software avanzati.

### Salvare e riutilizzare le "ricette"
Ogni impostazione (pellicola, filtro, tank, ingranditore, viraggio) è riassunta in un piccolo testo JSON:
- **Esporta print_log.json:** scarica la ricetta sul tuo computer.
- **Copia JSON:** la copia negli appunti per incollarla in chat o nelle tue note.
- **Importa JSON:** carica una ricetta salvata in precedenza e applica subito gli stessi parametri alla foto attuale.

*(Nota: la maschera di Dodge & Burn non è inclusa nel JSON della ricetta, ma viene applicata automaticamente durante l'export PNG/TIFF.)*

---

## 7. Tre "ricette" veloci per sperimentare

| Obiettivo | Emulsione | Filtro | Tank | Ingranditore | Viraggio |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Paesaggio drammatico** | Kodak Tri-X 400 | Rosso o Arancio | Rodinal (`N+1`) | Grado `3.5` o Split-Grade | Neutro o Selenio |
| **Ritratto morbido** | Ilford HP5 Plus | Giallo o Verde | D-76 (`N` o `N-1`) | Grado `2.0`, Pre-flash `0.03` | Neutro |
| **Dettagli fini e puliti** | Ilford Delta 100 | Giallo | D-76 (`N`) | Grado `2.5` | Selenio leggero (`40%`) |

---

## 8. Glossario lampo

- **Acutanza:** sensazione di nitidezza ai bordi fini dei dettagli.
- **Alazione (*Halation*):** leggero alone chiaro attorno alle luci molto forti.
- **DNG / RAW:** formato fotografico grezzo che conserva molti più dati di luce di un JPEG.
- **Dodge & Burn:** schiarire (*dodge*) o scurire (*burn*) selettivamente alcune parti della foto.
- **EV (Exposure Value / stop):** unità di misura della luce; `+1 EV` raddoppia la luce, `-1 EV` la dimezza.
- **Gamma (`γ`):** misura del contrasto complessivo del negativo.
- **Grado Multigrade:** scala da `00` (morbido) a `5` (duro) che controlla il contrasto della carta fotografica.
- **Pre-flash:** bassissima esposizione iniziale alla luce uniforme per recuperare dettagli nei bianchi più alti.
- **Safelight:** lampada rossa o ambra che nella realtà permetteva di vedere nella camera oscura senza rovinare la carta.
- **Sistema Zonale (`0–X`):** metodo ideato da Ansel Adams per dividere tutta la luce della foto in 11 livelli, dal nero assoluto (`0`) al bianco puro (`X`).
- **Split-Grade:** stampare una foto combinando due esposizioni, una morbida e una dura.
- **Test Strip (Provino scalare):** stampa a strisce con tempi diversi per trovare la migliore esposizione.
- **Viraggio:** leggera tintura chimica (es. Selenio freddo o Seppia caldo) data alla stampa finita.

---

## 9. Domande frequenti (FAQ)

- **Le mie foto vengono caricate da qualche parte?**  
  No. Tutto gira localmente dentro il tuo browser (WebGL2 e WebAssembly). Nessun file lascia mai il tuo dispositivo.
- **Perché non sento l'audio quando avvio il timer?**  
  I browser bloccano l'audio automatico. Clicca **Audio OFF** in alto per trasformarlo in **Audio ON** e alza il cursore del volume accanto.
- **Che differenza c'è tra `Apri DNG` (in alto) e `Carica DNG/IMG` (a destra)?**  
  Fanno esattamente la stessa cosa: aprono sia file `DNG`/`RAW` sia immagini standard (`PNG`, `JPEG`, `WebP`).
- **Posso usarla senza connessione Internet?**  
  Sì. Dopo la prima visita puoi installarla come app (*PWA*) dal menu del browser (es. "Installa Camera Oscura Digitale") e aprirla anche offline.
- **Dopo un aggiornamento vedo ancora una vecchia versione dell'interfaccia.**  
  Fai un ricaricamento forzato (`Ctrl + Shift + R` su Windows/Linux, `Cmd + Shift + R` su Mac) per aggiornare la cache del Service Worker.
- **Come mai la pagina non si apre o segnala "WebGL2 non disponibile"?**  
  Usa un browser aggiornato (Chrome, Edge, Firefox, Safari) e verifica che l'accelerazione hardware grafica sia attiva nelle impostazioni del browser.
