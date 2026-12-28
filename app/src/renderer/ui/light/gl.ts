/** Small WebGL2 helper shared by the glass and light effects. Returns null where WebGL is missing. */
const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export interface Painter {
  readonly gl: WebGL2RenderingContext;
  readonly uniform: (name: string) => WebGLUniformLocation | null;
  readonly draw: () => void;
  readonly dispose: () => void;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.warn('Leafy effect shader did not compile', gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

export function createPainter(canvas: HTMLCanvasElement, fragment: string): Painter | null {
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  } catch {
    return null;
  }
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const context = gl;
  const cache = new Map<string, WebGLUniformLocation | null>();
  return {
    gl: context,
    uniform: (name) => {
      if (!cache.has(name)) cache.set(name, context.getUniformLocation(program, name));
      return cache.get(name) ?? null;
    },
    draw: () => {
      context.viewport(0, 0, canvas.width, canvas.height);
      context.drawArrays(context.TRIANGLES, 0, 3);
    },
    dispose: () => {
      context.deleteProgram(program);
      context.deleteShader(vs);
      context.deleteShader(fs);
    },
  };
}
