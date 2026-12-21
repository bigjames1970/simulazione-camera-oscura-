import type { LinearImage } from '../types/pipeline';
import { downsampleLinearImage, isSupportedRawFile, librawWasmAdapter } from './librawWasm';
import { rgba8ToLinearImage } from './linearFallback';

export const ACCEPTED_IMAGE_INPUT =
  '.dng,.cr2,.cr3,.nef,.nrw,.arw,.raf,.orf,.rw2,.pef,.srw,.iiq,.png,.jpg,.jpeg,.webp';

async function decodeStandardImageFile(file: File, maxLongEdge: number): Promise<LinearImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Impossibile leggere l'immagine: ${file.name}.`));
      el.src = url;
    });

    const ratio = maxLongEdge > 0 ? Math.min(1, maxLongEdge / Math.max(img.naturalWidth, img.naturalHeight)) : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * ratio));
    const height = Math.max(1, Math.round(img.naturalHeight * ratio));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contesto Canvas 2D non disponibile per decodificare il file.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);
    return rgba8ToLinearImage(imageData.data, width, height, file.name);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Instrada automaticamente file DNG/RAW verso LibRaw WASM
 * e immagini standard (PNG/JPEG/WebP) verso il fallback lineare Canvas2D.
 */
export async function loadImageFile(file: File, maxLongEdge: number = 2048): Promise<LinearImage> {
  if (isSupportedRawFile(file.name)) {
    const buffer = await file.arrayBuffer();
    const image = await librawWasmAdapter.loadFromArrayBuffer(buffer, file.name);
    return downsampleLinearImage(image, maxLongEdge);
  }
  return decodeStandardImageFile(file, maxLongEdge);
}
