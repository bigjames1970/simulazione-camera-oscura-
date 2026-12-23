import { describe, expect, it } from 'vitest';
import type { LinearImage } from '../../src/types/pipeline';
import { createDodgeBurnMask } from '../../src/core/dodgeBurnMask';
import { runPhase0Pipeline } from '../../src/core/pipelineRunner';
import { DEFAULT_ENLARGER_PARAMS, DEFAULT_TANK_PARAMS } from '../../src/state/sessionStore';
import { encodeTiffGray16, encodeTiffRgb16 } from '../../src/export/tiffEncoder';
import {
  buildExportFilename,
  exportPrintToBlob,
  renderFullResPrint,
  sampleDodgeBurnBilinear,
} from '../../src/export/printExporter';

function makeTestImage(width = 4, height = 2): LinearImage {
  const linearRGB = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    const t = i / Math.max(1, width * height - 1);
    linearRGB[i * 3] = t * 0.9 + 0.02;
    linearRGB[i * 3 + 1] = t * 0.8 + 0.03;
    linearRGB[i * 3 + 2] = t * 0.7 + 0.04;
  }
  return {
    width,
    height,
    linearRGB,
    metadata: {
      sourceName: 'test scene.dng',
      isRawLinear: true,
      bitDepth: 16,
    },
  };
}

function readIfdTags(bytes: Uint8Array): Map<number, { type: number; count: number; rawValue: number }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifdOffset = view.getUint32(4, true);
  const count = view.getUint16(ifdOffset, true);
  const map = new Map<number, { type: number; count: number; rawValue: number }>();
  let prevTag = -1;
  for (let i = 0; i < count; i++) {
    const base = ifdOffset + 2 + i * 12;
    const tag = view.getUint16(base, true);
    expect(tag).toBeGreaterThan(prevTag); // Specifica TIFF 6.0: tag ordinati in modo crescente
    prevTag = tag;
    map.set(tag, {
      type: view.getUint16(base + 2, true),
      count: view.getUint32(base + 4, true),
      rawValue: view.getUint32(base + 8, true),
    });
  }
  return map;
}

describe('tiffEncoder', () => {
  it('codifica un TIFF RGB 16-bit little-endian valido con round-trip dei pixel', () => {
    const rgb16 = new Uint16Array([
      0, 32768, 65535,
      1000, 20000, 50000,
    ]);
    const bytes = encodeTiffRgb16(2, 1, rgb16);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    expect(bytes[0]).toBe(0x49); // 'I'
    expect(bytes[1]).toBe(0x49); // 'I'
    expect(view.getUint16(2, true)).toBe(42);

    const tags = readIfdTags(bytes);
    expect(tags.get(256)?.rawValue).toBe(2); // width
    expect(tags.get(257)?.rawValue).toBe(1); // height
    expect(tags.get(258)?.count).toBe(3); // BitsPerSample array
    expect(tags.get(277)!.rawValue & 0xffff).toBe(3); // SamplesPerPixel = 3
    expect(tags.get(279)?.rawValue).toBe(rgb16.length * 2); // StripByteCounts

    const stripOffset = tags.get(273)!.rawValue;
    for (let i = 0; i < rgb16.length; i++) {
      expect(view.getUint16(stripOffset + i * 2, true)).toBe(rgb16[i]);
    }
  });

  it('codifica un TIFF in scala di grigi 16-bit valido', () => {
    const gray16 = new Uint16Array([0, 16384, 32768, 65535]);
    const bytes = encodeTiffGray16(2, 2, gray16);
    const tags = readIfdTags(bytes);
    expect(tags.get(262)!.rawValue & 0xffff).toBe(1); // BlackIsZero
    expect(tags.get(277)!.rawValue & 0xffff).toBe(1); // SamplesPerPixel = 1
    expect(tags.get(279)?.rawValue).toBe(8);
  });

  it('solleva errore se la lunghezza del buffer non coincide con le dimensioni', () => {
    expect(() => encodeTiffRgb16(2, 2, new Uint16Array(3))).toThrow();
  });
});

