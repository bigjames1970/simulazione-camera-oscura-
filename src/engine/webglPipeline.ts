import type { LinearImage } from '../types/pipeline';
import {
  DODGE_BURN_MAX_EV,
  packDodgeBurnMaskToRgba8,
  type DodgeBurnMask,
} from '../core/dodgeBurnMask';
import {
  buildNegativeUniforms,
  packLinearRgbToRgba,
  selectRenderTargetPrecision,
  type ExtensionSupport,
  type NegativePassParams,
  type PipelineCapabilities,
  type TexturePrecision,
} from './negativeUniforms';
import {
  buildEnlargerUniforms,
  type EnlargerPassParams,
} from './enlargerUniforms';
import {
  buildBathUniforms,
  type BathPassParams,
} from './bathUniforms';
import {
  buildSafelightUniforms,
  type SafelightPassParams,
} from './safelightUniforms';
import fullscreenVertSource from '../shaders/fullscreen.vert?raw';
import negativeFragSource from '../shaders/negative.frag?raw';
import enlargerFragSource from '../shaders/enlarger.frag?raw';
import bathFragSource from '../shaders/bath.frag?raw';
import safelightFragSource from '../shaders/safelight.frag?raw';

export {
  buildNegativeUniforms,
  packLinearRgbToRgba,
  selectRenderTargetPrecision,
  type ExtensionSupport,
  type NegativePassParams,
  type NegativeUniforms,
  type PipelineCapabilities,
  type TexturePrecision,
} from './negativeUniforms';

export {
  buildEnlargerUniforms,
  type EnlargerPassParams,
  type EnlargerUniforms,
} from './enlargerUniforms';

export {
  buildBathUniforms,
  toningIdToCode,
  type BathPassParams,
  type BathStage,
  type BathUniforms,
} from './bathUniforms';

export {
  buildSafelightUniforms,
  safelightModeToCode,
  safelightModeToLampColor,
  type SafelightMode,
  type SafelightPassParams,
  type SafelightUniforms,
} from './safelightUniforms';

export interface RenderTarget {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
}

/**
 * Motore WebGL2 multi-pass per Camera Oscura Digitale.
 * Fase 1A: texture lineare sorgente, FBO con fallback precisione e Pass 1 (Negativo).
 */
export class WebGLPipeline {
  private readonly gl: WebGL2RenderingContext;
  private capabilities: PipelineCapabilities;
  private readonly maxPreviewDimension: number;
  private readonly vao: WebGLVertexArrayObject;
  private readonly programs = new Map<string, WebGLProgram>();
  private readonly targets = new Map<string, RenderTarget>();
  private sourceTexture: WebGLTexture | null = null;
  private dodgeBurnTexture: WebGLTexture | null = null;
  private dodgeBurnHasData = false;
  private width = 0;
  private height = 0;

  constructor(canvas: HTMLCanvasElement, options?: { maxPreviewDimension?: number }) {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) {
      throw new Error('WebGL2 non disponibile in questo browser/dispositivo.');
    }
    this.gl = gl;

    const ext: ExtensionSupport = {
      colorBufferFloat: Boolean(gl.getExtension('EXT_color_buffer_float')),
      colorBufferHalfFloat: Boolean(gl.getExtension('EXT_color_buffer_half_float')),
      floatLinear: Boolean(gl.getExtension('OES_texture_float_linear')),
      halfFloatLinear: Boolean(gl.getExtension('OES_texture_half_float_linear')),
    };
    const chosen = selectRenderTargetPrecision(ext);
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

    this.capabilities = { ...ext, ...chosen, maxTextureSize };
    this.maxPreviewDimension = Math.min(options?.maxPreviewDimension ?? 2048, maxTextureSize);

