#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_sourceTex;
uniform vec2 u_resolution;
uniform vec2 u_texelSize;
uniform int u_flipInputY;

// Filtro ottico spettrale e compensazione esposizione (EV + shadowShiftEV)
uniform vec3 u_filterWeights;
uniform float u_exposureMultiplier;

// Curva caratteristica H&D (identica a src/core/filmProfiles.ts)
uniform float u_baseFog;
uniform float u_toeLength;
uniform float u_effectiveGamma;
uniform float u_shoulderRoll;
uniform float u_dMax;

// Effetti fisici pellicola & rivelatore (Tank)
uniform float u_halationRadius;
uniform float u_halationStrength;
uniform float u_acutanceBonus;
uniform float u_grainScale;
uniform float u_grainStrength;
uniform float u_grainDensityBias;
uniform float u_grainSeed;

// 0 = output FBO densita ottica (R = density, G = normalizedDensity)
// 1 = anteprima tavolo luminoso (negativo invertito per ispezione visiva)
uniform int u_previewMode;

const float INV_LN10 = 0.4342944819032518;
const float MIDDLE_GREY = 0.18;

vec2 sourceUv(vec2 uv) {
  return u_flipInputY == 1 ? vec2(uv.x, 1.0 - uv.y) : uv;
}

float sampleSpectralLuminance(vec2 uv) {
  vec3 rgb = texture(u_sourceTex, clamp(sourceUv(uv), vec2(0.0), vec2(1.0))).rgb;
  return max(0.0, dot(rgb, u_filterWeights));
}

float evaluateHD(float exposure) {
  float safeExp = max(1e-5, exposure);
  float logE = log(safeExp / MIDDLE_GREY) * INV_LN10;
  float k = max(0.25, u_effectiveGamma) * 1.45;
  float shift = (u_toeLength - 0.12) * 0.4;
  float sigmoid = 1.0 / (1.0 + exp(-k * (logE - shift)));
  float shouldered = pow(sigmoid, 2.0 - u_shoulderRoll);
  return u_baseFog + shouldered * (u_dMax - u_baseFog);
}

// Alazione (halation): diffusione luminosa delle alte luci attraverso la base pellicola
float computeHalation(vec2 uv) {
  if (u_halationStrength <= 1e-4 || u_halationRadius <= 1e-4) {
    return 0.0;
  }

  vec2 stepOuter = u_texelSize * u_halationRadius;
  vec2 stepInner = stepOuter * 0.5;
  const float threshold = 0.65;
  float accum = 0.0;

  // 4 campioni interni cardinali + 4 esterni diagonali (bilancio qualita/60fps)
  accum += max(0.0, sampleSpectralLuminance(uv + vec2( stepInner.x, 0.0)) - threshold) * 1.5;
  accum += max(0.0, sampleSpectralLuminance(uv + vec2(-stepInner.x, 0.0)) - threshold) * 1.5;
  accum += max(0.0, sampleSpectralLuminance(uv + vec2(0.0,  stepInner.y)) - threshold) * 1.5;
  accum += max(0.0, sampleSpectralLuminance(uv + vec2(0.0, -stepInner.y)) - threshold) * 1.5;

  accum += max(0.0, sampleSpectralLuminance(uv + vec2( stepOuter.x,  stepOuter.y)) - threshold);
  accum += max(0.0, sampleSpectralLuminance(uv + vec2(-stepOuter.x,  stepOuter.y)) - threshold);
  accum += max(0.0, sampleSpectralLuminance(uv + vec2( stepOuter.x, -stepOuter.y)) - threshold);
  accum += max(0.0, sampleSpectralLuminance(uv + vec2(-stepOuter.x, -stepOuter.y)) - threshold);

  return (accum / 10.0) * u_halationStrength;
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);

  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));

  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Grana stocastica dipendente dalla densita (picco sui mezzitoni)
float computeFilmGrain(vec2 uv, float normDensity) {
  if (u_grainStrength <= 1e-4) {
    return 0.0;
  }

  float scale = max(0.25, u_grainScale);
  vec2 p = (uv * u_resolution) / scale + vec2(u_grainSeed * 17.31, u_grainSeed * 43.17);

  // Due ottave per simulare agglomerati organici di alogenuro d'argento
  float n1 = valueNoise(p);
  float n2 = valueNoise(p * 2.13 + vec2(13.7, 7.3));
  float centered = ((n1 * 0.65 + n2 * 0.35) - 0.5) * 2.0;

  float distFromBias = abs(normDensity - u_grainDensityBias);
  float midtoneEnvelope = clamp(1.0 - distFromBias * 1.4, 0.15, 1.0);
  float shadowTaper = smoothstep(0.0, 0.08, normDensity);

  return centered * u_grainStrength * midtoneEnvelope * shadowTaper;
}

void main() {
  float lum = sampleSpectralLuminance(v_uv);
  float halation = computeHalation(v_uv);
  float exposure = (lum + halation) * u_exposureMultiplier;
  float density = evaluateHD(exposure);

  // Effetto adiacenza / acutanza del rivelatore (micro-contrasto sui bordi)
  if (u_acutanceBonus > 1e-4) {
    float dL = evaluateHD(sampleSpectralLuminance(v_uv - vec2(u_texelSize.x, 0.0)) * u_exposureMultiplier);
    float dR = evaluateHD(sampleSpectralLuminance(v_uv + vec2(u_texelSize.x, 0.0)) * u_exposureMultiplier);
    float dD = evaluateHD(sampleSpectralLuminance(v_uv - vec2(0.0, u_texelSize.y)) * u_exposureMultiplier);
    float dU = evaluateHD(sampleSpectralLuminance(v_uv + vec2(0.0, u_texelSize.y)) * u_exposureMultiplier);
    float avgNeighbor = 0.25 * (dL + dR + dD + dU);
    density = clamp(density + (density - avgNeighbor) * u_acutanceBonus * 0.35, u_baseFog, u_dMax);
  }

  float span = max(1e-4, u_dMax - u_baseFog);
  float normDensity = clamp((density - u_baseFog) / span, 0.0, 1.0);
  density = clamp(density + computeFilmGrain(v_uv, normDensity), u_baseFog, u_dMax);
  normDensity = clamp((density - u_baseFog) / span, 0.0, 1.0);

  if (u_previewMode == 1) {
    // Visualizzazione negativo su tavolo luminoso: densita alta = meno luce trasmessa
    float transmittance = clamp(1.0 - density, 0.0, 1.0);
    float display = pow(transmittance, 1.0 / 2.2);
    vec3 filmBaseTint = vec3(0.95, 0.96, 1.0);
    fragColor = vec4(filmBaseTint * display, 1.0);
    return;
  }

  fragColor = vec4(density, normDensity, 0.0, 1.0);
}
