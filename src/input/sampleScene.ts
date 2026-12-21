import type { LinearImage } from '../types/pipeline';
import { rgba8ToLinearImage } from './linearFallback';

function fract(x: number): number {
  return x - Math.floor(x);
}

function hash2(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * noise2(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

/**
 * Genera una scena alpina sintetica ad alta gamma dinamica (cielo blu, nuvole, cresta
 * granitica innevata, foresta di abeti e riflesso sul lago) in RGB lineare.
 * Ideale per apprezzare filtri spettrali (giallo/arancio/rosso/verde), Zone 0-X,
 * alazione sulle nevi e grana sui mezzitoni fin dal primo caricamento.
 */
export function createSampleLandscape(width = 768, height = 512): LinearImage {
  const linearRGB = new Float32Array(width * height * 3);

  for (let y = 0; y < height; y++) {
    const v = y / (height - 1); // 0 = alto (cielo), 1 = basso (primo piano)
    for (let x = 0; x < width; x++) {
      const u = x / (width - 1);

      // Profili montagne lontane e vicine
      const ridgeFar =
        0.48 -
        0.19 * Math.exp(-Math.pow((u - 0.52) / 0.24, 2)) -
        0.09 * Math.exp(-Math.pow((u - 0.18) / 0.18, 2)) -
        0.06 * fbm(u * 9.0 + 1.2, 2.3, 4);

      const ridgeNear =
        0.64 -
        0.12 * Math.exp(-Math.pow((u - 0.78) / 0.26, 2)) -
        0.08 * Math.exp(-Math.pow((u - 0.14) / 0.22, 2)) -
        0.035 * fbm(u * 15.0 + 5.1, 4.7, 4);

      const shoreline = 0.73 + 0.015 * Math.sin(u * Math.PI * 3.0);

      let r = 0;
      let g = 0;
      let b = 0;

      if (v < ridgeFar) {
        // Cielo blu intenso + sole laterale + nuvole morbide
        const skyGrad = Math.pow(Math.max(0, 1 - v / 0.6), 1.4);
        const cloud = Math.max(0, fbm(u * 5.2 + 0.7, v * 8.5 + 0.3, 5) - 0.48) * 2.4;
        const sunDist = Math.hypot((u - 0.73) * 1.45, v - 0.2);
        const sunGlow = Math.exp(-sunDist * 6.0) * 0.65;
        const sunDisk = Math.exp(-Math.pow(sunDist / 0.042, 2)) * 1.6;

        r = 0.06 + 0.14 * (1 - skyGrad) + cloud * 0.78 + sunGlow * 0.95 + sunDisk;
        g = 0.16 + 0.22 * (1 - skyGrad) + cloud * 0.8 + sunGlow * 0.82 + sunDisk * 0.94;
        b = 0.48 + 0.26 * skyGrad + cloud * 0.86 + sunGlow * 0.55 + sunDisk * 0.78;
      } else if (v < ridgeNear) {
        // Massiccio roccioso granitico con creste innevate in Zona VIII-IX
        const rel = (v - ridgeFar) / Math.max(0.02, ridgeNear - ridgeFar);
        const strata = fbm(u * 22.0 + 3.0, v * 28.0 + 1.1, 5);
        const slopeLight = 0.45 + 0.55 * Math.max(0, Math.sin((u - 0.45) * 9.0 + strata * 2.2));
        const snowMask = Math.max(0, Math.min(1, (0.48 - rel) * 3.0 + (strata - 0.48) * 2.2));

        const rockR = (0.09 + strata * 0.11) * slopeLight;
        const rockG = (0.09 + strata * 0.1) * slopeLight;
        const rockB = (0.12 + strata * 0.12) * slopeLight;

        const snow = 0.62 + 0.35 * slopeLight;
        r = rockR * (1 - snowMask) + snow * snowMask;
        g = rockG * (1 - snowMask) + (snow * 0.99) * snowMask;
        b = rockB * (1 - snowMask) + (snow * 1.05) * snowMask;
      } else if (v < shoreline) {
        // Pendio boscoso verde scuro (risponde bene al filtro verde)
        const treeTex = fbm(u * 42.0, v * 36.0, 4);
        const shade = 0.35 + 0.65 * (1 - (v - ridgeNear) / Math.max(0.02, shoreline - ridgeNear));
        r = (0.025 + treeTex * 0.05) * shade;
        g = (0.075 + treeTex * 0.13) * shade;
        b = (0.022 + treeTex * 0.04) * shade;
      } else {
        // Lago alpino con riflesso increspato delle montagne e del cielo
        const mirrorV = Math.max(0, shoreline - (v - shoreline) * 1.6);
        const ripple = (fbm(u * 18.0, v * 90.0, 3) - 0.5) * 0.08;
        const lakeDepth = (v - shoreline) / Math.max(0.02, 1 - shoreline);
        const brightRefl = Math.exp(-Math.pow((u - 0.58 + ripple) / 0.16, 2)) * (1 - lakeDepth * 0.55);

        r = 0.02 + 0.08 * (1 - mirrorV) + brightRefl * 0.34;
        g = 0.05 + 0.12 * (1 - mirrorV) + brightRefl * 0.36;
        b = 0.11 + 0.24 * (1 - mirrorV) + brightRefl * 0.4;
      }

      const idx = (y * width + x) * 3;
      linearRGB[idx] = Math.min(2.0, Math.max(0.002, r));
      linearRGB[idx + 1] = Math.min(2.0, Math.max(0.002, g));
      linearRGB[idx + 2] = Math.min(2.0, Math.max(0.002, b));
    }
  }

  return {
    width,
    height,
    linearRGB,
    metadata: {
      sourceName: 'paesaggio-alpino-demo.linear',
      isRawLinear: true,
      bitDepth: 32,
      orientation: 1,
    },
  };
}

/**
 * Decodifica un file immagine browser (PNG/JPEG/WebP) in LinearImage RGB float32
 * usando il fallback lineare Canvas2D di Fase 0.
 */
export async function loadImageFileToLinear(
  file: File,
  maxDimension = 1600,
): Promise<LinearImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Impossibile decodificare il file "${file.name}".`));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contesto 2D non disponibile per la decodifica dell’immagine.');
    }
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height);
    return rgba8ToLinearImage(data.data, width, height, file.name);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
