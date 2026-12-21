import type { LinearImage } from '../types/pipeline';

/**
 * Converte un buffer RGBA 8-bit (tipico di Canvas2D ImageData) in LinearImage RGB float32.
 */
export function rgba8ToLinearImage(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sourceName: string,
  gamma: number = 2.2,
): LinearImage {
  const pixelCount = width * height;
  if (rgba.length < pixelCount * 4) {
    throw new Error(`Buffer RGBA insufficiente: attesi ${pixelCount * 4} byte, trovati ${rgba.length}.`);
  }

  const linearRGB = new Float32Array(pixelCount * 3);
  for (let i = 0; i < pixelCount; i++) {
    const p = i * 4;
    const j = i * 3;
    linearRGB[j] = Math.pow(rgba[p] / 255, gamma);
    linearRGB[j + 1] = Math.pow(rgba[p + 1] / 255, gamma);
    linearRGB[j + 2] = Math.pow(rgba[p + 2] / 255, gamma);
  }

  return {
    width,
    height,
    linearRGB,
    metadata: {
      sourceName,
      isRawLinear: false,
      bitDepth: 8,
      orientation: 1,
    },
  };
}

/**
 * Genera una scala di grigi (step wedge) lineare su 11 stop (Zone 0..X) per test e calibrazione.
 */
export function createZoneStepWedge(height: number = 1, steps: number = 11): LinearImage {
  const width = steps;
  const linearRGB = new Float32Array(width * height * 3);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Zona V (x = 5) => 0.18 lineare
      const evOffset = x - 5;
      const lum = Math.min(1, Math.max(0.0005, 0.18 * Math.pow(2, evOffset)));
      const j = (y * width + x) * 3;
      linearRGB[j] = lum;
      linearRGB[j + 1] = lum;
      linearRGB[j + 2] = lum;
    }
  }

  return {
    width,
    height,
    linearRGB,
    metadata: {
      sourceName: 'synthetic-zone-step-wedge',
      isRawLinear: true,
      bitDepth: 32,
      orientation: 1,
    },
  };
}
