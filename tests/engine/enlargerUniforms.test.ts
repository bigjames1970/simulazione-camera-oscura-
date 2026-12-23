import { describe, expect, it, vi } from 'vitest';
import type { LinearImage } from '../../src/types/pipeline';
import { gradeToContrast } from '../../src/core/paperCurves';
import { buildEnlargerUniforms, WebGLPipeline } from '../../src/engine/webglPipeline';
import enlargerFragSource from '../../src/shaders/enlarger.frag?raw';

function makeLinearImage(width: number, height: number, rgb: [number, number, number]): LinearImage {
  const linearRGB = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    linearRGB[i * 3] = rgb[0];
    linearRGB[i * 3 + 1] = rgb[1];
    linearRGB[i * 3 + 2] = rgb[2];
  }
  return {
    width,
    height,
    linearRGB,
    metadata: { sourceName: 'synthetic.raw', isRawLinear: true, bitDepth: 16 },
  };
}

function createMockWebGL2() {
  let nextId = 1;
  const uniformCalls: Array<{ name: string; values: number[] }> = [];
  const drawCalls: Array<{ fbo: unknown; width: number; height: number }> = [];
  let currentFbo: unknown = null;
  let currentViewport: [number, number] = [0, 0];

  const gl = {
    canvas: { width: 800, height: 600 },
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    MAX_TEXTURE_SIZE: 0x0d33,
    TEXTURE_2D: 0x0de1,
    TEXTURE0: 0x84c0,
    TEXTURE_WRAP_S: 0x2802,
    TEXTURE_WRAP_T: 0x2803,
    TEXTURE_MIN_FILTER: 0x2801,
    TEXTURE_MAG_FILTER: 0x2800,
    CLAMP_TO_EDGE: 0x812f,
    LINEAR: 0x2601,
    NEAREST: 0x2600,
    UNPACK_ALIGNMENT: 0x0cf5,
    RGBA: 0x1908,
    RGBA32F: 0x8814,
    RGBA16F: 0x881a,
    RGBA8: 0x8058,
    FLOAT: 0x1406,
    HALF_FLOAT: 0x140b,
    UNSIGNED_BYTE: 0x1401,
    FRAMEBUFFER: 0x8d40,
    COLOR_ATTACHMENT0: 0x8ce0,
    FRAMEBUFFER_COMPLETE: 0x8cd5,
    TRIANGLES: 0x0004,

    getExtension: vi.fn((name: string) =>
      name === 'EXT_color_buffer_float' || name === 'OES_texture_float_linear' ? {} : null,
    ),
    getParameter: vi.fn((param: number) => (param === 0x0d33 ? 4096 : 0)),
    createVertexArray: vi.fn(() => ({ id: nextId++ })),
    deleteVertexArray: vi.fn(),
    bindVertexArray: vi.fn(),
    createShader: vi.fn(() => ({ id: nextId++ })),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: vi.fn(() => ''),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({ id: nextId++ })),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn(() => ''),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    createTexture: vi.fn(() => ({ id: nextId++ })),
    deleteTexture: vi.fn(),
    activeTexture: vi.fn(),
    bindTexture: vi.fn(),
    texParameteri: vi.fn(),
    pixelStorei: vi.fn(),
    texImage2D: vi.fn(),
    createFramebuffer: vi.fn(() => ({ id: nextId++ })),
    deleteFramebuffer: vi.fn(),
    bindFramebuffer: vi.fn((_t, fbo: unknown) => {
      currentFbo = fbo;
    }),
    framebufferTexture2D: vi.fn(),
    checkFramebufferStatus: vi.fn(() => 0x8cd5),
    viewport: vi.fn((_x, _y, w: number, h: number) => {
      currentViewport = [w, h];
    }),
    drawArrays: vi.fn(() => {
      drawCalls.push({ fbo: currentFbo, width: currentViewport[0], height: currentViewport[1] });
    }),
    getUniformLocation: vi.fn((_p, name: string) => ({ name })),
    uniform1i: vi.fn((loc: { name: string }, v: number) =>
      uniformCalls.push({ name: loc.name, values: [v] }),
    ),
    uniform1f: vi.fn((loc: { name: string }, v: number) =>
      uniformCalls.push({ name: loc.name, values: [v] }),
    ),
    uniform2f: vi.fn((loc: { name: string }, a: number, b: number) =>
      uniformCalls.push({ name: loc.name, values: [a, b] }),
    ),
    uniform3f: vi.fn((loc: { name: string }, a: number, b: number, c: number) =>
      uniformCalls.push({ name: loc.name, values: [a, b, c] }),
    ),
  };

  const canvas = {
    width: 800,
    height: 600,
    getContext: vi.fn(() => gl),
  } as unknown as HTMLCanvasElement;

  return { canvas, uniformCalls, drawCalls };
}