describe('printExporter', () => {
  it('genera nomi file sanitizzati per PNG e TIFF 16-bit', () => {
    expect(buildExportFilename('PXL_2026.RAW-02.dng', 'png')).toBe('PXL_2026.RAW-02_print.png');
    expect(buildExportFilename('foto estate (1).dng', 'tiff16')).toBe('foto_estate_1_print_16bit.tif');
  });

  it('esegue campionamento bilineare corretto sulla maschera Dodge & Burn', () => {
    const mask = createDodgeBurnMask(2, 2);
    mask.data.set([-1, 1, -2, 2]);
    expect(sampleDodgeBurnBilinear(mask, 0, 0)).toBeCloseTo(-1);
    expect(sampleDodgeBurnBilinear(mask, 1, 0)).toBeCloseTo(1);
    expect(sampleDodgeBurnBilinear(mask, 0.5, 0.5)).toBeCloseTo(0);
    expect(sampleDodgeBurnBilinear(mask, 2, -1)).toBeCloseTo(1);
  });

  it('mantiene parita esatta con runPhase0Pipeline quando toning e neutro e senza Dodge & Burn', () => {
    const img = makeTestImage(4, 3);
    const { print } = runPhase0Pipeline(img, {
      filmId: 'trix400',
      filter: 'yellow',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
    });

    const exported = renderFullResPrint(img, {
      filmId: 'trix400',
      filter: 'yellow',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
      toning: 'neutral',
      toningStrength: 1,
    });

    expect(exported.width).toBe(4);
    expect(exported.height).toBe(3);
    expect(exported.rgba8.length).toBe(4 * 3 * 4);
    expect(exported.rgb16.length).toBe(4 * 3 * 3);

    for (let i = 0; i < print.paperLuminance.length; i++) {
      expect(exported.linearRGB[i * 3]).toBeCloseTo(print.paperLuminance[i], 5);
      expect(exported.rgba8[i * 4 + 3]).toBe(255);
    }
  });

  it('applica correttamente spazio colore lineare vs sRGB per TIFF 16-bit', () => {
    const img = makeTestImage(2, 2);
    const opts = {
      filmId: 'hp5plus' as const,
      filter: 'none' as const,
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
      toning: 'neutral' as const,
    };
    const linearRes = renderFullResPrint(img, { ...opts, colorSpace: 'linear' });
    const srgbRes = renderFullResPrint(img, { ...opts, colorSpace: 'srgb' });
    // Con gamma 2.2 i mezzitoni in sRGB sono piu alti dei valori lineari
    expect(srgbRes.rgb16[3]).toBeGreaterThan(linearRes.rgb16[3]);
  });

  it('applica viraggio seppia/selenio rispettando toningStrength', () => {
    const img = makeTestImage(2, 2);
    const base = {
      filmId: 'trix400' as const,
      filter: 'none' as const,
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
    };
    const sepia = renderFullResPrint(img, { ...base, toning: 'sepia', toningStrength: 1 });
    expect(sepia.linearRGB[0]).toBeGreaterThan(sepia.linearRGB[2]); // R > B

    const selenium = renderFullResPrint(img, { ...base, toning: 'selenium', toningStrength: 1 });
    expect(selenium.linearRGB[2]).toBeGreaterThanOrEqual(selenium.linearRGB[0]); // B >= R

    const off = renderFullResPrint(img, { ...base, toning: 'sepia', toningStrength: 0 });
    expect(off.linearRGB[0]).toBeCloseTo(off.linearRGB[2], 6);
  });

  it('applica la maschera Dodge & Burn localmente', () => {
    const img = makeTestImage(3, 1);
    const mask = createDodgeBurnMask(3, 1);
    mask.data.set([-1.5, 0, 1.5]); // pixel 0 = dodge (+chiaro), pixel 2 = burn (+scuro)

    const baseOpts = {
      filmId: 'trix400' as const,
      filter: 'none' as const,
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
      toning: 'neutral' as const,
    };
    const plain = renderFullResPrint(img, baseOpts);
    const edited = renderFullResPrint(img, {
      ...baseOpts,
      dodgeBurnMask: mask,
      dodgeBurnHasEdits: true,
    });

    expect(edited.linearRGB[0]).toBeGreaterThan(plain.linearRGB[0]); // dodged = brighter
    expect(edited.linearRGB[3]).toBeCloseTo(plain.linearRGB[3], 5); // center unchanged
    expect(edited.linearRGB[6]).toBeLessThan(plain.linearRGB[6]); // burned = darker
  });

  it('esporta un Blob TIFF 16-bit valido con magic header II', async () => {
    const img = makeTestImage(2, 2);
    const { blob, filename, width, height } = await exportPrintToBlob(
      img,
      {
        filmId: 'delta100',
        filter: 'red',
        cameraExposureEV: 0,
        tank: DEFAULT_TANK_PARAMS,
        enlarger: DEFAULT_ENLARGER_PARAMS,
        toning: 'neutral',
      },
      'tiff16',
    );
    expect(blob.type).toBe('image/tiff');
    expect(filename).toBe('test_scene_print_16bit.tif');
    expect(width).toBe(2);
    expect(height).toBe(2);
    const head = new Uint8Array(await blob.arrayBuffer());
    expect(head[0]).toBe(0x49);
    expect(head[1]).toBe(0x49);
  });

  it('rispetta crop/zoom/pan dell’ingranditore ed emersione bacinella in renderFullResPrint', () => {
    // Immagine 4x4: meta sinistra scura (0.04), meta destra chiara (0.85)
    const width = 4;
    const height = 4;
    const linearRGB = new Float32Array(width * height * 3);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = x >= 2 ? 0.85 : 0.04;
        const p = (y * width + x) * 3;
        linearRGB[p] = v;
        linearRGB[p + 1] = v;
        linearRGB[p + 2] = v;
      }
    }
    const splitImg = {
      width,
      height,
      linearRGB,
      metadata: { sourceName: 'split.png', isRawLinear: true, bitDepth: 16 },
    };

    const full = renderFullResPrint(splitImg, {
      filmId: 'trix400',
      filter: 'none',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
      toning: 'neutral',
    });
    // Sull'intero fotogramma la sinistra e molto piu scura della destra
    expect(full.linearRGB[0]).toBeLessThan(full.linearRGB[3 * 3] - 0.3);

    // Con zoom 2x spostato sulla meta destra (panX = +0.25), anche il pixel (0,0) e chiaro
    const croppedRight = renderFullResPrint(splitImg, {
      filmId: 'trix400',
      filter: 'none',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: {
        ...DEFAULT_ENLARGER_PARAMS,
        crop: { zoom: 2.0, panX: 0.25, panY: 0, autoCompensateExposure: true },
      },
      toning: 'neutral',
    });
    expect(croppedRight.linearRGB[0]).toBeGreaterThan(full.linearRGB[0] + 0.3);

    // Emersione parziale (devSeconds = 10s) differisce dal valore latente finale
    const emerging = renderFullResPrint(splitImg, {
      filmId: 'trix400',
      filter: 'none',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
      toning: 'neutral',
      applyBathEmergence: true,
      devSeconds: 10,
    });
    expect(emerging.linearRGB[0]).toBeGreaterThan(full.linearRGB[0]);
  });
});
