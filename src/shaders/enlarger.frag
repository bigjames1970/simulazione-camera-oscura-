#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

// Output del Pass 1 (Negativo Virtuale): R = densita ottica, G = densita normalizzata
uniform sampler2D u_negativeTex;
uniform vec2 u_resolution;

// Parametri Ingranditore & Carta Multigrade (parita con src/core/paperCurves.ts)
uniform float u_contrast;
uniform float u_exposureRatio;
uniform float u_referenceTimeSec;
uniform float u_preFlash;

// Split-Grade (doppia esposizione morbida + dura)
uniform int u_splitGradeEnabled;
uniform float u_softContrast;
uniform float u_hardContrast;
uniform float u_softExposureRatio;
uniform float u_hardExposureRatio;

// Dodge & Burn gestuale (RGBA8, byte 128 = 0.0 EV, riga 0 = bordo superiore)
uniform sampler2D u_dodgeBurnTex;
uniform int u_dodgeBurnEnabled;
uniform float u_dodgeBurnMaxEV;

// Ingranditore: altezza testa (zoom), centro di ritaglio e legge inverso del quadrato
uniform float u_zoom;
uniform vec2 u_cropCenter;
uniform float u_lightFalloff;

// Provino scalare (Test Strip): 0 = stampa normale, 2..9 = bande di esposizione cumulative
uniform int u_testStripCount;
uniform float u_testStripStepSec;

// 0 = output FBO stampa latente (R = targetPaperLuminance, G = paperExposure)
// 1 = anteprima su canvas (gamma sRGB)
uniform int u_previewMode;

float resolveDodgeBurnFactor(vec2 uv) {
  if (u_dodgeBurnEnabled != 1) {
    return 1.0;
  }
  vec2 maskUv = vec2(clamp(uv.x, 0.0, 1.0), 1.0 - clamp(uv.y, 0.0, 1.0));
  float encoded = texture(u_dodgeBurnTex, maskUv).r;
  float ev = ((encoded * 255.0) - 128.0) / 127.0 * u_dodgeBurnMaxEV;
  return pow(2.0, clamp(ev, -u_dodgeBurnMaxEV, u_dodgeBurnMaxEV));
}

float resolveExposureRatio(vec2 uv) {
  if (u_testStripCount < 2) {
    return u_exposureRatio;
  }
  float stripIndex = floor(clamp(uv.x, 0.0, 0.999999) * float(u_testStripCount));
  float stripTimeSec = (stripIndex + 1.0) * u_testStripStepSec;
  return max(0.05, stripTimeSec / max(0.05, u_referenceTimeSec));
}

float evaluatePaperDensity(float paperExposure, float contrast) {
  float c = clamp(paperExposure, 1e-4, 1.0 - 1e-4);
  return clamp(1.0 / (1.0 + pow(c / (1.0 - c), -contrast)), 0.0, 1.0);
}

void main() {
  float safeZoom = max(1.0, u_zoom);
  vec2 negUv = clamp(u_cropCenter + (v_uv - vec2(0.5)) / safeZoom, vec2(0.0), vec2(1.0));
  float negativeDensity = texture(u_negativeTex, negUv).r;
  float transmitted = max(0.0, 1.0 - negativeDensity);
  float lightFactor = resolveDodgeBurnFactor(v_uv) * max(0.01, u_lightFalloff);
  float paperExposure;
  float paperLuminance;

  if (u_splitGradeEnabled == 1) {
    float stripScale = 1.0;
    if (u_testStripCount >= 2) {
      float stripIndex = floor(clamp(v_uv.x, 0.0, 0.999999) * float(u_testStripCount));
      float stripTimeSec = (stripIndex + 1.0) * u_testStripStepSec;
      float totalSplitTime = max(0.05, (u_softExposureRatio + u_hardExposureRatio) * u_referenceTimeSec);
      stripScale = max(0.05, stripTimeSec / totalSplitTime);
    }

    float softExp = clamp(transmitted * u_softExposureRatio * stripScale * lightFactor + u_preFlash, 0.0, 1.0);
    float hardExp = clamp(transmitted * u_hardExposureRatio * stripScale * lightFactor, 0.0, 1.0);

    float dSoft = softExp > 0.0 ? evaluatePaperDensity(softExp, u_softContrast) : 0.0;
    float dHard = hardExp > 0.0 ? evaluatePaperDensity(hardExp, u_hardContrast) : 0.0;
    float combinedDensity = 1.0 - (1.0 - dSoft) * (1.0 - dHard);
    paperExposure = clamp(max(softExp, hardExp), 0.0, 1.0);
    paperLuminance = clamp(1.0 - combinedDensity, 0.0, 1.0);
  } else {
    float ratio = resolveExposureRatio(v_uv) * lightFactor;
    paperExposure = clamp(transmitted * ratio + u_preFlash, 0.0, 1.0);
    float paperLight = evaluatePaperDensity(paperExposure, u_contrast);
    paperLuminance = clamp(1.0 - paperLight, 0.0, 1.0);
  }

  if (u_previewMode == 1) {
    float display = pow(paperLuminance, 1.0 / 2.2);
    // Sottile linea di separazione visiva tra le strisce del provino scalare
    if (u_testStripCount >= 2) {
      float f = fract(v_uv.x * float(u_testStripCount));
      float pxWidth = float(u_testStripCount) / max(1.0, u_resolution.x);
      if (f < pxWidth || f > 1.0 - pxWidth) {
        display *= 0.85;
      }
    }
    fragColor = vec4(vec3(display), 1.0);
    return;
  }

  fragColor = vec4(paperLuminance, paperExposure, 0.0, 1.0);
}
