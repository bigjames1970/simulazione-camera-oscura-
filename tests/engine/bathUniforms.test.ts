import { describe, expect, it, vi } from 'vitest';
import type { LinearImage } from '../../src/types/pipeline';
import {
  buildBathUniforms,
  toningIdToCode,
  WebGLPipeline,
} from '../../src/engine/webglPipeline';
import bathFragSource from '../../src/shaders/bath.frag?raw';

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

describe('Fase 1C — Pass 3 Bacinella (buildBathUniforms & bath.frag)', () => {
  it('mappa i viraggi chimici nei codici interi attesi dallo shader', () => {
    expect(toningIdToCode('neutral')).toBe(0);
    expect(toningIdToCode('selenium')).toBe(1);
    expect(toningIdToCode('sepia')).toBe(2);
  });

  it('usa default sicuri con parita paperCurves quando chiamato senza stage', () => {
    const u = buildBathUniforms({ devSeconds: 45 }, 1024, 768);
    expect(u).toEqual({
      resolution: [1024, 768],
      devSeconds: 45,
      isStopped: 0,
      fixerProgress: 1,
      toningMode: 0,
      toningStrength: 1,
    });
  });

  it('deriva correttamente isStopped e fixerProgress dallo stage bacinella', () => {
    expect(buildBathUniforms({ devSeconds: 10, stage: 'developer' }, 100, 100)).toMatchObject({
      isStopped: 0,
      fixerProgress: 0,
    });
    expect(buildBathUniforms({ devSeconds: 60, stage: 'stop' }, 100, 100)).toMatchObject({
      isStopped: 1,
      fixerProgress: 0,
    });
    expect(buildBathUniforms({ devSeconds: 60, stage: 'fixer' }, 100, 100)).toMatchObject({
      isStopped: 1,
      fixerProgress: 0.5,
    });
    expect(buildBathUniforms({ devSeconds: 60, stage: 'washed' }, 100, 100)).toMatchObject({
      isStopped: 1,
      fixerProgress: 1,
    });
  });

  it('applica clamp su dimensioni, devSeconds, fixerProgress e toningStrength', () => {
    const low = buildBathUniforms(
      {
        devSeconds: -12,
        fixerProgress: -0.5,
        toning: 'selenium',
        toningStrength: -2,
        isStopped: true,
      },
      0,
      -5,
    );
    expect(low).toEqual({
      resolution: [1, 1],
      devSeconds: 0,
      isStopped: 1,
      fixerProgress: 0,
      toningMode: 1,
      toningStrength: 0,
    });

    const high = buildBathUniforms(
      {
        devSeconds: Number.NaN,
        fixerProgress: 2.5,
        toning: 'sepia',
        toningStrength: 1.8,
      },
      640.9,
      480.2,
    );
    expect(high).toEqual({
      resolution: [640, 480],
      devSeconds: 0,
      isStopped: 0,
      fixerProgress: 1,
      toningMode: 2,
      toningStrength: 1,
    });
  });

  it('espone shader bath.frag GLSL ES 3.00 valido con tutti gli uniform attesi', () => {
    expect(bathFragSource).toContain('#version 300 es');
    const expectedUniforms = [
      'u_enlargerTex',
      'u_resolution',
      'u_devSeconds',
      'u_isStopped',
      'u_fixerProgress',
      'u_toningMode',
      'u_toningStrength',
      'u_previewMode',
    ];
    for (const name of expectedUniforms) {
      expect(bathFragSource).toContain(name);
    }
    expect(bathFragSource).toContain('evaluateBathEmergence');
    expect(bathFragSource).toContain('applyPaperToning');
  });

  it('esegue Pass 3 su FBO + anteprima canvas e blocca la chiamata senza esposizione', () => {
    const { canvas, uniformCalls, drawCalls } = createMockWebGL2();
    const pipeline = new WebGLPipeline(canvas);

    expect(() => pipeline.renderBath({ devSeconds: 30 })).toThrow(/Nessuna esposizione disponibile/);

    pipeline.uploadLinearImage(makeLinearImage(64, 32, [0.18, 0.18, 0.18]));
    expect(pipeline.getBathTexture()).not.toBeNull();

    const bathTex = pipeline.renderBath(
      {
        devSeconds: 52,
        stage: 'fixer',
        fixerProgress: 0.75,
        toning: 'selenium',
        toningStrength: 0.6,
      },
      { renderToCanvas: true },
    );

    expect(bathTex).toBe(pipeline.getBathTexture());
    expect(drawCalls).toHaveLength(2);
    expect(drawCalls[0].fbo).not.toBeNull();
    expect(drawCalls[0].width).toBe(64);
    expect(drawCalls[1].fbo).toBeNull();
    expect(drawCalls[1].width).toBe(800);

    const previewModes = uniformCalls
      .filter((c) => c.name === 'u_previewMode')
      .map((c) => c.values[0]);
    expect(previewModes).toEqual([0, 1]);

    expect(uniformCalls.find((c) => c.name === 'u_devSeconds')?.values).toEqual([52]);
    expect(uniformCalls.find((c) => c.name === 'u_isStopped')?.values).toEqual([1]);
    expect(uniformCalls.find((c) => c.name === 'u_fixerProgress')?.values).toEqual([0.75]);
    expect(uniformCalls.find((c) => c.name === 'u_toningMode')?.values).toEqual([1]);
    expect(uniformCalls.find((c) => c.name === 'u_toningStrength')?.values).toEqual([0.6]);
  });
});
