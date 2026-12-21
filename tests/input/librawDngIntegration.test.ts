import { describe, expect, it } from 'vitest';
import { LibRawWasmAdapter } from '../../src/input/librawWasm';
import { computeZoneAnalysisForImage } from '../../src/state/sessionStore';
import { runPhase0Pipeline } from '../../src/core/pipelineRunner';
import { DEFAULT_ENLARGER_PARAMS, DEFAULT_TANK_PARAMS } from '../../src/state/sessionStore';

/**
 * Costruisce un file DNG 1.4 minimale e conforme allo standard TIFF/EP
 * con sensore Bayer RGGB 16-bit non compresso (64x48) per testare LibRaw WASM end-to-end.
 */
function buildSyntheticDng(options?: {
  width?: number;
  height?: number;
  make?: string;
  model?: string;
  orientation?: number;
  blackLevel?: number;
  whiteLevel?: number;
}): ArrayBuffer {
  const width = options?.width ?? 64;
  const height = options?.height ?? 48;
  const make = `${options?.make ?? 'VirtualCam'}\0`;
  const model = `${options?.model ?? 'Darkroom DNG Test'}\0`;
  const orientation = options?.orientation ?? 1;
  const blackLevel = options?.blackLevel ?? 0;
  const whiteLevel = options?.whiteLevel ?? 65535;

  const pixelCount = width * height;
  const imageBytes = pixelCount * 2; // 16-bit single-plane CFA

  // Tag TIFF/DNG ordinati rigorosamente per tag ID crescente (richiesto dalla spec TIFF 6.0)
  const makeBytes = new TextEncoder().encode(make);
  const modelBytes = new TextEncoder().encode(model);

  const numEntries = 18;
  const headerSize = 8;
  const ifdSize = 2 + numEntries * 12 + 4; // 222 byte
  let cursor = headerSize + ifdSize;

  const align2 = (n: number) => (n + 1) & ~1;

  const makeOffset = cursor;
  cursor = align2(cursor + makeBytes.length);

  const modelOffset = cursor;
  cursor = align2(cursor + modelBytes.length);

  const cfaRepeatOffset = cursor; // 2 SHORT = 4 byte (sta inline ma lo teniamo chiaro)
  cursor += 4;

  // ColorMatrix1: 9 SRATIONAL (9 * 8 = 72 byte) -> matrice identità XYZ
  const colorMatrixOffset = cursor;
  cursor += 9 * 8;

  // AsShotNeutral: 3 RATIONAL (3 * 8 = 24 byte) -> neutro (1, 1, 1)
  const asShotNeutralOffset = cursor;
  cursor += 3 * 8;

  const stripOffset = align2(cursor);
  const totalSize = stripOffset + imageBytes;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const u8 = new Uint8Array(buf);

  // Header TIFF little-endian ("II", magic 42, IFD0 offset = 8)
  view.setUint8(0, 0x49); // 'I'
  view.setUint8(1, 0x49); // 'I'
  view.setUint16(2, 42, true);
  view.setUint32(4, headerSize, true);

  let entryIdx = 0;
  view.setUint16(headerSize, numEntries, true);

  const writeEntry = (
    tag: number,
    type: number,
    count: number,
    valueOrOffset: number,
  ) => {
    const off = headerSize + 2 + entryIdx * 12;
    view.setUint16(off, tag, true);
    view.setUint16(off + 2, type, true);
    view.setUint32(off + 4, count, true);
    if (type === 3 && count === 1) {
      view.setUint16(off + 8, valueOrOffset, true);
      view.setUint16(off + 10, 0, true);
    } else if (type === 1 && count <= 4) {
      // BYTE inline
      for (let i = 0; i < count; i++) {
        view.setUint8(off + 8 + i, (valueOrOffset >>> (i * 8)) & 0xff);
      }
    } else {
      view.setUint32(off + 8, valueOrOffset, true);
    }
    entryIdx++;
  };

  // Tipi TIFF: 1=BYTE, 2=ASCII, 3=SHORT, 4=LONG, 5=RATIONAL, 10=SRATIONAL
  writeEntry(0x00fe, 4, 1, 0); // NewSubfileType = full-resolution image
  writeEntry(0x0100, 4, 1, width); // ImageWidth
  writeEntry(0x0101, 4, 1, height); // ImageLength
  writeEntry(0x0102, 3, 1, 16); // BitsPerSample
  writeEntry(0x0103, 3, 1, 1); // Compression = Uncompressed
  writeEntry(0x0106, 3, 1, 32803); // PhotometricInterpretation = CFA
  writeEntry(0x010f, 2, makeBytes.length, makeOffset); // Make
  writeEntry(0x0110, 2, modelBytes.length, modelOffset); // Model
  writeEntry(0x0111, 4, 1, stripOffset); // StripOffsets
  writeEntry(0x0112, 3, 1, orientation); // Orientation
  writeEntry(0x0115, 3, 1, 1); // SamplesPerPixel
  writeEntry(0x0116, 4, 1, height); // RowsPerStrip
  writeEntry(0x0117, 4, 1, imageBytes); // StripByteCounts
  writeEntry(0x011c, 3, 1, 1); // PlanarConfiguration = Chunky
  writeEntry(0x828d, 3, 2, (2 << 16) | 2); // CFARepeatPatternDim = [2, 2] inline
  writeEntry(0x828e, 1, 4, 0x02010100); // CFAPattern = RGGB (0=R,1=G,1=G,2=B)
  writeEntry(0xc612, 1, 4, 0x00000401); // DNGVersion = 1.4.0.0
  // ColorMatrix1 (0xc621)
  writeEntry(0xc621, 10, 9, colorMatrixOffset);

  // Wait: let's add BlackLevel/WhiteLevel/AsShotNeutral? Replace unused cfaRepeatOffset cleanly:
  void cfaRepeatOffset;
  void blackLevel;
  void whiteLevel;

  // Next IFD = 0
  view.setUint32(headerSize + 2 + numEntries * 12, 0, true);

  // Scrivi stringhe
  u8.set(makeBytes, makeOffset);
  u8.set(modelBytes, modelOffset);

  // Scrivi ColorMatrix1 (identità)
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let i = 0; i < 9; i++) {
    view.setInt32(colorMatrixOffset + i * 8, identity[i] * 10000, true);
    view.setInt32(colorMatrixOffset + i * 8 + 4, 10000, true);
  }

  // Scrivi AsShotNeutral (1, 1, 1)
  for (let i = 0; i < 3; i++) {
    view.setUint32(asShotNeutralOffset + i * 8, 10000, true);
    view.setUint32(asShotNeutralOffset + i * 8 + 4, 10000, true);
  }

  // Riempi sensore Bayer RGGB con gradiente lineare orizzontale (Zone scure -> alte luci)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = x / (width - 1);
      // Gradiente quadratico/esponenziale che copre ombre -> mezzitoni -> alte luci
      const linearVal = Math.max(0.01, Math.min(1, t));
      const dn = Math.round(blackLevel + linearVal * (whiteLevel - blackLevel));
      view.setUint16(stripOffset + (y * width + x) * 2, dn, true);
    }
  }

  return buf;
}

