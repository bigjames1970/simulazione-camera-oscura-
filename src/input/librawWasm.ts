import type { ImageInputAdapter } from './adapter';
import type { ImageMetadata, LinearImage } from '../types/pipeline';

export const SUPPORTED_RAW_EXTENSIONS = [
  '.dng',
  '.cr2',
  '.cr3',
  '.nef',
  '.nrw',
  '.arw',
  '.raf',
  '.orf',
  '.rw2',
  '.pef',
  '.srw',
  '.iiq',
] as const;

export const DEFAULT_PREVIEW_MAX_LONG_EDGE = 2048;

export interface LibRawAdapterOptions {
  /** Decodifica a metà risoluzione (molto più veloce per anteprima interattiva). */
  halfSize?: boolean;
  /** Limite sul lato lungo per la texture WebGL2 interattiva (0 = nessun downscale). */
  maxLongEdge?: number;
  /** Applica il bilanciamento del bianco della fotocamera. */
  useCameraWb?: boolean;
  /** Spazio colore di uscita LibRaw (1 = sRGB primaries, mantenendo gamma lineare 1.0). */
  outputColor?: number;
  /** URL opzionale per caricare libraw.wasm (utile con asset pipeline custom). */
  wasmUrl?: string;
}

/** Verifica se il nome file ha un'estensione RAW supportata da LibRaw. */
export function isSupportedRawFile(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  return SUPPORTED_RAW_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/** Converte il codice di rotazione LibRaw (`flip`) nell'orientamento EXIF [1, 3, 6, 8]. */
export function normalizeLibRawFlip(flip: number): 1 | 3 | 6 | 8 {
  switch (flip) {
    case 3:
      return 3;
    case 5:
      return 8;
    case 6:
      return 6;
    default:
      return 1;
  }
}

/**
 * Converte il bitmap restituito da `dcrawMakeMemImage()` (8 o 16 bit, 1 o 3+ canali)
 * in un buffer Float32Array RGB interlacciato lineare normalizzato [0..1].
 */
export function processedImageToLinearRGB(
  data: Uint8Array,
  width: number,
  height: number,
  colors: number,
  bits: number,
): Float32Array {
  if (width <= 0 || height <= 0) {
    throw new Error(`Dimensioni immagine non valide: ${width}x${height}.`);
  }
  if (colors < 1) {
    throw new Error(`Numero di canali colore non valido: ${colors}.`);
  }
  if (bits !== 8 && bits !== 16) {
    throw new Error(`Profondità bit non supportata da LibRaw adapter: ${bits}.`);
  }

  const bytesPerSample = bits / 8;
  const pixelCount = width * height;
  const requiredBytes = pixelCount * colors * bytesPerSample;
  if (data.byteLength < requiredBytes) {
    throw new Error(
      `Buffer immagine LibRaw insufficiente: attesi ${requiredBytes} byte, trovati ${data.byteLength}.`,
    );
  }

  const out = new Float32Array(pixelCount * 3);
  const scale = bits === 16 ? 1 / 65535 : 1 / 255;

  if (bits === 16) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let i = 0; i < pixelCount; i++) {
      const baseByte = i * colors * 2;
      const dst = i * 3;
      if (colors === 1) {
        const lum = view.getUint16(baseByte, true) * scale;
        out[dst] = lum;
        out[dst + 1] = lum;
        out[dst + 2] = lum;
      } else {
        out[dst] = view.getUint16(baseByte, true) * scale;
        out[dst + 1] = view.getUint16(baseByte + 2, true) * scale;
        out[dst + 2] = view.getUint16(baseByte + 4, true) * scale;
      }
    }
  } else {
    for (let i = 0; i < pixelCount; i++) {
      const baseByte = i * colors;
      const dst = i * 3;
      if (colors === 1) {
        const lum = data[baseByte] * scale;
        out[dst] = lum;
        out[dst + 1] = lum;
        out[dst + 2] = lum;
      } else {
        out[dst] = data[baseByte] * scale;
        out[dst + 1] = data[baseByte + 1] * scale;
        out[dst + 2] = data[baseByte + 2] * scale;
      }
    }
  }

  return out;
}

/**
 * Riduce una LinearImage preservando la linearità tramite box-averaging 2D
 * quando il lato lungo supera `maxLongEdge` (pipeline dual-resolution per WebGL2).
 */
