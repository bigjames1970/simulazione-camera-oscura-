import type { LinearImage } from '../types/pipeline';

/**
 * Interfaccia unica di caricamento immagine.
 * In Fase 0 usa linearFallback.ts; in Fase 2 sarà implementata da LibRaw WASM.
 */
export interface ImageInputAdapter {
  readonly id: string;
  readonly supportsExtensions: readonly string[];
  loadFromArrayBuffer(buffer: ArrayBuffer, fileName: string): Promise<LinearImage>;
}
