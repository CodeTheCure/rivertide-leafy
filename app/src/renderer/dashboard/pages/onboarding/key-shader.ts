/** A row of real keycaps in soft white, under leaf light. Units are CSS px, origin at the centre, y up. */
export const KEY_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uDpr; uniform float uTime; uniform vec3 uPointer;
uniform vec4 uKeys[4]; uniform int uCount; uniform float uPress; uniform float uLevel; uniform float uHover;
out vec4 outColor;
const float R = 30.0;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.6 + noise(p * 2.1 + 7.0) * 0.4; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float cap(vec2 p, vec2 b) {
  float d = -box(p, b, R);
  float t = clamp(d / 40.0, 0.0, 1.0);
  float side = 1.0 - (1.0 - t) * (1.0 - t) * (1.0 - t);
  vec2 q = p / b;
  return side * 21.0 - (1.0 - clamp(dot(q, q) * 0.5, 0.0, 1.0)) * 11.0 * side;
}
void main() {
  vec2 p = (gl_FragCoord.xy - uSize * 0.5) / uDpr;
  float travel = 16.0, lift = travel * (1.0 - uPress) + uHover * 2.0 * (1.0 - uPress);
  vec3 col = vec3(0.0); float alpha = 0.0;
  float glow = 0.0;
  // Shade of leaves moving across everything on the desk.
  float leaves = smoothstep(0.24, 0.72, fbm(p / 74.0 + vec2(uTime * 0.05, -uTime * 0.035)));
  vec3 sun = mix(vec3(0.70, 0.78, 0.62), vec3(1.03, 1.0, 0.92), leaves);
  for (int i = 0; i < uCount; i++) {
    vec2 b = uKeys[i].zw; vec2 c = uKeys[i].xy;
    vec2 q = p - c - vec2(0.0, lift - travel);
    float top = box(q, b, R);
    // Body: the cap swept down to the plate.
    float body = 1e4;
    for (int s = 0; s <= 8; s++) body = min(body, box(q + vec2(0.0, lift * float(s) / 8.0), b, R));
    float ground = box(p - c + vec2(-6.0, travel + 14.0), b - 4.0, R);
    float shadow = smoothstep(38.0 - 14.0 * uPress, -8.0, ground) * 0.62;
    float around = box(p - c + vec2(0.0, travel), b, R);
    glow = max(glow, exp(-max(around, 0.0) / (13.0 + 22.0 * uLevel)) * uPress * smoothstep(54.0, 10.0, around));
    alpha = max(alpha, shadow);
    float inBody = smoothstep(0.7, -0.7, body), inTop = smoothstep(0.7, -0.7, top);
    vec3 side = mix(vec3(0.30, 0.345, 0.27), vec3(0.52, 0.57, 0.46), smoothstep(-b.y - travel, -b.y + 14.0, q.y)) * (0.55 + 0.45 * sun);
    vec2 e = vec2(1.0, 0.0);
    vec2 g = vec2(cap(q + e.xy, b) - cap(q - e.xy, b), cap(q + e.yx, b) - cap(q - e.yx, b)) * 0.5;
    vec3 n = normalize(vec3(-g, 1.35));
    vec2 toward = uPointer.xy - p; 
    vec3 l = normalize(vec3(-0.42, 0.78, 0.95));
    vec3 lp = normalize(vec3(toward / 120.0, 0.9));
    float dif = max(dot(n, l), 0.0);
    float near = exp(-dot(toward, toward) / 15000.0) * uPointer.z;
    float spec = pow(max(dot(n, normalize(l + vec3(0, 0, 1))), 0.0), 60.0) * 0.30 + pow(max(dot(n, normalize(lp + vec3(0, 0, 1))), 0.0), 46.0) * near * 0.30;
    vec3 face = vec3(0.945, 0.955, 0.90) * (0.34 + 0.70 * dif) * sun + spec + near * 0.03;
    face *= 1.0 - 0.14 * uPress;
    face += mix(vec3(0.55, 0.85, 0.35), vec3(1.0, 0.85, 0.45), uLevel) * uPress * smoothstep(-34.0, 0.0, top) * (0.20 + 0.5 * uLevel);
    col = mix(col, side, inBody); col = mix(col, face, inTop);
    alpha = max(alpha, max(inBody, inTop));
    col *= mix(1.0, 1.0, inTop);
    if (max(inBody, inTop) < 0.01) col = mix(col, vec3(0.0), 0.0);
  }
  vec3 light = mix(vec3(0.56, 0.90, 0.36), vec3(1.0, 0.86, 0.42), clamp(uLevel * 1.2, 0.0, 1.0));
  float ga = clamp(glow * (0.42 + 0.58 * uLevel), 0.0, 1.0);
  float solid = 0.0;
  for (int i = 0; i < uCount; i++) {
    vec2 q = p - uKeys[i].xy - vec2(0.0, lift - travel);
    for (int s = 0; s <= 8; s++) solid = max(solid, smoothstep(0.7, -0.7, box(q + vec2(0.0, lift * float(s) / 8.0), uKeys[i].zw, R)));
  }
  col += (hash(gl_FragCoord.xy) - 0.5) / 70.0 * solid;
  outColor = vec4(col * solid + light * ga * (1.0 - solid), max(alpha * mix(1.0, 1.0, solid), ga * 0.85 * (1.0 - solid)));
}`;