    const vao = gl.createVertexArray();
    if (!vao) {
      throw new Error('Impossibile creare VertexArrayObject WebGL2.');
    }
    this.vao = vao;
    this.registerPass('negative', negativeFragSource);
    this.registerPass('enlarger', enlargerFragSource);
    this.registerPass('bath', bathFragSource);
    this.registerPass('safelight', safelightFragSource);
  }

  public getCapabilities(): PipelineCapabilities {
    return { ...this.capabilities };
  }

  public getDimensions(): { width: number; height: number } {
    return { width: this.width, height: this.height };
  }

  public getContext(): WebGL2RenderingContext {
    return this.gl;
  }

  public getNegativeTexture(): WebGLTexture | null {
    return this.targets.get('negative')?.texture ?? null;
  }

  public getEnlargerTexture(): WebGLTexture | null {
    return this.targets.get('enlarger')?.texture ?? null;
  }

  public getBathTexture(): WebGLTexture | null {
    return this.targets.get('bath')?.texture ?? null;
  }

  public getSafelightTexture(): WebGLTexture | null {
    return this.targets.get('safelight')?.texture ?? null;
  }

  /** Registra e compila un fragment shader GLSL ES 3.00 sul vertex fullscreen condiviso. */
  public registerPass(name: string, fragmentSource: string): WebGLProgram {
    const existing = this.programs.get(name);
    if (existing) {
      this.gl.deleteProgram(existing);
    }
    const program = this.compileProgram(fullscreenVertSource, fragmentSource);
    this.programs.set(name, program);
    return program;
  }

  /** Carica un LinearImage come texture RGB lineare GPU (rispettando maxPreviewDimension). */
  public uploadLinearImage(image: LinearImage): { width: number; height: number } {
    const gl = this.gl;
    const packed = packLinearRgbToRgba(image, this.maxPreviewDimension);
    this.width = packed.width;
    this.height = packed.height;

    if (!this.sourceTexture) {
      const tex = gl.createTexture();
      if (!tex) throw new Error('Impossibile allocare texture sorgente WebGL2.');
      this.sourceTexture = tex;
    }

    const filter = this.capabilities.floatLinear ? gl.LINEAR : gl.NEAREST;
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32F,
      packed.width,
      packed.height,
      0,
      gl.RGBA,
      gl.FLOAT,
      packed.data,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);

    this.ensureRenderTarget('negative', packed.width, packed.height);
    this.ensureRenderTarget('enlarger', packed.width, packed.height);
    this.ensureRenderTarget('bath', packed.width, packed.height);
    this.ensureRenderTarget('safelight', packed.width, packed.height);
    return { width: packed.width, height: packed.height };
  }

  /**
   * Esegue il Pass 1 (Negativo Virtuale) nel framebuffer interno 'negative'.
   * Se renderToCanvas è true, disegna anche l'anteprima da tavolo luminoso sul canvas.
   */
  public renderNegative(
    params: NegativePassParams,
    options?: { renderToCanvas?: boolean },
  ): WebGLTexture {
    if (!this.sourceTexture || this.width === 0 || this.height === 0) {
      throw new Error(
        'Nessuna immagine caricata: chiama uploadLinearImage() prima di renderNegative().',
      );
    }

    const gl = this.gl;
    const program = this.programs.get('negative');
    if (!program) throw new Error('Programma shader "negative" non registrato.');

    const target = this.ensureRenderTarget('negative', this.width, this.height);
    const u = buildNegativeUniforms(params, this.width, this.height);

    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTexture);
    gl.uniform1i(loc('u_sourceTex'), 0);
    gl.uniform1i(loc('u_flipInputY'), 1);
    gl.uniform2f(loc('u_resolution'), u.resolution[0], u.resolution[1]);
    gl.uniform2f(loc('u_texelSize'), u.texelSize[0], u.texelSize[1]);
    gl.uniform3f(loc('u_filterWeights'), u.filterWeights[0], u.filterWeights[1], u.filterWeights[2]);

    const floatUniforms: ReadonlyArray<readonly [string, number]> = [
      ['u_exposureMultiplier', u.exposureMultiplier],
      ['u_baseFog', u.baseFog],
      ['u_toeLength', u.toeLength],
      ['u_effectiveGamma', u.effectiveGamma],
      ['u_shoulderRoll', u.shoulderRoll],
      ['u_dMax', u.dMax],
      ['u_halationRadius', u.halationRadius],
      ['u_halationStrength', u.halationStrength],
      ['u_acutanceBonus', u.acutanceBonus],
      ['u_grainScale', u.grainScale],
      ['u_grainStrength', u.grainStrength],
      ['u_grainDensityBias', u.grainDensityBias],
      ['u_grainSeed', u.grainSeed],
    ];
    for (const [name, value] of floatUniforms) {
      gl.uniform1f(loc(name), value);
    }

    gl.uniform1i(loc('u_previewMode'), 0);
    this.drawFullscreen(target.framebuffer, this.width, this.height);

    if (options?.renderToCanvas) {
      gl.uniform1i(loc('u_previewMode'), 1);
      this.drawFullscreen(null, gl.canvas.width, gl.canvas.height);
    }

    return target.texture;
  }

  /**
   * Carica o aggiorna la texture maschera Dodge & Burn (RGBA8, filtro lineare universale).
   */
  public uploadDodgeBurnMask(
    mask: DodgeBurnMask,
    maxEV: number = DODGE_BURN_MAX_EV,
  ): void {
    const gl = this.gl;
    const packed = packDodgeBurnMaskToRgba8(mask, maxEV);
    if (!this.dodgeBurnTexture) {
      const tex = gl.createTexture();
      if (!tex) throw new Error('Impossibile allocare texture maschera Dodge & Burn.');
      this.dodgeBurnTexture = tex;
    }

    gl.bindTexture(gl.TEXTURE_2D, this.dodgeBurnTexture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      mask.width,
      mask.height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      packed,
    );
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.dodgeBurnHasData = true;
  }

  /** Disattiva la maschera Dodge & Burn finche non viene ricaricata. */
  public clearDodgeBurnMask(): void {
    this.dodgeBurnHasData = false;
  }

  /**
   * Esegue il Pass 2 (Ingranditore / Carta Multigrade) nel framebuffer interno 'enlarger'.
   * Se renderToCanvas è true, disegna anche l'anteprima della stampa sul canvas.
   */
  public renderEnlarger(
    params: EnlargerPassParams,
    options?: { renderToCanvas?: boolean; negativeTexture?: WebGLTexture },
  ): WebGLTexture {
    const inputTex = options?.negativeTexture ?? this.getNegativeTexture();
    if (!inputTex || this.width === 0 || this.height === 0) {
      throw new Error(
        'Nessun negativo disponibile: chiama renderNegative() prima di renderEnlarger().',
      );
    }

    const gl = this.gl;
    const program = this.programs.get('enlarger');
    if (!program) throw new Error('Programma shader "enlarger" non registrato.');

    const target = this.ensureRenderTarget('enlarger', this.width, this.height);
    const useDodgeBurn = Boolean(params.dodgeBurnEnabled && this.dodgeBurnTexture && this.dodgeBurnHasData);
    const u = buildEnlargerUniforms(
      { ...params, dodgeBurnEnabled: useDodgeBurn },
      this.width,
      this.height,
    );

    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);
    gl.uniform1i(loc('u_negativeTex'), 0);
    if (useDodgeBurn && this.dodgeBurnTexture) {
      gl.activeTexture(gl.TEXTURE0 + 1);
      gl.bindTexture(gl.TEXTURE_2D, this.dodgeBurnTexture);
    }
    gl.uniform1i(loc('u_dodgeBurnTex'), 1);
    gl.uniform1i(loc('u_dodgeBurnEnabled'), u.dodgeBurnEnabled);
    gl.uniform1f(loc('u_dodgeBurnMaxEV'), u.dodgeBurnMaxEV);
    gl.uniform2f(loc('u_resolution'), u.resolution[0], u.resolution[1]);
    gl.uniform1f(loc('u_contrast'), u.contrast);
    gl.uniform1f(loc('u_exposureRatio'), u.exposureRatio);
    gl.uniform1f(loc('u_referenceTimeSec'), u.referenceTimeSec);
    gl.uniform1f(loc('u_preFlash'), u.preFlash);
    gl.uniform1i(loc('u_splitGradeEnabled'), u.splitGradeEnabled);
    gl.uniform1f(loc('u_softContrast'), u.softContrast);
    gl.uniform1f(loc('u_hardContrast'), u.hardContrast);
    gl.uniform1f(loc('u_softExposureRatio'), u.softExposureRatio);
    gl.uniform1f(loc('u_hardExposureRatio'), u.hardExposureRatio);
    gl.uniform1i(loc('u_testStripCount'), u.testStripCount);
    gl.uniform1f(loc('u_testStripStepSec'), u.testStripStepSec);
    gl.uniform1f(loc('u_zoom'), u.zoom);
    gl.uniform2f(loc('u_cropCenter'), u.cropCenter[0], u.cropCenter[1]);
    gl.uniform1f(loc('u_lightFalloff'), u.lightFalloff);

    gl.uniform1i(loc('u_previewMode'), 0);
    this.drawFullscreen(target.framebuffer, this.width, this.height);

    if (options?.renderToCanvas) {
      gl.uniform1i(loc('u_previewMode'), 1);
      this.drawFullscreen(null, gl.canvas.width, gl.canvas.height);
    }

    return target.texture;
  }

  /**
   * Esegue il Pass 3 (Bacinella / Emersione chimica e Viraggio) nel framebuffer interno 'bath'.
   * Se renderToCanvas è true, disegna anche l'anteprima della stampa sviluppata sul canvas.
   */
  public renderBath(
    params: BathPassParams,
    options?: { renderToCanvas?: boolean; enlargerTexture?: WebGLTexture },
  ): WebGLTexture {
    const inputTex = options?.enlargerTexture ?? this.getEnlargerTexture();
    if (!inputTex || this.width === 0 || this.height === 0) {
      throw new Error(
        'Nessuna esposizione disponibile: chiama renderEnlarger() prima di renderBath().',
      );
    }

    const gl = this.gl;
    const program = this.programs.get('bath');
    if (!program) throw new Error('Programma shader "bath" non registrato.');

    const target = this.ensureRenderTarget('bath', this.width, this.height);
    const u = buildBathUniforms(params, this.width, this.height);

    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);
    gl.uniform1i(loc('u_enlargerTex'), 0);
    gl.uniform2f(loc('u_resolution'), u.resolution[0], u.resolution[1]);
    gl.uniform1f(loc('u_devSeconds'), u.devSeconds);
    gl.uniform1i(loc('u_isStopped'), u.isStopped);
    gl.uniform1f(loc('u_fixerProgress'), u.fixerProgress);
    gl.uniform1i(loc('u_toningMode'), u.toningMode);
    gl.uniform1f(loc('u_toningStrength'), u.toningStrength);

    gl.uniform1i(loc('u_previewMode'), 0);
    this.drawFullscreen(target.framebuffer, this.width, this.height);

    if (options?.renderToCanvas) {
      gl.uniform1i(loc('u_previewMode'), 1);
      this.drawFullscreen(null, gl.canvas.width, gl.canvas.height);
    }

    return target.texture;
  }

  /**
   * Esegue il Pass 4 (Illuminazione Camera Oscura / Safelight Rossa, Ambra o Luce Bianca)
   * nel framebuffer interno 'safelight'.
   * Se renderToCanvas è true, disegna anche l'anteprima illuminata sul canvas.
   */
  public renderSafelight(
    params: SafelightPassParams = {},
    options?: { renderToCanvas?: boolean; bathTexture?: WebGLTexture },
  ): WebGLTexture {
    const inputTex = options?.bathTexture ?? this.getBathTexture();
    if (!inputTex || this.width === 0 || this.height === 0) {
      throw new Error(
        'Nessuna stampa in bacinella disponibile: chiama renderBath() prima di renderSafelight().',
      );
    }

    const gl = this.gl;
    const program = this.programs.get('safelight');
    if (!program) throw new Error('Programma shader "safelight" non registrato.');

    const target = this.ensureRenderTarget('safelight', this.width, this.height);
    const u = buildSafelightUniforms(params, this.width, this.height);

    const loc = (name: string) => gl.getUniformLocation(program, name);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, inputTex);
    gl.uniform1i(loc('u_bathTex'), 0);
    gl.uniform2f(loc('u_resolution'), u.resolution[0], u.resolution[1]);
    gl.uniform1i(loc('u_safelightMode'), u.safelightMode);
    gl.uniform3f(loc('u_lampColor'), u.lampColor[0], u.lampColor[1], u.lampColor[2]);
    gl.uniform1f(loc('u_intensity'), u.intensity);
    gl.uniform1f(loc('u_vignetteStrength'), u.vignetteStrength);
    gl.uniform2f(loc('u_lampPosition'), u.lampPosition[0], u.lampPosition[1]);
    gl.uniform1f(loc('u_ambientFloor'), u.ambientFloor);
    gl.uniform1f(loc('u_wetSheen'), u.wetSheen);

    gl.uniform1i(loc('u_previewMode'), 0);
    this.drawFullscreen(target.framebuffer, this.width, this.height);

    if (options?.renderToCanvas) {
      gl.uniform1i(loc('u_previewMode'), 1);
      this.drawFullscreen(null, gl.canvas.width, gl.canvas.height);
    }

    return target.texture;
  }

  /** Crea o ridimensiona un RenderTarget FBO riutilizzabile (Pass 1, 2, 3, 4...). */
  public ensureRenderTarget(name: string, width: number, height: number): RenderTarget {
    const existing = this.targets.get(name);
    if (existing && existing.width === width && existing.height === height) {
      return existing;
    }
    if (existing) {
      this.deleteRenderTarget(existing);
    }

    const created = this.allocateRenderTarget(width, height, this.capabilities.precision);
    this.targets.set(name, created);
    return created;
  }

  /** Esegue un triangolo fullscreen sul framebuffer indicato (null = canvas). */
  public drawFullscreen(framebuffer: WebGLFramebuffer | null, width: number, height: number): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, width, height);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  /** Rilascia tutte le risorse GPU allocate. */
  public dispose(): void {
    const gl = this.gl;
    if (this.sourceTexture) {
      gl.deleteTexture(this.sourceTexture);
      this.sourceTexture = null;
    }
    if (this.dodgeBurnTexture) {
      gl.deleteTexture(this.dodgeBurnTexture);
      this.dodgeBurnTexture = null;
      this.dodgeBurnHasData = false;
    }
    for (const target of this.targets.values()) {
      this.deleteRenderTarget(target);
    }
    this.targets.clear();
    for (const program of this.programs.values()) {
      gl.deleteProgram(program);
    }
    this.programs.clear();
    gl.deleteVertexArray(this.vao);
  }

  private allocateRenderTarget(
    width: number,
    height: number,
    precision: TexturePrecision,
  ): RenderTarget {
    const gl = this.gl;
    const texture = gl.createTexture();
    const framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) {
      throw new Error('Impossibile allocare FBO/texture WebGL2.');
    }

    const { internalFormat, type, filter } = this.resolveTargetFormat(precision);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, gl.RGBA, type, null);

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, null);

    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
      if (precision !== 'uint8') {
        const next: TexturePrecision = precision === 'float32' ? 'halfFloat16' : 'uint8';
        return this.allocateRenderTarget(width, height, next);
      }
      throw new Error(`Framebuffer WebGL2 incompleto (status 0x${status.toString(16)}).`);
    }

    if (precision !== this.capabilities.precision) {
      this.capabilities = { ...this.capabilities, precision };
    }
    return { framebuffer, texture, width, height };
  }

  private resolveTargetFormat(precision: TexturePrecision): {
    internalFormat: number;
    type: number;
    filter: number;
  } {
    const gl = this.gl;
    if (precision === 'float32') {
      return {
        internalFormat: gl.RGBA32F,
        type: gl.FLOAT,
        filter: this.capabilities.floatLinear ? gl.LINEAR : gl.NEAREST,
      };
    }
    if (precision === 'halfFloat16') {
      return {
        internalFormat: gl.RGBA16F,
        type: gl.HALF_FLOAT,
        filter: this.capabilities.halfFloatLinear ? gl.LINEAR : gl.NEAREST,
      };
    }
    return { internalFormat: gl.RGBA8, type: gl.UNSIGNED_BYTE, filter: gl.LINEAR };
  }

  private deleteRenderTarget(target: RenderTarget): void {
    this.gl.deleteFramebuffer(target.framebuffer);
    this.gl.deleteTexture(target.texture);
  }

  private compileProgram(vertSrc: string, fragSrc: string): WebGLProgram {
    const gl = this.gl;
    const vs = this.compileShader(gl.VERTEX_SHADER, vertSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fragSrc);
    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      throw new Error('Impossibile creare WebGLProgram.');
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(program) ?? 'errore link sconosciuto';
      gl.deleteProgram(program);
      throw new Error(`Errore link shader WebGL2: ${log}`);
    }
    return program;
  }

  private compileShader(type: number, source: string): WebGLShader {
    const gl = this.gl;
    const shader = gl.createShader(type);
    if (!shader) throw new Error('Impossibile creare WebGLShader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(shader) ?? 'errore compilazione sconosciuto';
      gl.deleteShader(shader);
      throw new Error(`Errore compilazione shader WebGL2: ${log}`);
    }
    return shader;
  }
}
