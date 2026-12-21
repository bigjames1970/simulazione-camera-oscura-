import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { LibRawWasmAdapter } from '../../src/input/librawWasm';
import { runPhase0Pipeline } from '../../src/core/pipelineRunner';
import {
  DEFAULT_ENLARGER_PARAMS,
  DEFAULT_TANK_PARAMS,
  computeZoneAnalysisForImage,
} from '../../src/state/sessionStore';

const DNG_PATH = 'PXL_20260717_121101364.RAW-02.ORIGINAL.dng';

describe('Real Pixel DNG end-to-end test', () => {
  it('decodifica PXL_20260717_121101364.RAW-02.ORIGINAL.dng con LibRawWasmAdapter', async () => {
    const fileBytes = await readFile(DNG_PATH);
    const buffer = fileBytes.buffer.slice(
      fileBytes.byteOffset,
      fileBytes.byteOffset + fileBytes.byteLength,
    );

    const adapter = new LibRawWasmAdapter({
      halfSize: true,
      maxLongEdge: 2048,
      useCameraWb: true,
    });

    const t0 = performance.now();
    const image = await adapter.loadFromArrayBuffer(buffer, DNG_PATH);
    const decodeMs = performance.now() - t0;

    // Calcola statistiche di luminanza lineare reale
    const pixelCount = image.width * image.height;
    let minLum = Infinity;
    let maxLum = -Infinity;
    let sumLum = 0;
    let nonFiniteCount = 0;

    for (let i = 0; i < pixelCount; i++) {
      const p = i * 3;
      const lum =
        0.2126 * image.linearRGB[p] +
        0.7152 * image.linearRGB[p + 1] +
        0.0722 * image.linearRGB[p + 2];
      if (!Number.isFinite(lum)) {
        nonFiniteCount++;
        continue;
      }
      if (lum < minLum) minLum = lum;
      if (lum > maxLum) maxLum = lum;
      sumLum += lum;
    }
    const meanLum = sumLum / pixelCount;

    const zones = computeZoneAnalysisForImage(image, 'none', 0);

    const t1 = performance.now();
    const { negativeDensity, print } = runPhase0Pipeline(image, {
      filmId: 'trix400',
      filter: 'none',
      cameraExposureEV: 0,
      tank: DEFAULT_TANK_PARAMS,
      enlarger: DEFAULT_ENLARGER_PARAMS,
    });
    const pipelineMs = performance.now() - t1;

    console.log(
      JSON.stringify(
        {
          file: DNG_PATH,
          fileSizeMB: Number((fileBytes.byteLength / (1024 * 1024)).toFixed(2)),
          decodeMs: Math.round(decodeMs),
          pipelineMs: Math.round(pipelineMs),
          dimensions: `${image.width}x${image.height}`,
          metadata: image.metadata,
          linearLuminance: {
            min: Number(minLum.toFixed(6)),
            mean: Number(meanLum.toFixed(6)),
            max: Number(maxLum.toFixed(6)),
            nonFiniteCount,
          },
          zoneAnalysis: zones,
          negativeSampleCount: negativeDensity.length,
          printSampleCount: print.paperLuminance.length,
        },
        null,
        2,
      ),
    );

    expect(nonFiniteCount).toBe(0);
    expect(image.width).toBeGreaterThan(0);
    expect(image.height).toBeGreaterThan(0);
    expect(image.metadata.isRawLinear).toBe(true);
    expect(image.metadata.bitDepth).toBe(16);
    expect(maxLum).toBeGreaterThan(minLum);
    expect(zones).not.toBeNull();
    expect(zones!.histogram.length).toBe(11);
  }, 30000);
});