export function downsampleLinearImage(image: LinearImage, maxLongEdge: number): LinearImage {
  if (maxLongEdge <= 0) return image;
  const longEdge = Math.max(image.width, image.height);
  if (longEdge <= maxLongEdge) return image;

  const ratio = maxLongEdge / longEdge;
  const dstW = Math.max(1, Math.round(image.width * ratio));
  const dstH = Math.max(1, Math.round(image.height * ratio));
  const srcW = image.width;
  const srcH = image.height;
  const src = image.linearRGB;
  const dst = new Float32Array(dstW * dstH * 3);

  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let y = 0; y < dstH; y++) {
    const y0 = Math.floor(y * scaleY);
    const y1 = Math.min(srcH, Math.max(y0 + 1, Math.ceil((y + 1) * scaleY)));
    for (let x = 0; x < dstW; x++) {
      const x0 = Math.floor(x * scaleX);
      const x1 = Math.min(srcW, Math.max(x0 + 1, Math.ceil((x + 1) * scaleX)));
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      for (let sy = y0; sy < y1; sy++) {
        const rowOff = sy * srcW;
        for (let sx = x0; sx < x1; sx++) {
          const p = (rowOff + sx) * 3;
          r += src[p];
          g += src[p + 1];
          b += src[p + 2];
          count++;
        }
      }
      const inv = 1 / count;
      const d = (y * dstW + x) * 3;
      dst[d] = r * inv;
      dst[d + 1] = g * inv;
      dst[d + 2] = b * inv;
    }
  }

  return {
    width: dstW,
    height: dstH,
    linearRGB: dst,
    metadata: { ...image.metadata },
  };
}

type LibRawModule = typeof import('@colorhythm/libraw-wasm');

let cachedModulePromise: Promise<LibRawModule> | null = null;
let initializedWasm = false;

async function loadLibRawModule(wasmUrl?: string): Promise<LibRawModule> {
  if (!cachedModulePromise) {
    cachedModulePromise = import('@colorhythm/libraw-wasm');
  }
  const mod = await cachedModulePromise;

  if (!initializedWasm) {
    if (wasmUrl) {
      const res = await fetch(wasmUrl);
      if (!res.ok) {
        throw new Error(`Impossibile caricare libraw.wasm (${res.status}).`);
      }
      await mod.LibRaw.initialize(res);
    } else {
      await mod.LibRaw.initialize();
    }
    initializedWasm = true;
  }

  return mod;
}

/**
 * Adapter reale DNG / RAW basato su `@colorhythm/libraw-wasm`.
 * Produce dati lineari 16-bit (gamma 1.0, no auto-bright) convertiti in Float32Array RGB.
 */
export class LibRawWasmAdapter implements ImageInputAdapter {
  readonly id = 'libraw-wasm';
  readonly supportsExtensions = SUPPORTED_RAW_EXTENSIONS;
  private readonly options: Required<Omit<LibRawAdapterOptions, 'wasmUrl'>> & {
    wasmUrl?: string;
  };

  constructor(options: LibRawAdapterOptions = {}) {
    this.options = {
      halfSize: options.halfSize ?? true,
      maxLongEdge: options.maxLongEdge ?? DEFAULT_PREVIEW_MAX_LONG_EDGE,
      useCameraWb: options.useCameraWb ?? true,
      outputColor: options.outputColor ?? 1,
      wasmUrl: options.wasmUrl,
    };
  }

  async loadFromArrayBuffer(buffer: ArrayBuffer, fileName: string): Promise<LinearImage> {
    if (buffer.byteLength === 0) {
      throw new Error(`File RAW vuoto: ${fileName}.`);
    }

    const { LibRaw } = await loadLibRawModule(this.options.wasmUrl);
    const decoder = new LibRaw();
    await decoder.waitUntilReady();

    try {
      decoder.open(buffer);
      decoder.unpack();

      // Configurazione strettamente lineare per il motore sensitometrico
      decoder.setOutputBps(16);
      decoder.setGamma(0, 1.0);
      decoder.setGamma(1, 1.0);
      decoder.setNoAutoBright(1);
      decoder.setBright(1.0);
      decoder.setHighlight(0);
      decoder.setUseCameraWb(this.options.useCameraWb ? 1 : 0);
      decoder.setOutputColor(this.options.outputColor);
      decoder.setHalfSize(this.options.halfSize ? 1 : 0);

      decoder.dcrawProcess();
      const memImage = decoder.dcrawMakeMemImage();
      const iparams = decoder.getIParams();

      const linearRGB = processedImageToLinearRGB(
        memImage.data,
        memImage.width,
        memImage.height,
        memImage.colors,
        memImage.bits,
      );

      const cameraMake = iparams.normalized_make || iparams.make || undefined;
      const cameraModel = iparams.normalized_model || iparams.model || undefined;

      const metadata: ImageMetadata = {
        sourceName: fileName,
        cameraMake,
        cameraModel,
        isRawLinear: true,
        bitDepth: memImage.bits,
        orientation: normalizeLibRawFlip(decoder.getFlip()),
      };

      const rawImage: LinearImage = {
        width: memImage.width,
        height: memImage.height,
        linearRGB,
        metadata,
      };

      return downsampleLinearImage(rawImage, this.options.maxLongEdge);
    } finally {
      decoder.recycle();
    }
  }
}

export const librawWasmAdapter = new LibRawWasmAdapter();