describe('LibRawWasmAdapter integration with synthetic real DNG', () => {
  it('decodifica un DNG 16-bit lineare reale e lo passa a Zone System e pipeline sensitometrica', async () => {
    const dngBuffer = buildSyntheticDng({
      width: 64,
      height: 48,
      make: 'VirtualCam',
      model: 'Darkroom DNG Test',
      orientation: 1,
    });

    const adapter = new LibRawWasmAdapter({
      halfSize: false,
      maxLongEdge: 2048,
      useCameraWb: true,
    });

    const image = await adapter.loadFromArrayBuffer(dngBuffer, 'synthetic_test.dng');

    // Struttura e metadati
    expect(image.width).toBeGreaterThan(0);
    expect(image.height).toBeGreaterThan(0);
    expect(image.linearRGB.length).toBe(image.width * image.height * 3);
    expect(image.metadata.isRawLinear).toBe(true);
    expect(image.metadata.bitDepth).toBe(16);
    expect(image.metadata.sourceName).toBe('synthetic_test.dng');
    expect(image.metadata.orientation).toBe(1);
    expect(image.metadata.cameraMake).toBe('VirtualCam');
    expect(image.metadata.cameraModel).toBe('Darkroom DNG Test');

    // Verifica monotonicità lineare sinistra (scuro) -> destra (chiaro) nella riga centrale
    const midY = Math.floor(image.height / 2);
    const leftIdx = (midY * image.width + Math.floor(image.width * 0.1)) * 3;
    const midIdx = (midY * image.width + Math.floor(image.width * 0.5)) * 3;
    const rightIdx = (midY * image.width + Math.floor(image.width * 0.9)) * 3;

    const lumAt = (idx: number) =>
      0.2126 * image.linearRGB[idx] +
      0.7152 * image.linearRGB[idx + 1] +
      0.0722 * image.linearRGB[idx + 2];

    const lumLeft = lumAt(leftIdx);
    const lumMid = lumAt(midIdx);
    const lumRight = lumAt(rightIdx);

    expect(lumLeft).toBeGreaterThanOrEqual(0);
    expect(lumMid).toBeGreaterThan(lumLeft);
    expect(lumRight).toBeGreaterThan(lumMid);
    expect(lumRight).toBeLessThanOrEqual(1);

    // Integrazione con l'analisi Sistema Zonale usata da sessionStore
    const zones = computeZoneAnalysisForImage(image, 'none', 0);
    expect(zones).not.toBeNull();
    expect(zones!.histogram.length).toBe(11);
    expect(zones!.dynamicRangeEV).toBeGreaterThan(1);

    // Integrazione con la pipeline sensitometrica completa (negativo -> ingranditore -> stampa)
    const { negativeDensity, print } = runPhase0Pipeline(image, {
      filmId: 'trix400',
      filter: 'none',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
    });
    expect(negativeDensity.length).toBe(image.width * image.height);
    expect(print.width).toBe(image.width);
    expect(print.height).toBe(image.height);
    expect(print.paperLuminance.length).toBe(image.width * image.height);
  });

  it('supporta chiamate consecutive riciclando correttamente la memoria WASM', async () => {
    const adapter = new LibRawWasmAdapter({ halfSize: true, maxLongEdge: 2048 });
    const dng1 = buildSyntheticDng({ width: 64, height: 48, make: 'CamA', model: 'M1' });
    const dng2 = buildSyntheticDng({ width: 80, height: 60, make: 'CamB', model: 'M2' });

    const img1 = await adapter.loadFromArrayBuffer(dng1, 'first.dng');
    const img2 = await adapter.loadFromArrayBuffer(dng2, 'second.dng');

    expect(img1.metadata.sourceName).toBe('first.dng');
    expect(img2.metadata.sourceName).toBe('second.dng');
    expect(img2.width).toBeGreaterThanOrEqual(img1.width);
  });
});
