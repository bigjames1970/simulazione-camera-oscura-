import { describe, expect, it } from 'vitest';
import {
  LibRawWasmAdapter,
  downsampleLinearImage,
  isSupportedRawFile,
  normalizeLibRawFlip,
  processedImageToLinearRGB,
} from '../../src/input/librawWasm';
import type { LinearImage } from '../../src/types/pipeline';

describe('librawWasm helpers', () => {
  it('riconosce le estensioni RAW supportate indipendentemente dal case', () => {
    expect(isSupportedRawFile('landscape.dng')).toBe(true);
    expect(isSupportedRawFile('PORTRAIT.CR3')).toBe(true);
    expect(isSupportedRawFile('mountain.NEF')).toBe(true);
    expect(isSupportedRawFile('street.arw')).toBe(true);
    expect(isSupportedRawFile('sample.png')).toBe(false);
    expect(isSupportedRawFile('photo.jpeg')).toBe(false);
  });

  it('mappa correttamente i codici flip di LibRaw in orientamento EXIF', () => {
    expect(normalizeLibRawFlip(0)).toBe(1);
    expect(normalizeLibRawFlip(3)).toBe(3);
    expect(normalizeLibRawFlip(5)).toBe(8);
    expect(normalizeLibRawFlip(6)).toBe(6);
    expect(normalizeLibRawFlip(99)).toBe(1);
  });

  it('converte correttamente un bitmap RGB 16-bit little-endian in Float32Array lineare', () => {
    const raw = new Uint16Array([
      0, 32768, 65535, // pixel 0
      65535, 0, 16384, // pixel 1
    ]);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

    const out = processedImageToLinearRGB(bytes, 2, 1, 3, 16);
    expect(out.length).toBe(6);
    expect(out[0]).toBeCloseTo(0, 5);
    expect(out[1]).toBeCloseTo(32768 / 65535, 5);
    expect(out[2]).toBeCloseTo(1, 5);
    expect(out[3]).toBeCloseTo(1, 5);
    expect(out[4]).toBeCloseTo(0, 5);
    expect(out[5]).toBeCloseTo(16384 / 65535, 5);
  });

  it('replica il canale singolo per sensori monocromatici 16-bit', () => {
    const raw = new Uint16Array([0, 65535]);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);

    const out = processedImageToLinearRGB(bytes, 2, 1, 1, 16);
    expect(Array.from(out)).toEqual([0, 0, 0, 1, 1, 1]);
  });

  it('converte correttamente un bitmap RGB 8-bit', () => {
    const bytes = new Uint8Array([0, 128, 255]);
    const out = processedImageToLinearRGB(bytes, 1, 1, 3, 8);
    expect(out[0]).toBeCloseTo(0, 5);
    expect(out[1]).toBeCloseTo(128 / 255, 5);
    expect(out[2]).toBeCloseTo(1, 5);
  });

  it('solleva errori chiari su buffer troncati o parametri non validi', () => {
    expect(() => processedImageToLinearRGB(new Uint8Array(4), 2, 1, 3, 16)).toThrow(
      /insufficiente/i,
    );
    expect(() => processedImageToLinearRGB(new Uint8Array(12), 0, 1, 3, 16)).toThrow(
      /Dimensioni/i,
    );
    expect(() => processedImageToLinearRGB(new Uint8Array(12), 1, 1, 3, 32)).toThrow(
      /Profondità bit/i,
    );
  });

  it('esegue downsampling lineare box-averaging quando il lato lungo supera maxLongEdge', () => {
    const width = 4;
    const height = 2;
    const linearRGB = new Float32Array(width * height * 3);
    // Metà sinistra = 0.2, metà destra = 0.8
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const val = x < 2 ? 0.2 : 0.8;
        const p = (y * width + x) * 3;
        linearRGB[p] = val;
        linearRGB[p + 1] = val;
        linearRGB[p + 2] = val;
      }
    }
    const image: LinearImage = {
      width,
      height,
      linearRGB,
      metadata: {
        sourceName: 'test.dng',
        isRawLinear: true,
        bitDepth: 16,
        orientation: 1,
      },
    };

    // Nessun downscale se già entro il limite
    expect(downsampleLinearImage(image, 4)).toBe(image);

    // Downscale 4x2 -> 2x1: deve conservare 0.2 a sinistra e 0.8 a destra
    const small = downsampleLinearImage(image, 2);
    expect(small.width).toBe(2);
    expect(small.height).toBe(1);
    expect(small.linearRGB[0]).toBeCloseTo(0.2, 5);
    expect(small.linearRGB[3]).toBeCloseTo(0.8, 5);
    expect(small.metadata.sourceName).toBe('test.dng');
  });
});

describe('LibRawWasmAdapter', () => {
  const adapter = new LibRawWasmAdapter();

  it('rifiuta immediatamente un buffer vuoto', async () => {
    await expect(adapter.loadFromArrayBuffer(new ArrayBuffer(0), 'empty.dng')).rejects.toThrow(
      /vuoto/i,
    );
  });

  it('inizializza davvero LibRaw WASM e gestisce con errore pulito un file DNG non valido', async () => {
    const garbage = new Uint8Array([0x00, 0x01, 0x02, 0x03, 0x04, 0x05]).buffer;
    await expect(adapter.loadFromArrayBuffer(garbage, 'corrupt.dng')).rejects.toThrow();
  });
});
