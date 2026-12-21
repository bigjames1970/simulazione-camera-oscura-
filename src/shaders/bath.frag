#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

// Output del Pass 2 (Ingranditore): R = targetPaperLuminance, G = paperExposure
uniform sampler2D u_enlargerTex;
uniform vec2 u_resolution;

// Parametri Bacinella / Emersione chimica (parita con src/core/paperCurves.ts)
uniform float u_devSeconds;
uniform int u_isStopped;
uniform float u_fixerProgress;

// Viraggio chimico: 0 = neutral, 1 = selenium, 2 = sepia
uniform int u_toningMode;
uniform float u_toningStrength;

// 0 = output FBO lineare (input per Pass 4 Safelight)
// 1 = anteprima su canvas (gamma sRGB)
uniform int u_previewMode;

float evaluateBathEmergence(float targetPaperLuminance, float devSeconds) {
  float t = max(0.0, devSeconds);
  // Periodo di induzione: nei primi ~2.5 secondi la carta resta bianca
  float inductionEnd = 2.5;
  if (t <= inductionEnd) {
    return 0.94;
  }

  float progress = (t - inductionEnd) / 57.5;
  float darkness = 1.0 - clamp(targetPaperLuminance, 0.0, 1.0);
  // Le ombre emergono piu rapidamente dei mezzitoni e delle alte luci
  float rate = 0.55 + darkness * 1.65;
  float developed = min(1.0, 1.0 - exp(-progress * 2.55 * rate));

  float outLum = 0.94 - darkness * developed * 0.92;
  if (t > 65.0) {
    outLum -= ((t - 65.0) / 25.0) * 0.14;
  }
  return clamp(outLum, 0.0, 1.0);
}

vec3 applyPaperToning(float luminance, int mode, float strength) {
  float v = clamp(luminance, 0.0, 1.0);
  vec3 neutral = vec3(v);
  vec3 toned = neutral;

  if (mode == 1) {
    // Selenio: freddo/violaceo leggero nelle ombre
    float s = 1.0 - v;
    toned = vec3(
      v * (1.0 - 0.04 * s),
      v * (1.0 - 0.08 * s),
      min(1.0, v * (1.0 + 0.05 * s))
    );
  } else if (mode == 2) {
    // Seppia: caldo
    toned = vec3(
      min(1.0, v * 1.06 + 0.02),
      v * 0.96,
      v * 0.78
    );
  }

  return clamp(mix(neutral, toned, clamp(strength, 0.0, 1.0)), 0.0, 1.0);
}

void main() {
  vec4 enlargerSample = texture(u_enlargerTex, clamp(v_uv, vec2(0.0), vec2(1.0)));
  float targetPaperLuminance = enlargerSample.r;

  float emergedLum = evaluateBathEmergence(targetPaperLuminance, u_devSeconds);
  vec3 color = applyPaperToning(emergedLum, u_toningMode, u_toningStrength);

  // Effetto fissaggio (Fixer): rimuove progressivamente la componente lattiginosa (milkiness).
  // A u_fixerProgress == 1.0 il velo e nullo e resta la parita esatta con paperCurves.ts.
  float unfixed = 1.0 - clamp(u_fixerProgress, 0.0, 1.0);
  if (unfixed > 0.0) {
    vec3 milkyVeil = vec3(0.86, 0.84, 0.78);
    float veilAmount = unfixed * 0.30 * (1.0 - emergedLum * 0.55);
    color = mix(color, milkyVeil, veilAmount);
  }

  if (u_previewMode == 1) {
    vec3 display = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(display, 1.0);
    return;
  }

  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
