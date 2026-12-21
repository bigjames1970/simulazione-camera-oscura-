/**
 * Gestione pura della maschera di esposizione locale Dodge & Burn (in EV).
 * Nessuna dipendenza da React o WebGL: completamente testabile con Vitest.
 *
 * Convenzione coordinate: riga 0 = bordo superiore dell'immagine (normY = 0),
 * coerente con LinearImage e sampleSpotMeter.
 */

export type DodgeBurnTool = 'none' | 'dodge' | 'burn' | 'erase';

export interface DodgeBurnBrush {
  tool: DodgeBurnTool;
  /** Raggio normalizzato rispetto al lato piu corto dell'immagine [0.02 .. 0.45]. */
  radius: number;
  /** Intensita di applicazione per singolo timbro [0.05 .. 1.0]. */
  strength: number;
  /** Durezza del bordo pennello [0.0 = sfumatissimo, 1.0 = netto]. */
  hardness: number;
}

export interface DodgeBurnMask {
  width: number;
  height: number;
  /** Delta locale di esposizione in stop (EV), tipicamente [-3.0 .. +3.0]. */
  data: Float32Array;
}

export interface DodgeBurnStats {
  minEV: number;
  maxEV: number;
  hasEdits: boolean;
}

export const DODGE_BURN_MAX_EV = 3.0;
export const DODGE_BURN_DEFAULT_MAX_DIM = 256;

export const DEFAULT_DODGE_BURN_BRUSH: DodgeBurnBrush = {
  tool: 'none',
  radius: 0.12,
  strength: 0.35,
  hardness: 0.25,
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.max(min, Math.min(max, v));
}

/**
 * Converte un delta locale in EV nel fattore moltiplicativo lineare per la luce
 * dell'ingranditore (parita matematica con enlarger.frag).
 */
export function dodgeBurnEvToFactor(ev: number, maxEV: number = DODGE_BURN_MAX_EV): number {
  const safeMax = Math.max(0.5, maxEV);
  return Math.pow(2, clamp(ev, -safeMax, safeMax));
}

/** Crea una maschera Dodge & Burn neutra (tutti i valori a 0.0 EV). */
export function createDodgeBurnMask(width: number, height: number): DodgeBurnMask {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  return {
    width: safeW,
    height: safeH,
    data: new Float32Array(safeW * safeH),
  };
}

/**
 * Crea una maschera proporzionale alle dimensioni dell'immagine sorgente,
 * limitando il lato lungo a maxDim per garantire 60 fps e poca memoria.
 */
export function createDodgeBurnMaskForAspect(
  aspectWidth: number,
  aspectHeight: number,
  maxDim: number = DODGE_BURN_DEFAULT_MAX_DIM,
): DodgeBurnMask {
  const w = Math.max(1, aspectWidth);
  const h = Math.max(1, aspectHeight);
  const scale = maxDim / Math.max(w, h);
  return createDodgeBurnMask(
    Math.max(16, Math.round(w * scale)),
    Math.max(16, Math.round(h * scale)),
  );
}

/** Azzera la maschera riportando tutta la stampa all'esposizione base (0 EV). */
export function resetDodgeBurnMask(mask: DodgeBurnMask): void {
  mask.data.fill(0);
}

/**
 * Applica un singolo timbro radiale del pennello/paletta sulla maschera in coordinate normalizzate.
 * Ritorna true se almeno un pixel della maschera e stato modificato.
 */
