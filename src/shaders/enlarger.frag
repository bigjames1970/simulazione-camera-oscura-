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

// Provino scalare (Test Strip): 0 = stampa normale, 2..9 = bande di esposizione cumulative
uniform int u_testStripCount;
uniform float u_testStripStepSec;

// 0 = output FBO stampa latente (R = targetPaperLuminance, G = paperExposure)
// 1 = anteprima su canvas (gamma sRGB)
uniform int u_previewMode;

float resolveExposureRatio(vec2 uv) {
  if (u_testStripCount < 2) {
    return u_exposureRatio;
  }
  float stripIndex = floor(clamp(uv.x, 0.0, 0.999999) * float(u_testStripCount));
  float stripTimeSec = (stripIndex + 1.0) * u_testStripStepSec;
  return max(0.05, stripTimeSec / max(0.05, u_referenceTimeSec));
}

float printThroughEnlarger(float negativeDensity, float ratio) {
  // Luce trasmessa dal negativo: zone dense lasciano passare poca luce -> piu chiare in stampa
  float transmitted = max(0.0, 1.0 - negativeDensity);
  float paperExposure = clamp(transmitted * ratio + u_preFlash, 0.0, 1.0);

  // Curva sigmoide della carta Multigrade attorno al punto medio 0.5
  float c = clamp(paperExposure, 1e-4, 1.0 - 1e-4);
  float paperLight = 1.0 / (1.0 + pow(c / (1.0 - c), -u_contrast));
  return clamp(1.0 - paperLight, 0.0, 1.0);
}

void main() {
  float negativeDensity = texture(u_negativeTex, clamp(v_uv, vec2(0.0), vec2(1.0))).r;
  float ratio = resolveExposureRatio(v_uv);
  float transmitted = max(0.0, 1.0 - negativeDensity);
  float paperExposure = clamp(transmitted * ratio + u_preFlash, 0.0, 1.0);
  float paperLuminance = printThroughEnlarger(negativeDensity, ratio);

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
