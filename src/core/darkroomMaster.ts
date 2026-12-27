import type {
  DeveloperId,
  EnlargerParams,
  FilmId,
  OpticalFilterId,
  TankParams,
  ToningId,
  ZoneAnalysis,
} from '../types/pipeline';
import type { BathStage } from '../engine/webglPipeline';
import type { FlowStepId } from '../components/Shared/GuidedFlow';

export interface DarkroomMasterInput {
  step: FlowStepId;
  zoneAnalysis: ZoneAnalysis | null;
  filmId: FilmId;
  filter: OpticalFilterId;
  cameraExposureEV: number;
  tank: TankParams;
  enlarger: EnlargerParams;
  testStripCount: number;
  dodgeBurnHasEdits: boolean;
  bathStage: BathStage;
  devSeconds: number;
  fixerProgress: number;
  toning: ToningId;
}

export interface MasterAdvice {
  headline: string;
  tip: string;
  actionHint?: string;
}

const DEVELOPER_NOTES: Partial<Record<DeveloperId, string>> = {
  rodinal: 'Rodinal esalta l’acutanza e la grana incisiva: ottimo per paesaggi, architetture e dettagli materici.',
  d76: 'D-76 1+1 è il grande classico equilibrato: ombre ricche e grana fine per quasi ogni soggetto.',
  hc110: 'HC-110 offre ottimo controllo sulle alte luci e grande longevità chimica, ideale per scene contrastate.',
};

/**
 * Motore deterministico del "Maestro della Camera Oscura":
 * legge esclusivamente lo stato esistente della sessione e produce
 * un consiglio didattico e contestuale senza modificare la pipeline.
 */