describe('Fase 1B — Pass 2 Ingranditore (buildEnlargerUniforms & enlarger.frag)', () => {
  it('calcola contrasto, exposureRatio e default in parita esatta con paperCurves.ts', () => {
    const u = buildEnlargerUniforms(
      { enlarger: { grade: 2.5, exposureTimeSec: 18 } },
      1200,
      800,
    );

    expect(u.resolution).toEqual([1200, 800]);
    expect(u.contrast).toBeCloseTo(gradeToContrast(2.5), 6);
    expect(u.referenceTimeSec).toBe(12);
    expect(u.exposureRatio).toBeCloseTo(18 / 12, 6);
    expect(u.preFlash).toBe(0);
    expect(u.testStripCount).toBe(0);
    expect(u.testStripStepSec).toBe(4);
  });

  it('applica clamp su grado, exposureRatio, preFlash, dimensioni e referenceTimeSec', () => {
    const low = buildEnlargerUniforms(
      {
        enlarger: { grade: -2, exposureTimeSec: 0, referenceTimeSec: 0, preFlash: -0.5 },
        testStripCount: 1,
        testStripStepSec: 0.1,
      },
      0,
      -10,
    );
    expect(low.resolution).toEqual([1, 1]);
    expect(low.contrast).toBeCloseTo(gradeToContrast(0), 6);
    expect(low.referenceTimeSec).toBe(0.05);
    expect(low.exposureRatio).toBe(0.05);
    expect(low.preFlash).toBe(0);
    expect(low.testStripCount).toBe(0);
    expect(low.testStripStepSec).toBe(0.5);

    const high = buildEnlargerUniforms(
      {
        enlarger: { grade: 8, exposureTimeSec: 36, referenceTimeSec: 12, preFlash: 0.4 },
        testStripCount: 14,
        testStripStepSec: 5.5,
      },
      640.9,
      480.2,
    );
    expect(high.resolution).toEqual([640, 480]);
    expect(high.contrast).toBeCloseTo(gradeToContrast(5), 6);
    expect(high.exposureRatio).toBeCloseTo(3, 6);
    expect(high.preFlash).toBe(0.15);
    expect(high.testStripCount).toBe(9);
    expect(high.testStripStepSec).toBe(5.5);
  });

  it('espone shader enlarger.frag GLSL ES 3.00 valido con tutti gli uniform attesi', () => {
    expect(enlargerFragSource).toContain('#version 300 es');
    const expectedUniforms = [
      'u_negativeTex',
      'u_resolution',
      'u_contrast',
      'u_exposureRatio',
      'u_referenceTimeSec',
      'u_preFlash',
      'u_splitGradeEnabled',
      'u_softContrast',
      'u_hardContrast',
      'u_softExposureRatio',
      'u_hardExposureRatio',
      'u_dodgeBurnTex',
      'u_dodgeBurnEnabled',
      'u_dodgeBurnMaxEV',
      'u_zoom',
      'u_cropCenter',
      'u_lightFalloff',
      'u_testStripCount',
      'u_testStripStepSec',
      'u_previewMode',
    ];
    for (const name of expectedUniforms) {
      expect(enlargerFragSource).toContain(name);
    }
  });

  it('calcola correttamente gli uniform Split-Grade', () => {
    const u = buildEnlargerUniforms(
      {
        enlarger: {
          grade: 2.5,
          exposureTimeSec: 12,
          referenceTimeSec: 10,
          splitGrade: {
            enabled: true,
            softGrade: 0.5,
            softTimeSec: 8,
            hardGrade: 4.5,
            hardTimeSec: 5,
          },
        },
      },
      1024,
      768,
    );
    expect(u.splitGradeEnabled).toBe(1);
    expect(u.softContrast).toBeCloseTo(gradeToContrast(0.5), 6);
    expect(u.hardContrast).toBeCloseTo(gradeToContrast(4.5), 6);
    expect(u.softExposureRatio).toBeCloseTo(0.8, 6);
    expect(u.hardExposureRatio).toBeCloseTo(0.5, 6);
  });

  it('esegue Pass 2 su FBO + anteprima canvas e blocca la chiamata senza negativo', () => {
    const { canvas, uniformCalls, drawCalls } = createMockWebGL2();
    const pipeline = new WebGLPipeline(canvas);

    expect(() =>
      pipeline.renderEnlarger({ enlarger: { grade: 2, exposureTimeSec: 12 } }),
    ).toThrow(/Nessun negativo disponibile/);

    pipeline.uploadLinearImage(makeLinearImage(64, 32, [0.18, 0.18, 0.18]));
    expect(pipeline.getEnlargerTexture()).not.toBeNull();

    const printTex = pipeline.renderEnlarger(
      {
        enlarger: {
          grade: 3,
          exposureTimeSec: 16,
          preFlash: 0.05,
          splitGrade: { enabled: true, softGrade: 0, softTimeSec: 9, hardGrade: 5, hardTimeSec: 3 },
        },
        testStripCount: 5,
        testStripStepSec: 4,
      },
      { renderToCanvas: true },
    );

    expect(printTex).toBe(pipeline.getEnlargerTexture());
    expect(drawCalls).toHaveLength(2);
    expect(drawCalls[0].fbo).not.toBeNull();
    expect(drawCalls[0].width).toBe(64);
    expect(drawCalls[1].fbo).toBeNull();
    expect(drawCalls[1].width).toBe(800);

    const previewModes = uniformCalls
      .filter((c) => c.name === 'u_previewMode')
      .map((c) => c.values[0]);
    expect(previewModes).toEqual([0, 1]);

    const stripCount = uniformCalls.find((c) => c.name === 'u_testStripCount');
    expect(stripCount?.values).toEqual([5]);

    const splitEnabled = uniformCalls.find((c) => c.name === 'u_splitGradeEnabled');
    expect(splitEnabled?.values).toEqual([1]);
  });

  it('carica e disattiva la maschera Dodge & Burn aggiornando u_dodgeBurnEnabled', async () => {
    const { createDodgeBurnMask } = await import('../../src/core/dodgeBurnMask');
    const { canvas, uniformCalls } = createMockWebGL2();
    const pipeline = new WebGLPipeline(canvas);
    pipeline.uploadLinearImage(makeLinearImage(32, 32, [0.2, 0.2, 0.2]));

    // Senza maschera caricata, u_dodgeBurnEnabled resta 0 anche se richiesto
    pipeline.renderEnlarger({
      enlarger: { grade: 2, exposureTimeSec: 12 },
      dodgeBurnEnabled: true,
    });
    const beforeUpload = uniformCalls.filter((c) => c.name === 'u_dodgeBurnEnabled');
    expect(beforeUpload[beforeUpload.length - 1]?.values).toEqual([0]);

    // Dopo uploadDodgeBurnMask, u_dodgeBurnEnabled passa a 1
    pipeline.uploadDodgeBurnMask(createDodgeBurnMask(16, 16));
    pipeline.renderEnlarger({
      enlarger: { grade: 2, exposureTimeSec: 12 },
      dodgeBurnEnabled: true,
    });
    const afterUpload = uniformCalls.filter((c) => c.name === 'u_dodgeBurnEnabled');
    expect(afterUpload[afterUpload.length - 1]?.values).toEqual([1]);

    // Dopo clearDodgeBurnMask, torna a 0
    pipeline.clearDodgeBurnMask();
    pipeline.renderEnlarger({
      enlarger: { grade: 2, exposureTimeSec: 12 },
      dodgeBurnEnabled: true,
    });
    const afterClear = uniformCalls.filter((c) => c.name === 'u_dodgeBurnEnabled');
    expect(afterClear[afterClear.length - 1]?.values).toEqual([0]);
  });
});
