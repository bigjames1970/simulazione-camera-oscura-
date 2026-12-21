import { describe, expect, it, vi } from 'vitest';
import type { LinearImage } from '../../src/types/pipeline';
import {
  buildSafelightUniforms,
  safelightModeToCode,
  safelightModeToLampColor,
  WebGLPipeline,
} from '../../src/engine/webglPipeline';
import safelightFragSource from '../../src/shaders/safelight.frag?raw';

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

describe('Fase 1D — Pass 4 Safelight (buildSafelightUniforms & safelight.frag)', () => {
  it('mappa le modalita safelight nei codici interi e negli spettri RGB attesi', () => {
    expect(safelightModeToCode('white')).toBe(0);
    expect(safelightModeToCode('red')).toBe(1);
    expect(safelightModeToCode('amber')).toBe(2);

    const white = safelightModeToLampColor('white');
    const red = safelightModeToLampColor('red');
    const amber = safelightModeToLampColor('amber');

    expect(white).toEqual([1, 1, 1]);
    expect(red[0]).toBeGreaterThan(0.7);
    expect(red[1]).toBeLessThan(0.05);
    expect(red[2]).toBeLessThan(0.02);

    expect(amber[0]).toBeGreaterThan(amber[1]);
    expect(amber[1]).toBeGreaterThan(red[1] * 5);
    expect(amber[2]).toBeLessThan(0.05);
  });

  it('usa default coerenti per safelight rossa/ambra e passaggio neutro in luce bianca', () => {
    const redDefault = buildSafelightUniforms({}, 1024, 768);
    expect(redDefault).toEqual({
      resolution: [1024, 768],
      safelightMode: 1,
      lampColor: safelightModeToLampColor('red'),
      intensity: 1,
      vignetteStrength: 0.45,
      lampPosition: [0.5, 0.5],
      ambientFloor: 0.025,
      wetSheen: 0,
    });

    const whiteDefault = buildSafelightUniforms({ mode: 'white' }, 1024, 768);
    expect(whiteDefault).toEqual({
      resolution: [1024, 768],
      safelightMode: 0,
      lampColor: [1, 1, 1],
      intensity: 1,
      vignetteStrength: 0,
      lampPosition: [0.5, 0.5],
      ambientFloor: 0,
      wetSheen: 0,
    });
  });

  it('applica clamp e fallback sicuri su dimensioni, intensita, vignetta, posizione, ambient e wetSheen', () => {
    const low = buildSafelightUniforms(
      {
        mode: 'amber',
        intensity: -5,
        vignetteStrength: -0.3,
        lampPosition: [-1, -2],
        ambientFloor: -0.5,
        wetSheen: -1,
      },
      0,
      -10,
    );
    expect(low).toEqual({
      resolution: [1, 1],
      safelightMode: 2,
      lampColor: safelightModeToLampColor('amber'),
      intensity: 0.15,
      vignetteStrength: 0,
      lampPosition: [0, 0],
      ambientFloor: 0,
      wetSheen: 0,
    });

    const highAndNan = buildSafelightUniforms(
      {
        mode: 'red',
        intensity: Number.NaN,
        vignetteStrength: 2.5,
        lampPosition: [1.8, Number.NaN],
        ambientFloor: 0.9,
        wetSheen: 4.2,
      },
      Number.NaN,
      480.7,
    );
    expect(highAndNan).toEqual({
      resolution: [1, 480],
      safelightMode: 1,
      lampColor: safelightModeToLampColor('red'),
      intensity: 1,
      vignetteStrength: 1,
      lampPosition: [1, 0.5],
      ambientFloor: 0.15,
      wetSheen: 1,
    });
  });

  it('espone shader safelight.frag GLSL ES 3.00 valido con tutti gli uniform e le funzioni attese', () => {
    expect(safelightFragSource).toContain('#version 300 es');
    const expectedUniforms = [
      'u_bathTex',
      'u_resolution',
      'u_safelightMode',
      'u_lampColor',
      'u_intensity',
      'u_vignetteStrength',
      'u_lampPosition',
      'u_ambientFloor',
      'u_wetSheen',
      'u_previewMode',
    ];
    for (const name of expectedUniforms) {
      expect(safelightFragSource).toContain(name);
    }
    expect(safelightFragSource).toContain('computeLampDistance');
    expect(safelightFragSource).toContain('resolveSpectralReflectance');
    expect(safelightFragSource).toContain('applySafelightIllumination');
  });

  it('esegue Pass 4 su FBO + anteprima canvas e blocca la chiamata senza stampa in bacinella', () => {
    const { canvas, uniformCalls, drawCalls } = createMockWebGL2();
    const pipeline = new WebGLPipeline(canvas);

    expect(() => pipeline.renderSafelight({ mode: 'red' })).toThrow(
      /Nessuna stampa in bacinella disponibile/,
    );

    pipeline.uploadLinearImage(makeLinearImage(64, 32, [0.18, 0.18, 0.18]));
    expect(pipeline.getSafelightTexture()).not.toBeNull();

    const safelightTex = pipeline.renderSafelight(
      {
        mode: 'amber',
        intensity: 1.15,
        vignetteStrength: 0.35,
        lampPosition: [0.45, 0.6],
        ambientFloor: 0.03,
        wetSheen: 0.5,
      },
      { renderToCanvas: true },
    );

    expect(safelightTex).toBe(pipeline.getSafelightTexture());
    expect(drawCalls).toHaveLength(2);
    expect(drawCalls[0].fbo).not.toBeNull();
    expect(drawCalls[0].width).toBe(64);
    expect(drawCalls[1].fbo).toBeNull();
    expect(drawCalls[1].width).toBe(800);

    const previewModes = uniformCalls
      .filter((c) => c.name === 'u_previewMode')
      .map((c) => c.values[0]);
    expect(previewModes).toEqual([0, 1]);

    expect(uniformCalls.find((c) => c.name === 'u_safelightMode')?.values).toEqual([2]);
    expect(uniformCalls.find((c) => c.name === 'u_lampColor')?.values).toEqual(
      Array.from(safelightModeToLampColor('amber')),
    );
    expect(uniformCalls.find((c) => c.name === 'u_intensity')?.values).toEqual([1.15]);
    expect(uniformCalls.find((c) => c.name === 'u_vignetteStrength')?.values).toEqual([0.35]);
    expect(uniformCalls.find((c) => c.name === 'u_lampPosition')?.values).toEqual([0.45, 0.6]);
    expect(uniformCalls.find((c) => c.name === 'u_ambientFloor')?.values).toEqual([0.03]);
    expect(uniformCalls.find((c) => c.name === 'u_wetSheen')?.values).toEqual([0.5]);
  });

  it('supporta la catena completa a 4 pass (negative -> enlarger -> bath -> safelight)', () => {
    const { canvas, drawCalls } = createMockWebGL2();
    const pipeline = new WebGLPipeline(canvas);
    pipeline.uploadLinearImage(makeLinearImage(32, 32, [0.22, 0.22, 0.22]));

    const negTex = pipeline.renderNegative({
      filmId: 'trix400',
      filter: 'yellow',
      cameraExposureEV: 0,
      tank: {
        developerId: 'd76',
        tempC: 20,
        timeSec: 510,
        agitation: 'standard',
        zoneDevelopment: 'N',
      },
    });
    const enlTex = pipeline.renderEnlarger(
      { enlarger: { grade: 2.5, exposureTimeSec: 12 } },
      { negativeTexture: negTex },
    );
    const bathTex = pipeline.renderBath(
      { devSeconds: 60, stage: 'washed', toning: 'selenium' },
      { enlargerTexture: enlTex },
    );
    const safeTex = pipeline.renderSafelight(
      { mode: 'red', wetSheen: 0.2 },
      { bathTexture: bathTex, renderToCanvas: true },
    );

    expect(safeTex).toBe(pipeline.getSafelightTexture());
    // 1 draw per FBO per i 4 pass + 1 draw finale sul canvas
    expect(drawCalls).toHaveLength(5);
    expect(drawCalls[4].fbo).toBeNull();
  });
});