export function getMasterAdvice(input: DarkroomMasterInput): MasterAdvice {
  const {
    step,
    zoneAnalysis,
    filter,
    cameraExposureEV,
    tank,
    enlarger,
    testStripCount,
    dodgeBurnHasEdits,
    bathStage,
    devSeconds,
    fixerProgress,
    toning,
  } = input;

  const dr = zoneAnalysis?.dynamicRangeEV ?? 0;
  const suggestedDev = zoneAnalysis?.suggestedDevelopment ?? 'N';
  const lowShadows =
    zoneAnalysis ? (zoneAnalysis.histogram[0] ?? 0) + (zoneAnalysis.histogram[1] ?? 0) : 0;
  const highLights =
    zoneAnalysis ? (zoneAnalysis.histogram[9] ?? 0) + (zoneAnalysis.histogram[10] ?? 0) : 0;

  if (step === 'source') {
    if (!zoneAnalysis) {
      return {
        headline: 'Pronto ad analizzare la scena',
        tip: 'Carica un DNG o usa la scena di prova: leggerò la gamma dinamica e ti guiderò passo dopo passo.',
      };
    }
    if (dr >= 7.5) {
      return {
        headline: `Scena ad alto contrasto (${dr.toFixed(1)} EV)`,
        tip: `Le luci e le ombre sono molto distanti. Ti consiglio uno sviluppo ${suggestedDev} per comprimere la gamma dinamica e non bruciare i bianchi.`,
        actionHint: 'Prosegui su Pellicola e poi imposta N−1 o N−2 nel Tank.',
      };
    }
    if (dr > 0 && dr <= 4.0) {
      return {
        headline: `Scena morbida (${dr.toFixed(1)} EV)`,
        tip: `La luce è piatta e la gamma stretta. Per dare respiro e presenza alla stampa, valuta uno sviluppo ${suggestedDev} o un grado di contrasto più deciso.`,
        actionHint: 'Controlla il bilanciamento nelle Zone IV–VI.',
      };
    }
    return {
      headline: `Gamma equilibrata (${dr.toFixed(1)} EV)`,
      tip: `L’istogramma è ben distribuito attorno alla Zona V (grigio medio). Puoi partire con uno sviluppo ${suggestedDev}.`,
      actionHint:
        lowShadows > 0.12
          ? 'Attenzione: ombre scure presenti in Zona 0–I.'
          : highLights > 0.12
            ? 'Attenzione: alte luci vicine alla Zona IX–X.'
            : 'Usa lo spot meter sul canvas per leggere la zona di ogni dettaglio.',
    };
  }

  if (step === 'film') {
    if (filter === 'red') {
      return {
        headline: 'Filtro Rosso montato',
        tip: 'Drammatizza cieli e nuvole scurendo il blu, ma schiarisce molto i toni caldi e la pelle. Ottimo per paesaggi drammatici, meno per ritratti delicati.',
      };
    }
    if (filter === 'orange' || filter === 'yellow') {
      return {
        headline: `Filtro ${filter === 'orange' ? 'Arancio' : 'Giallo'} attivo`,
        tip: 'Schiarisce leggermente le nuvole rispetto al cielo e controlla la foschia lontana con grande naturalezza.',
      };
    }
    if (cameraExposureEV < -0.5) {
      return {
        headline: 'Sottoesposizione intenzionale',
        tip: 'Ricorda la regola del Sistema Zonale: «esponi per le ombre, sviluppa per le luci». Sottoesporre riduce dettaglio nelle zone I–III.',
      };
    }
    if (cameraExposureEV > 0.8) {
      return {
        headline: 'Sovraesposizione generosa',
        tip: 'Protegge le ombre profonde, ma tieni d’occhio il contrasto nel Tank per non perdere morbidezza nelle alte luci.',
      };
    }
    return {
      headline: 'Imposta carattere e sensibilità',
      tip: 'Per paesaggi nitidi prova un filtro Giallo o Arancio; per un tocco classico attiva grana e acutanza.',
    };
  }

  if (step === 'tank') {
    const devNote = DEVELOPER_NOTES[tank.developerId] ?? 'Controlla tempo, temperatura e agitazione per modulare il contrasto.';
    if (zoneAnalysis && tank.zoneDevelopment !== suggestedDev) {
      return {
        headline: `Sviluppo ${tank.zoneDevelopment} (suggerito ${suggestedDev})`,
        tip: `Per la gamma di ${dr.toFixed(1)} EV di questa scena, la compensazione ${suggestedDev} sarebbe quella più fedele. ${devNote}`,
      };
    }
    return {
      headline: `Tank configurato (${tank.zoneDevelopment})`,
      tip: `${devNote} Temperatura più alta o agitazione energica aumentano contrasto e grana.`,
    };
  }

  if (step === 'enlarger') {
    if (enlarger.splitGrade?.enabled) {
      return {
        headline: 'Stampa Split-Grade attiva',
        tip: 'Usa il tempo morbido (grado 00) per far uscire le alte luci e il tempo duro (grado 5) per dare profondità ai neri senza impastare i mezzitoni.',
      };
    }
    if (testStripCount >= 2) {
      return {
        headline: `Provino scalare (${testStripCount} strisce)`,
        tip: 'Osserva quale banda offre il primo nero pieno (Zona I) senza chiudere le ombre: quello è il tuo tempo base.',
      };
    }
    if (enlarger.grade >= 4) {
      return {
        headline: `Contrasto deciso (Grado ${enlarger.grade.toFixed(1)})`,
        tip: 'Ottimo per scene piatte e architetture grafiche. Se le alte luci si spengono, valuta un tocco di pre-flash o il grado 2.5–3.',
      };
    }
    return {
      headline: 'Trova la luce giusta',
      tip: 'Attiva il provino scalare per confrontare i tempi di esposizione in un colpo solo, poi regola il grado Multigrade.',
    };
  }

  if (step === 'dodgeburn') {
    if (!dodgeBurnHasEdits) {
      return {
        headline: 'Rifinisci la lettura con le mani',
        tip: 'Dipingi direttamente sul canvas in alto: un leggero Burn (+) sui bordi o sul cielo guida l’occhio verso il soggetto; Dodge (−) apre le ombre importanti.',
      };
    }
    return {
      headline: 'Maschera locale attiva',
      tip: 'Ricorda la regola d’oro: gli interventi migliori sono quelli che non si notano. Tieni durezza bassa e intensità graduale.',
      actionHint: 'Quando sei soddisfatto, premi «Esponi e immergi in bacinella».',
    };
  }

  // step === 'wet'
  if (bathStage === 'developer') {
    if (devSeconds < 15) {
      return {
        headline: 'Emersione iniziale in sviluppo',
        tip: 'I primi secondi sono magici: lascia apparire le ombre principali e osserva la progressione dei mezzitoni.',
      };
    }
    if (devSeconds < 75) {
      return {
        headline: 'Controlla il punto di arresto',
        tip: 'Quando i neri raggiungono la densità desiderata e i bianchi restano luminosi, passa subito alla bacinella di Arresto.',
      };
    }
    return {
      headline: 'Sviluppo avanzato',
      tip: 'È il momento di trasferire la stampa in Arresto per bloccare la reazione chimica e preservare il contrasto scelto.',
    };
  }
  if (bathStage === 'stop') {
    return {
      headline: 'Bagno di Arresto',
      tip: 'Neutralizza rapidamente il rivelatore residuo prima del fissaggio. Quando sei pronto, passa alla terza bacinella.',
    };
  }
  if (bathStage === 'fixer' && fixerProgress < 0.9) {
    return {
      headline: 'Chiarificazione nel fissaggio',
      tip: 'Aumenta il progresso del fissaggio per rimuovere la velatura lattiginosa e rivelare la profondità definitiva dei neri.',
    };
  }
  if (toning === 'selenium') {
    return {
      headline: 'Viraggio al Selenio',
      tip: 'Dona freddezza elegante, aumenta leggermente il nero massimo e garantisce stabilità archivistica.',
    };
  }
  if (toning === 'sepia') {
    return {
      headline: 'Viraggio Seppia',
      tip: 'Riscalda i mezzitoni e conferisce un carattere classico e nostalgico alla stampa finale.',
    };
  }
  return {
    headline: 'Stampa pronta per il lavaggio finale',
    tip: 'La stampa è chiara e stabile. Sperimenta un viraggio Selenio o Seppia, oppure apri «Esporta» in alto per salvarla.',
  };
}
