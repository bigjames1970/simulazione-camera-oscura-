import { describe, expect, it, vi } from 'vitest';
import type { LinearImage, TankParams } from '../../src/types/pipeline';
import {
  buildNegativeUniforms,
  packLinearRgbToRgba,
  selectRenderTargetPrecision,
  WebGLPipeline,
} from '../../src/engine/webglPipeline';
import { FILM_PROFILES, OPTICAL_FILTER_WEIGHTS } from '../../src/core/filmProfiles';
import { computeTankResponse } from '../../src/core/tankChemistry';
import fullscreenVertSource from '../../src/shaders/fullscreen.vert?raw';
import negativeFragSource from '../../src/shaders/negative.frag?raw';

const STANDARD_TANK: TankParams = {
  developerId: 'd76',
  tempC: 20,
  timeSec: 540,
  agitation: 'standard',
  zoneDevelopment: 'N',
};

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

function createMockWebGL2(options?: {
  extensions?: Record<string, boolean>;
  failFloatFbo?: boolean;
}) {
  const extensions = options?.extensions ?? {
    EXT_color_buffer_float: true,
    OES_texture_float_linear: true,
  };
  let nextId = 1;
  let lastBoundInternalFormat = 0;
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
    FRAMEBUFFER_INCOMPLETE_ATTACHMENT: 0x8cd6,
    TRIANGLES: 0x0004,

    getExtension: vi.fn((name: string) => (extensions[name] ? {} : null)),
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
    texImage2D: vi.fn((_t, _l, internalFormat: number) => {
      lastBoundInternalFormat = internalFormat;
    }),
    createFramebuffer: vi.fn(() => ({ id: nextId++ })),
    deleteFramebuffer: vi.fn(),
    bindFramebuffer: vi.fn((_t, fbo: unknown) => {
      currentFbo = fbo;
    }),
    framebufferTexture2D: vi.fn(),
    checkFramebufferStatus: vi.fn(() => {
      if (options?.failFloatFbo && lastBoundInternalFormat === 0x8814) {
        return 0x8cd6;
      }
      return 0x8cd5;
    }),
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

  return { canvas, gl, uniformCalls, drawCalls };
}

