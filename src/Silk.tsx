import { useEffect, useRef, useState, type CSSProperties } from "react";

// A slow, dark satin background. Folds of fabric drift across the screen and a soft light
// follows the cursor (it wanders on its own when there's no pointer). Plain WebGL2, no dependencies.

const PIXEL_BUDGET = 1.6e6;

const VERTEX = `#version 300 es
const vec2 corners[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(corners[gl_VertexID], 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uLight;
uniform vec3 uColor;
uniform float uIntensity;
out vec4 fragColor;

mat2 rot(float a) {
  float c = cos(a);
  float s = sin(a);
  return mat2(c, -s, s, c);
}

// Height of the fabric at a point: a few layered, slowly moving waves.
float height(vec2 p, float t) {
  p = rot(-0.55) * p;
  float w = sin(p.x * 1.6 + t * 0.6 + 1.3 * sin(p.y * 1.0 - t * 0.35));
  w += 0.55 * sin(p.x * 3.3 - p.y * 1.2 + t * 0.8 + 1.8 * sin(p.y * 2.1 + t * 0.25));
  w += 0.22 * sin(p.y * 6.5 + p.x * 2.0 - t * 1.0 + sin(p.x * 4.0 + t * 0.4));
  return w;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / uResolution.y;
  float t = uTime;

  // Surface normal from the height field.
  float d = 0.004;
  float h = height(p, t);
  float hx = height(p + vec2(d, 0.0), t);
  float hy = height(p + vec2(0.0, d), t);
  vec3 n = normalize(vec3(-(hx - h) / d * 0.3, -(hy - h) / d * 0.3, 1.0));

  // One soft light above the fabric.
  vec2 toLight = uLight - p;
  vec3 L = normalize(vec3(toLight, 0.5));
  vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
  float reach = 1.0 / (1.0 + 1.4 * dot(toLight, toLight));

  float diffuse = max(dot(n, L), 0.0);
  float gloss = pow(max(dot(n, H), 0.0), 70.0);
  float sheen = pow(1.0 - max(n.z, 0.0), 1.6);

  vec3 base = vec3(0.010, 0.010, 0.015);
  vec3 col = base + uColor * uIntensity * (0.16 * diffuse * reach + 0.5 * gloss * reach + 0.5 * sheen * (0.35 + 0.65 * reach));

  // Darken toward the corners so text in the middle stays readable.
  float vignette = smoothstep(1.35, 0.25, length(p * vec2(0.85, 1.0)));
  col *= mix(0.45, 1.0, vignette);

  // Fine noise so the dark gradients don't band.
  float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  fragColor = vec4(clamp(col + grain, 0.0, 1.0), 1.0);
}`;

const UNIFORMS = ["uResolution", "uTime", "uLight", "uColor", "uIntensity"] as const;

function parseColor(value: string): [number, number, number] {
  const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!hex) return [0.6, 0.62, 0.7];
  const full = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
  const n = (i: number) => parseInt(full.slice(i, i + 2), 16) / 255;
  return [n(0), n(2), n(4)];
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error(gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function link(gl: WebGL2RenderingContext) {
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = vs && fs ? gl.createProgram() : null;
  if (!vs || !fs || !program) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error(gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    return null;
  }
  const loc = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  for (const name of UNIFORMS) loc[name] = gl.getUniformLocation(program, name);
  return { program, loc };
}

export type SilkProps = {
  /** Tint of the highlights. */
  color?: string;
  /** Overall brightness of the highlights. */
  intensity?: number;
  /** Animation speed multiplier. */
  speed?: number;
  /** Let the light follow the cursor. */
  mouse?: boolean;
  className?: string;
  style?: CSSProperties;
};

export default function Silk({
  color = "#9ea3b5",
  intensity = 1,
  speed = 1,
  mouse = true,
  className,
  style,
}: SilkProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [generation, setGeneration] = useState(0);

  // The render loop reads the latest props from here, so changing them doesn't restart it.
  const props = useRef({ color, intensity, speed, mouse });
  props.current = { color, intensity, speed, mouse };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    });
    const shader = gl ? link(gl) : null;
    if (!gl || !shader) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const vao = gl.createVertexArray();
    const size = { w: 1, h: 1 };
    const pointer = { x: 0, y: 0, inside: false };
    const light = { x: 0.3, y: 0.1 };
    let time = Math.random() * 40;
    let raf = 0;
    let last = 0;
    let visible = true;
    let pageVisible = document.visibilityState !== "hidden";
    let lost = false;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const cssW = Math.max(1, rect.width);
      const cssH = Math.max(1, rect.height);
      // The fabric is soft, so rendering at 1x (or less on huge screens) is plenty.
      // Phones render at 0.6x and get scaled up smoothly: far less GPU work, no visible difference.
      const small = window.matchMedia("(max-width: 700px)").matches ? 0.6 : 1;
      const ratio = Math.min(small, Math.sqrt(PIXEL_BUDGET / (cssW * cssH)));
      const w = Math.max(1, Math.round(cssW * ratio));
      const h = Math.max(1, Math.round(cssH * ratio));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      size.w = cssW;
      size.h = cssH;
    };

    const draw = () => {
      const p = props.current;
      const [r, g, b] = parseColor(p.color);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(shader.program);
      gl.bindVertexArray(vao);
      gl.uniform2f(shader.loc.uResolution, canvas.width, canvas.height);
      gl.uniform1f(shader.loc.uTime, time);
      gl.uniform2f(shader.loc.uLight, light.x, light.y);
      gl.uniform3f(shader.loc.uColor, r, g, b);
      gl.uniform1f(shader.loc.uIntensity, p.intensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const frame = (now: number) => {
      raf = 0;
      if (lost) return;
      const p = props.current;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      time += dt * p.speed * 0.6;

      // The light wanders by itself, and glides to the pointer when there is one.
      let tx = 0.38 * Math.sin(time * 0.31);
      let ty = 0.18 * Math.cos(time * 0.23) + 0.05;
      if (p.mouse && pointer.inside) {
        tx = (pointer.x - size.w / 2) / size.h;
        ty = (size.h / 2 - pointer.y) / size.h;
      }
      const follow = 1 - Math.exp(-dt * (pointer.inside ? 5 : 1.5));
      light.x += (tx - light.x) * follow;
      light.y += (ty - light.y) * follow;

      draw();
      if (visible && pageVisible) raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (raf || lost || !visible || !pageVisible) return;
      if (reduced) {
        draw(); // one still frame, no animation
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const onMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.inside = true;
    };
    const onLeave = () => {
      pointer.inside = false;
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const onRestored = () => setGeneration((g) => g + 1);
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    const resizeObserver = new ResizeObserver(() => {
      resize();
      if (reduced) draw();
      start();
    });
    resizeObserver.observe(container);

    const intersection = new IntersectionObserver((entries) => {
      visible = entries.some((en) => en.isIntersecting);
      start();
    });
    intersection.observe(container);

    const onVisibility = () => {
      pageVisible = document.visibilityState !== "hidden";
      start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    resize();
    start();

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      intersection.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      if (!gl.isContextLost()) {
        gl.deleteVertexArray(vao);
        gl.deleteProgram(shader.program);
      }
    };
  }, [generation]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden", ...style }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{ position: "absolute", inset: 0, display: "block", width: "100%", height: "100%" }}
      />
    </div>
  );
}
