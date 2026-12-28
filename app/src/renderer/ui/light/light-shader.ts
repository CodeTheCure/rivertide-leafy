/**
 * Sunlight through moving leaves, as a slow photograph would catch it: long streaks of gold and green.
 * With `uLetters` it also draws the Leafy lettering as dew, bending the light behind it.
 */
export const LIGHT_FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uSize; uniform float uTime; uniform vec2 uPointer; uniform float uReveal;
uniform float uQuiet; uniform float uDawn;
uniform sampler2D uMask; uniform float uLetters; uniform vec4 uBox;
out vec4 outColor;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }

vec3 ramp(float t) {
  vec3 c = mix(vec3(0.012, 0.035, 0.022), vec3(0.03, 0.17, 0.085), smoothstep(0.0, 0.26, t));
  c = mix(c, vec3(0.22, 0.56, 0.17), smoothstep(0.20, 0.50, t));
  c = mix(c, vec3(0.80, 0.86, 0.30), smoothstep(0.46, 0.72, t));
  c = mix(c, vec3(1.0, 0.80, 0.40), smoothstep(0.66, 0.86, t));
  return mix(c, vec3(1.0, 0.965, 0.84), smoothstep(0.84, 1.05, t));
}
vec3 light(vec2 p) {
  float t = uTime * 0.075;
  p += uPointer * 0.05;
  float c = cos(0.52), s = sin(0.52);
  vec2 q = mat2(c, -s, s, c) * p;
  q.y += 0.16 * sin(q.x * 0.9 + t * 2.0) + 0.10 * (fbm(vec2(q.x * 0.7 - t, 3.0)) - 0.5);
  float broad = fbm(vec2(q.x * 0.35 - t * 1.4, q.y * 1.7 + t * 0.25));
  float fine = fbm(vec2(q.x * 0.55 - t * 2.4, q.y * 9.0));
  float hair = fbm(vec2(q.x * 0.9 - t * 4.0, q.y * 34.0));
  float lane = exp(-pow((q.y - 0.10) / 0.42, 2.0)) + 0.55 * exp(-pow((q.y + 0.62) / 0.20, 2.0)) + 0.35 * exp(-pow((q.y - 0.95) / 0.25, 2.0));
  float leaf = smoothstep(0.30, 0.62, fbm(p * 2.1 + vec2(t * 1.2, -t * 0.7)));
  float v = lane * (0.30 + broad * 0.95) * (0.50 + fine * 0.95) * (0.72 + hair * 0.56);
  v *= mix(0.46, 1.10, leaf);
  v = mix(v, v * 0.62 + uDawn * 0.24 * lane, uQuiet);
  return ramp(clamp(v * (0.86 + 0.22 * uDawn), 0.0, 1.1));
}
void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - uSize * 0.5) / uSize.y * 2.0;
  vec3 col = light(p) * mix(0.75, 1.0, uReveal);

  if (uLetters > 0.5) {
    vec2 uv = (frag - uBox.xy) / uBox.zw; uv.y = 1.0 - uv.y;
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      vec2 px = 1.0 / vec2(textureSize(uMask, 0));
      vec4 m = texture(uMask, uv);
      float cut = m.r - 0.5;
      float aa = max(fwidth(cut), 1e-4);
      float shape = smoothstep(-aa, aa, cut);
      vec2 k = px * 2.0;
      vec2 g = vec2(texture(uMask, uv + vec2(k.x, 0)).g - texture(uMask, uv - vec2(k.x, 0)).g,
                    texture(uMask, uv - vec2(0, k.y)).g - texture(uMask, uv + vec2(0, k.y)).g);
      vec3 n = normalize(vec3(-g * 5.0, 1.0));
      float wipe = smoothstep(0.0, 0.35, uReveal * 1.35 - uv.x);
      shape *= wipe;
      // Dew bends what is behind it, and the bend differs a little for each colour.
      vec3 seen;
      seen.r = light(p * 0.92 - n.xy * 0.62).r;
      seen.g = light(p * 0.92 - n.xy * 0.58).g;
      seen.b = light(p * 0.92 - n.xy * 0.54).b;
      vec3 l1 = normalize(vec3(-0.5 + uPointer.x * 0.5, 0.75 + uPointer.y * 0.3, 0.55));
      float spec = pow(max(dot(n, normalize(l1 + vec3(0, 0, 1))), 0.0), 38.0);
      float rim = (1.0 - n.z);
      // Bright, flat faces; the light only bends at the edges, the way it does in a thick sheet of glass.
      float edgeLit = smoothstep(0.02, 0.55, rim);
      vec3 face = vec3(0.985, 0.995, 0.955) + (seen - 0.45) * 0.10;
      vec3 body = mix(face, seen * 1.25 + vec3(0.06, 0.12, 0.05), edgeLit * 0.86);
      body += spec * 0.9 * edgeLit + edgeLit * smoothstep(0.1, 0.8, n.y) * 0.55;
      float shade = texture(uMask, uv - vec2(0.004, 0.022)).g * (1.0 - shape) * wipe;
      col *= 1.0 - 0.62 * shade;
      col = mix(col, body, shape);
    }
  }
  float edge = smoothstep(1.9, 0.5, length(p * vec2(0.62, 0.86)));
  col *= mix(0.55, 1.0, edge);
  col += (hash(frag + fract(uTime)) - 0.5) * 0.034;
  outColor = vec4(col, 1.0);
}`;