export function stampDodgeBurnBrush(
  mask: DodgeBurnMask,
  normX: number,
  normY: number,
  brush: DodgeBurnBrush,
  deltaScale: number = 1.0,
): boolean {
  if (brush.tool === 'none' || mask.width === 0 || mask.height === 0) return false;

  const radius = clamp(brush.radius, 0.02, 0.45);
  const strength = clamp(brush.strength, 0.05, 1.0);
  const hardness = clamp(brush.hardness, 0.0, 1.0);
  const scale = Math.max(0.05, deltaScale);

  const minDim = Math.min(mask.width, mask.height);
  const rPx = Math.max(1, radius * minDim);
  const cx = clamp(normX, 0, 1) * (mask.width - 1);
  const cy = clamp(normY, 0, 1) * (mask.height - 1);

  const x0 = Math.max(0, Math.floor(cx - rPx));
  const x1 = Math.min(mask.width - 1, Math.ceil(cx + rPx));
  const y0 = Math.max(0, Math.floor(cy - rPx));
  const y1 = Math.min(mask.height - 1, Math.ceil(cy + rPx));

  const stepEV = 0.28 * strength * scale;
  const inner = Math.min(0.98, hardness * 0.9);
  const featherSpan = Math.max(0.02, 1.0 - inner);
  let changed = false;

  for (let y = y0; y <= y1; y++) {
    const dy = y - cy;
    const rowOffset = y * mask.width;
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const distNorm = Math.sqrt(dx * dx + dy * dy) / rPx;
      if (distNorm >= 1.0) continue;

      let falloff = 1.0;
      if (distNorm > inner) {
        const t = clamp((1.0 - distNorm) / featherSpan, 0, 1);
        falloff = t * t * (3 - 2 * t);
      }

      const idx = rowOffset + x;
      const prev = mask.data[idx];
      let next = prev;

      if (brush.tool === 'dodge') {
        next = Math.max(-DODGE_BURN_MAX_EV, prev - stepEV * falloff);
      } else if (brush.tool === 'burn') {
        next = Math.min(DODGE_BURN_MAX_EV, prev + stepEV * falloff);
      } else if (brush.tool === 'erase') {
        const eraseAmt = Math.min(1.0, strength * 0.55 * scale * falloff);
        next = prev * (1.0 - eraseAmt);
        if (Math.abs(next) < 0.005) next = 0;
      }

      if (next !== prev) {
        mask.data[idx] = next;
        changed = true;
      }
    }
  }

  return changed;
}

/**
 * Applica un tratto continuo interpolando piu timbri lungo il segmento (x0,y0) -> (x1,y1)
 * per evitare buchi anche con movimenti rapidi del mouse o della tavoletta.
 */
export function strokeDodgeBurnSegment(
  mask: DodgeBurnMask,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  brush: DodgeBurnBrush,
): boolean {
  if (brush.tool === 'none') return false;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const spacing = Math.max(0.008, brush.radius * 0.25);
  const steps = Math.max(1, Math.min(32, Math.ceil(dist / spacing)));
  let changed = false;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    if (stampDodgeBurnBrush(mask, x, y, brush, 1.0 / Math.max(1, steps * 0.35))) {
      changed = true;
    }
  }
  return changed;
}

/** Calcola l'intervallo min/max EV presente nella maschera. */
export function computeDodgeBurnStats(mask: DodgeBurnMask | null): DodgeBurnStats {
  if (!mask || mask.data.length === 0) {
    return { minEV: 0, maxEV: 0, hasEdits: false };
  }
  let minEV = 0;
  let maxEV = 0;
  for (let i = 0; i < mask.data.length; i++) {
    const v = mask.data[i];
    if (v < minEV) minEV = v;
    if (v > maxEV) maxEV = v;
  }
  const hasEdits = Math.abs(minEV) > 0.001 || Math.abs(maxEV) > 0.001;
  return { minEV, maxEV, hasEdits };
}

/**
 * Codifica la maschera EV in RGBA8 (UNSIGNED_BYTE) con zero esatto a byte 128.
 * Vantaggio: filtro lineare hardware garantito su ogni GPU WebGL2 senza estensioni float.
 */
export function packDodgeBurnMaskToRgba8(
  mask: DodgeBurnMask,
  maxEV: number = DODGE_BURN_MAX_EV,
): Uint8Array {
  const safeMax = Math.max(0.5, maxEV);
  const out = new Uint8Array(mask.width * mask.height * 4);
  for (let i = 0; i < mask.data.length; i++) {
    const ev = clamp(mask.data[i], -safeMax, safeMax);
    const byte = Math.max(1, Math.min(255, Math.round(128 + (ev / safeMax) * 127)));
    const p = i * 4;
    out[p] = byte;
    out[p + 1] = byte;
    out[p + 2] = byte;
    out[p + 3] = 255;
  }
  return out;
}