describe('Fase 1A — Motore WebGL2 e Pass 1 Negativo', () => {
  it('seleziona precisione FBO con fallback float32 -> halfFloat16 -> uint8', () => {
    expect(
      selectRenderTargetPrecision({
        colorBufferFloat: true,
        colorBufferHalfFloat: true,
        floatLinear: true,
        halfFloatLinear: true,
      }),
    ).toEqual({ precision: 'float32', linearFilter: true });

    expect(
      selectRenderTargetPrecision({
        colorBufferFloat: false,
        colorBufferHalfFloat: true,
        floatLinear: false,
        halfFloatLinear: true,
      }),
    ).toEqual({ precision: 'halfFloat16', linearFilter: true });

    expect(
      selectRenderTargetPrecision({
        colorBufferFloat: false,
        colorBufferHalfFloat: false,
        floatLinear: false,
        halfFloatLinear: false,
      }),
    ).toEqual({ precision: 'uint8', linearFilter: true });
  });

  it('calcola gli uniform del Pass 1 in parita esatta con core Fase 0', () => {
    const uniforms = buildNegativeUniforms(
      {
        filmId: 'trix400',
        filter: 'red',
        cameraExposureEV: 0.5,
        tank: { ...STANDARD_TANK, developerId: 'rodinal', zoneDevelopment: 'N+1' },
      },
      1600,
      1000,
    );

    const film = FILM_PROFILES.trix400;
    const tank = computeTankResponse(film, {
      ...STANDARD_TANK,
      developerId: 'rodinal',
      zoneDevelopment: 'N+1',
    });

    expect(uniforms.resolution).toEqual([1600, 1000]);
    expect(uniforms.texelSize).toEqual([1 / 1600, 1 / 1000]);
    expect(uniforms.filterWeights).toEqual(OPTICAL_FILTER_WEIGHTS.red);
    expect(uniforms.effectiveGamma).toBeCloseTo(tank.effectiveGamma, 6);
    expect(uniforms.exposureMultiplier).toBeCloseTo(Math.pow(2, 0.5 + tank.shadowShiftEV), 6);
    expect(uniforms.grainStrength).toBeCloseTo(film.grainStrength * tank.grainMultiplier, 6);
    expect(uniforms.acutanceBonus).toBeCloseTo(tank.acutanceBonus, 6);
  });

  it('azzera grana, alazione e acutanza quando disabilitate', () => {
    const uniforms = buildNegativeUniforms(
      {
        filmId: 'delta100',
        filter: 'none',
        cameraExposureEV: 0,
        tank: STANDARD_TANK,
        enableGrain: false,
        enableHalation: false,
        enableAcutance: false,
      },
      640,
      480,
    );

    expect(uniforms.grainStrength).toBe(0);
    expect(uniforms.halationStrength).toBe(0);
    expect(uniforms.halationRadius).toBe(0);
    expect(uniforms.acutanceBonus).toBe(0);
  });

  it('impacchetta RGB lineare in RGBA Float32 e applica downscale Dual-Resolution', () => {
    const small = makeLinearImage(4, 2, [0.2, 0.4, 0.6]);
    const packedSmall = packLinearRgbToRgba(small, 2048);
    expect(packedSmall.width).toBe(4);
    expect(packedSmall.height).toBe(2);
    expect(packedSmall.data.length).toBe(4 * 2 * 4);
    expect(packedSmall.data[0]).toBeCloseTo(0.2, 6);
    expect(packedSmall.data[1]).toBeCloseTo(0.4, 6);
    expect(packedSmall.data[2]).toBeCloseTo(0.6, 6);
    expect(packedSmall.data[3]).toBe(1.0);

    const large = makeLinearImage(100, 50, [0.18, 0.18, 0.18]);
    const downscaled = packLinearRgbToRgba(large, 20);
    expect(downscaled.width).toBe(20);
    expect(downscaled.height).toBe(10);
    expect(downscaled.data[0]).toBeCloseTo(0.18, 5);
    expect(downscaled.data[3]).toBe(1.0);
  });

  it('espone shader GLSL ES 3.00 validi con tutti gli uniform attesi dal Pass 1', () => {
    expect(fullscreenVertSource).toContain('#version 300 es');
    expect(fullscreenVertSource).toContain('gl_VertexID');
    expect(negativeFragSource).toContain('#version 300 es');

    const expectedUniforms = [
      'u_sourceTex',
      'u_resolution',
      'u_texelSize',
      'u_flipInputY',
      'u_filterWeights',
      'u_exposureMultiplier',
      'u_baseFog',
      'u_toeLength',
      'u_effectiveGamma',
      'u_shoulderRoll',
      'u_dMax',
      'u_halationRadius',
      'u_halationStrength',
      'u_acutanceBonus',
      'u_grainScale',
      'u_grainStrength',
      'u_grainDensityBias',
      'u_grainSeed',
      'u_previewMode',
    ];
    for (const name of expectedUniforms) {
      expect(negativeFragSource).toContain(name);
    }
  });

  it('esegue upload, Pass 1 su FBO + anteprima canvas e rilascia risorse su dispose()', () => {
    const { canvas, gl, uniformCalls, drawCalls } = createMockWebGL2();
    const pipeline = new WebGLPipeline(canvas);
    expect(pipeline.getCapabilities().precision).toBe('float32');

    const dims = pipeline.uploadLinearImage(makeLinearImage(64, 32, [0.18, 0.18, 0.18]));
    expect(dims).toEqual({ width: 64, height: 32 });
    expect(pipeline.getNegativeTexture()).not.toBeNull();

    const negTex = pipeline.renderNegative(
      { filmId: 'hp5plus', filter: 'yellow', cameraExposureEV: 0, tank: STANDARD_TANK },
      { renderToCanvas: true },
    );
    expect(negTex).toBe(pipeline.getNegativeTexture());
    expect(drawCalls).toHaveLength(2);
    expect(drawCalls[0].fbo).not.toBeNull();
    expect(drawCalls[0].width).toBe(64);
    expect(drawCalls[1].fbo).toBeNull();
    expect(drawCalls[1].width).toBe(800);

    const previewModes = uniformCalls
      .filter((c) => c.name === 'u_previewMode')
      .map((c) => c.values[0]);
    expect(previewModes).toEqual([0, 1]);

    pipeline.dispose();
    expect(gl.deleteTexture).toHaveBeenCalled();
    expect(gl.deleteFramebuffer).toHaveBeenCalled();
    expect(gl.deleteProgram).toHaveBeenCalled();
    expect(gl.deleteVertexArray).toHaveBeenCalled();
  });

  it('effettua downgrade automatico a halfFloat16 se il framebuffer float32 e incompleto', () => {
    const { canvas } = createMockWebGL2({ failFloatFbo: true });
    const pipeline = new WebGLPipeline(canvas);
    pipeline.uploadLinearImage(makeLinearImage(16, 16, [0.5, 0.5, 0.5]));
    expect(pipeline.getCapabilities().precision).toBe('halfFloat16');
  });
});
