#version 300 es
precision highp float;

in vec2 v_uv;
out vec4 fragColor;

// Output del Pass 3 (Bacinella): RGB lineare della carta fotografica (emersione + viraggio + fissaggio)
uniform sampler2D u_bathTex;
uniform vec2 u_resolution;

// Parametri Illuminazione Camera Oscura (Safelight)
// u_safelightMode: 0 = white (luce di verifica), 1 = red (Ilford 906), 2 = amber (Kodak OC)
uniform int u_safelightMode;
uniform vec3 u_lampColor;
uniform float u_intensity;
uniform float u_vignetteStrength;
uniform vec2 u_lampPosition;
uniform float u_ambientFloor;
uniform float u_wetSheen;

// 0 = output FBO lineare
// 1 = anteprima su canvas (gamma sRGB)
uniform int u_previewMode;

float computeLampDistance(vec2 uv) {
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 delta = uv - clamp(u_lampPosition, vec2(0.0), vec2(1.0));
  delta.x *= aspect;
  float maxRadius = length(vec2(0.5 * aspect, 0.5));
  return length(delta) / max(0.001, maxRadius);
}

vec3 resolveSpectralReflectance(vec3 paperLinear, int mode) {
  // Sotto safelight monocromatica (rosso/ambra) l'occhio percepisce la riflettanza nella banda della lampada:
  // eventuali viraggi (selenio/seppia) diventano pienamente leggibili solo accendendo la luce bianca di verifica.
  if (mode == 1) {
    float redBand = dot(paperLinear, vec3(0.75, 0.20, 0.05));
    return vec3(redBand);
  }
  if (mode == 2) {
    float amberBand = dot(paperLinear, vec3(0.55, 0.40, 0.05));
    return vec3(amberBand);
  }
  return paperLinear;
}

vec3 applySafelightIllumination(vec3 paperLinear, float normDist) {
  float intensity = clamp(u_intensity, 0.15, 1.5);
  float vignette = clamp(u_vignetteStrength, 0.0, 1.0);
  float ambientFloor = clamp(u_ambientFloor, 0.0, 0.15);
  float wetSheen = clamp(u_wetSheen, 0.0, 1.0);

  float falloff = 1.0 - vignette * smoothstep(0.15, 1.35, normDist * normDist);
  vec3 reflectance = resolveSpectralReflectance(paperLinear, u_safelightMode);

  vec3 direct = reflectance * u_lampColor * falloff * intensity;
  vec3 ambient = u_lampColor * ambientFloor * (0.65 + 0.35 * falloff) * intensity;

  // Riflesso speculare diffuso del liquido in bacinella sotto il cono della lampada
  float sheen = exp(-normDist * normDist * 4.5) * wetSheen * 0.14;
  vec3 wetHighlight = u_lampColor * sheen * intensity;

  return clamp(direct + ambient + wetHighlight, 0.0, 1.0);
}

void main() {
  vec3 paperLinear = clamp(
    texture(u_bathTex, clamp(v_uv, vec2(0.0), vec2(1.0))).rgb,
    0.0,
    1.0
  );
  float normDist = computeLampDistance(v_uv);
  vec3 lit = applySafelightIllumination(paperLinear, normDist);

  if (u_previewMode == 1) {
    vec3 display = pow(clamp(lit, 0.0, 1.0), vec3(1.0 / 2.2));
    fragColor = vec4(display, 1.0);
    return;
  }

  fragColor = vec4(lit, 1.0);
}
