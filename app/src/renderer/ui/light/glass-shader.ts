/** Glass bar with a satin button in it. Units are CSS px, origin at the centre, y up. */
export const GLASS_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uDpr; uniform vec2 uBar; uniform float uRadius;
uniform float uTime; uniform float uLevel; uniform float uMode; uniform vec3 uPointer; uniform float uPaper;
out vec4 outColor;

float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
float circ(float t) { t = clamp(t, 0.0, 1.0); return sqrt(1.0 - (1.0 - t) * (1.0 - t)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float barDist(vec2 p) {
  if (uBar.x < 1.0) return 1e4;
  vec2 q = abs(p) - uBar + uBar.y; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uBar.y;
}
float listening() { return clamp(1.0 - abs(uMode - 1.0), 0.0, 1.0); }
float busy() { return clamp(uMode - 1.0, 0.0, 1.0); }
float dropDist(vec2 p) {
  vec2 lean = uPointer.xy * 0.035 * uPointer.z; lean = clamp(lean, vec2(-2.5), vec2(2.5));
  p -= lean;
  float a = atan(p.y, p.x), l = listening();
  float wob = sin(a * 3.0 + uTime * 1.3) * 0.35 + sin(a * 2.0 - uTime * 0.9) * 0.45;
  wob += l * uLevel * (sin(a * 5.0 + uTime * 6.0) * 1.5 + sin(a * 3.0 - uTime * 4.4) * 1.6);
  return length(p) - uRadius - wob - l * uLevel * 2.6;
}
float heightAt(vec2 p) {
  float drop = circ(-dropDist(p) / uRadius) * uRadius * 0.92;
  float ring = sin(length(p) * 0.62 - uTime * 9.0) * listening() * uLevel * 0.7;
  drop += ring * step(0.0, -dropDist(p));
  float bar = circ(-barDist(p) / 13.0) * 9.0;
  return smax(bar, drop, 6.0);
}
// The room the glass reflects: a bright four-pane window high on the left, leaves below.
vec3 room(vec3 r, float warm) {
  vec3 ground = mix(vec3(0.015, 0.05, 0.03), vec3(0.10, 0.24, 0.10), smoothstep(-0.9, 0.6, r.y));
  ground += vec3(0.16, 0.30, 0.10) * noise(r.xy * 3.0 + uTime * 0.15) * 0.5;
  return ground + mix(vec3(0.9, 1.0, 0.82), vec3(1.0, 0.86, 0.55), warm) * pow(max(r.y, 0.0), 3.0) * 0.5;
}
void main() {
  vec2 p = (gl_FragCoord.xy - uSize * 0.5) / uDpr;
  float dBar = barDist(p), dDrop = dropDist(p);
  float d = smin(dBar, dDrop, 9.0);
  float inside = smoothstep(0.6, -0.6, d);
  float inDrop = smoothstep(1.0, -1.0, dDrop);
  float l = listening(), b = busy();

  vec2 e = vec2(0.7, 0.0);
  vec2 g = vec2(heightAt(p + e.xy) - heightAt(p - e.xy), heightAt(p + e.yx) - heightAt(p - e.yx)) / 1.4;
  vec3 n = normalize(vec3(-g, 1.0));
  float fres = pow(1.0 - n.z, 2.2);
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);

  // Bar: smoked glass, mostly clear in the middle and bright at the rim.
  vec3 smoke = mix(vec3(0.045, 0.062, 0.052), vec3(0.97, 0.985, 0.96), uPaper);
  vec3 barCol = smoke + room(r, 0.0) * mix(0.55, 0.12, uPaper);
  float barA = mix(0.80, 0.86, uPaper);
  // The drop throws green light onto the glass beside it.
  float spill = exp(-max(dDrop, 0.0) / (13.0 + 12.0 * uLevel * l));
  vec3 leaf = mix(vec3(0.50, 0.86, 0.38), vec3(0.93, 0.82, 0.36), l * (0.30 + 0.45 * uLevel));
  leaf = mix(leaf, vec3(0.55, 0.62, 0.56), b * 0.75);
  barCol += leaf * spill * 0.34;

  // Button: satin in its own colour, lit softly from the upper left. Nothing is reflected in it.
  vec2 q = p / uRadius;
  float lamp = smoothstep(-0.45, 1.0, dot(n, normalize(vec3(-0.42, 0.72, 0.68))));
  vec3 satin = mix(leaf, vec3(dot(leaf, vec3(0.333))), 0.12) * 0.94;
  vec3 dropCol = mix(satin * satin * 0.42, satin, lamp) * (1.0 + 0.14 * uLevel * l);
  float turn = uTime * 3.2; float orbit = exp(-pow(length(q - vec2(cos(turn), sin(turn)) * 0.72) / 0.34, 2.0));
  dropCol += vec3(0.80, 1.0, 0.72) * orbit * b * 0.5;

  vec3 col = mix(barCol, dropCol, inDrop);
  float alpha = mix(barA, 0.985, inDrop);

  // Rim light: strongest up and left, a second one opposite, with a hair of colour split.
  vec2 rimDir = normalize(-g + 1e-4);
  float band = exp(-pow((d + 1.1) / 0.95, 2.0));
  float key = pow(max(dot(rimDir, normalize(vec2(-0.55, 0.85))), 0.0), 1.6);
  float back = pow(max(dot(rimDir, normalize(vec2(0.6, -0.8))), 0.0), 3.0);
  float near = exp(-pow(length(p - uPointer.xy) / 30.0, 2.0)) * uPointer.z;
  vec3 split = vec3(1.0) + 0.16 * vec3(sin(p.x * 0.10), 0.2, -sin(p.x * 0.10));
  col += split * band * (0.16 + key * 0.80 + back * 0.42 + near * 0.95) * mix(1.0, 0.35, uPaper) * (1.0 - inDrop * 0.88);
  float seam = exp(-pow((dDrop - 0.4) / 0.9, 2.0)) * step(d, -0.5) * step(1.0, uBar.x);
  col += vec3(0.80, 1.0, 0.70) * seam * (0.08 + 0.16 * key + near * 0.2);
  col += vec3(0.80, 1.0, 0.74) * near * 0.10 * (1.0 - inDrop) + vec3(1.0) * fres * 0.05;

  // Outside: contact shadow, plus the drop's glow while it listens.
  float shadow = pow(smoothstep(17.0, 0.0, smin(barDist(p + vec2(0.0, 5.0)), dropDist(p + vec2(0.0, 5.0)), 9.0)), 1.8) * mix(0.36, 0.18, uPaper);
  float halo = exp(-max(d, 0.0) / (5.0 + 8.0 * uLevel)) * l * (0.20 + 0.55 * uLevel) * smoothstep(uRadius + 21.0, uRadius + 4.0, length(p));
  vec3 outside = leaf * halo;
  float outA = max(shadow, halo * 0.8);
  float grain = (hash(gl_FragCoord.xy) - 0.5) / 90.0;
  vec4 body = vec4((clamp(col, 0.0, 1.0) + grain) * alpha, alpha);
  outColor = mix(vec4(outside, outA), body, inside);
}`;
