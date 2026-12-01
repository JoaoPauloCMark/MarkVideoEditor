'use strict';
/*
 * Efeitos e transições na GPU (WebGL) — shaders próprios.
 *  - FX.transition(tipo, A, B, progresso, direção, W, H) → canvas com a mistura de dois quadros
 *  - FX.effect(tipo, quadro, W, H, {t, dur, k, bp})      → canvas com o efeito aplicado
 * Se o WebGL não estiver disponível, as funções retornam null e o motor usa versões 2D simples.
 */

const EFFECTS = [
  { id: 'fadein', name: 'Fade do preto', cat: 'Fades', layer: 'top', dur: 1, pt: 0.45 },
  { id: 'fadeout', name: 'Fade para preto', cat: 'Fades', layer: 'top', dur: 1, pt: 0.55 },
  { id: 'fromwhite', name: 'Fade do branco', cat: 'Fades', layer: 'top', dur: 1, pt: 0.45 },
  { id: 'towhite', name: 'Fade para branco', cat: 'Fades', layer: 'top', dur: 1, pt: 0.55 },
  { id: 'flash', name: 'Flash', cat: 'Luz e ritmo', layer: 'top', dur: 2, beat: true, pt: 0.02 },
  { id: 'zoompulse', name: 'Zoom no ritmo', cat: 'Luz e ritmo', layer: 'video', dur: 3, beat: true, pt: 0.02 },
  { id: 'lightleak', name: 'Luz quente', cat: 'Luz e ritmo', layer: 'video', dur: 3, pt: 1 },
  { id: 'shake', name: 'Tremor', cat: 'Câmera', layer: 'video', dur: 2, pt: 0.3 },
  { id: 'blur', name: 'Desfoque', cat: 'Câmera', layer: 'video', dur: 2, pt: 0.5 },
  { id: 'vignette', name: 'Foco central', cat: 'Câmera', layer: 'video', dur: 3, pt: 0.5 },
  { id: 'glitch', name: 'Glitch', cat: 'Digital', layer: 'video', dur: 2, pt: 0.36 },
  { id: 'rgb', name: 'Separação RGB', cat: 'Digital', layer: 'video', dur: 2, pt: 0.5 },
  { id: 'pixelate', name: 'Pixelizar', cat: 'Digital', layer: 'video', dur: 2, pt: 0.5 },
  { id: 'neon', name: 'Contorno neon', cat: 'Digital', layer: 'video', dur: 2, pt: 0.5 },
  { id: 'vhs', name: 'VHS', cat: 'Retrô', layer: 'video', dur: 3, pt: 0.7 },
  { id: 'film', name: 'Filme antigo', cat: 'Retrô', layer: 'video', dur: 3, pt: 0.4 },
  { id: 'letterbox', name: 'Cinema', cat: 'Estilo', layer: 'top', dur: 4, pt: 1.5 },
  { id: 'mirror', name: 'Espelho', cat: 'Estilo', layer: 'video', dur: 2, pt: 0.5 },
  { id: 'kaleido', name: 'Caleidoscópio', cat: 'Estilo', layer: 'video', dur: 2, pt: 0.5 },
];
const EFFECT_MAP = Object.fromEntries(EFFECTS.map(e => [e.id, e]));

const FX_HEADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 uv;
uniform sampler2D A;
uniform sampler2D B;
uniform float p;
uniform float t;
uniform float dur;
uniform float k;
uniform float bp;
uniform vec2 res;
uniform vec2 dir;
const float PI = 3.14159265;
float rnd(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }
float ease(float x) { return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0; }
vec2 mirror(vec2 q) { return 1.0 - abs(1.0 - mod(q, 2.0)); }
vec4 ta(vec2 q) { return texture2D(A, clamp(q, 0.0, 1.0)); }
vec4 tb(vec2 q) { return texture2D(B, clamp(q, 0.0, 1.0)); }
bool inside(vec2 q) { return q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0; }
vec2 zoomAt(vec2 q, float s) { return (q - 0.5) / s + 0.5; }
vec2 rotAt(vec2 q, float a) {
  vec2 d = q - 0.5; d.x *= res.x / res.y;
  float s = sin(a), c = cos(a);
  d = vec2(d.x * c - d.y * s, d.x * s + d.y * c);
  d.x *= res.y / res.x;
  return d + 0.5;
}
vec4 diskA(vec2 q, float r) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float rad = sqrt((fi + 0.5) / 16.0) * r;
    float th = fi * 2.39996;
    acc += texture2D(A, clamp(q + vec2(cos(th), sin(th)) * rad / res, 0.0, 1.0));
  }
  return acc / 16.0;
}
vec4 diskB(vec2 q, float r) {
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    float rad = sqrt((fi + 0.5) / 16.0) * r;
    float th = fi * 2.39996;
    acc += texture2D(B, clamp(q + vec2(cos(th), sin(th)) * rad / res, 0.0, 1.0));
  }
  return acc / 16.0;
}
float nz(float x) { return fract(sin(x * 91.17) * 47453.5) * 2.0 - 1.0; }
float snoise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(nz(i), nz(i + 1.0), f); }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
`;

/* ---------- Transições (A = clipe que sai, B = clipe que entra, p = progresso 0..1) ---------- */
const FX_TRANSITION_SHADERS = {
  fade: `void main() { gl_FragColor = mix(ta(uv), tb(uv), ease(p)); }`,

  black: `void main() {
    vec4 a = ta(uv), b = tb(uv), z = vec4(0.0, 0.0, 0.0, 1.0);
    gl_FragColor = p < 0.5 ? mix(a, z, smoothstep(0.0, 0.45, p)) : mix(z, b, smoothstep(0.55, 1.0, p));
  }`,

  white: `void main() {
    vec4 a = ta(uv), b = tb(uv), z = vec4(1.0);
    gl_FragColor = p < 0.5 ? mix(a, z, smoothstep(0.0, 0.45, p)) : mix(z, b, smoothstep(0.55, 1.0, p));
  }`,

  blur: `void main() {
    float r = sin(p * PI) * 46.0 * (res.y / 1080.0) + 0.001;
    gl_FragColor = mix(diskA(uv, r), diskB(uv, r), smoothstep(0.25, 0.75, p));
  }`,

  zoom: `void main() {
    float e = ease(p), bl = sin(p * PI) * 0.2, m = smoothstep(0.4, 0.6, p);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 12; i++) {
      float f = float(i) / 11.0;
      float sa = mix(1.0, 2.6, e) * (1.0 + bl * f);
      float sb = mix(0.55, 1.0, e) * (1.0 + bl * f);
      acc += mix(texture2D(A, mirror(zoomAt(uv, sa))), texture2D(B, mirror(zoomAt(uv, sb))), m);
    }
    gl_FragColor = acc / 12.0;
  }`,

  zoomout: `void main() {
    float e = ease(p), bl = sin(p * PI) * 0.18, m = smoothstep(0.4, 0.6, p);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 12; i++) {
      float f = float(i) / 11.0;
      float sa = mix(1.0, 0.45, e) * (1.0 - bl * f);
      float sb = mix(1.9, 1.0, e) * (1.0 - bl * f);
      acc += mix(texture2D(A, mirror(zoomAt(uv, sa))), texture2D(B, mirror(zoomAt(uv, sb))), m);
    }
    gl_FragColor = acc / 12.0;
  }`,

  spin: `void main() {
    float e = ease(p), s = sin(p * PI), z = 1.0 + 0.5 * s, m = smoothstep(0.42, 0.58, p);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 10; i++) {
      float f = float(i) / 9.0;
      float ang = (e - f * 0.12 * s) * 2.0 * PI;
      vec2 q = mirror(rotAt(zoomAt(uv, z), ang));
      acc += mix(texture2D(A, q), texture2D(B, q), m);
    }
    gl_FragColor = acc / 10.0;
  }`,

  slide: `void main() {
    float e = ease(p), bl = 0.06 * sin(p * PI);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 8; i++) {
      float ee = e + (float(i) / 7.0 - 0.5) * bl;
      vec2 qa = uv - dir * ee, qb = uv - dir * (ee - 1.0);
      acc += inside(qa) ? texture2D(A, qa) : tb(qb);
    }
    gl_FragColor = acc / 8.0;
  }`,

  whip: `void main() {
    float e = smoothstep(0.0, 1.0, smoothstep(0.0, 1.0, p));
    float bl = 0.5 * pow(sin(p * PI), 2.0);
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 16; i++) {
      float ee = e + (float(i) / 15.0 - 0.5) * bl;
      vec2 qa = uv - dir * ee, qb = uv - dir * (ee - 1.0);
      acc += inside(qa) ? texture2D(A, qa) : tb(qb);
    }
    gl_FragColor = acc / 16.0;
  }`,

  cover: `void main() {
    float e = ease(p);
    vec2 qb = uv - dir * (e - 1.0);
    if (inside(qb)) { gl_FragColor = texture2D(B, qb); return; }
    vec2 d2 = max(-qb, qb - 1.0);
    float d = max(d2.x, d2.y);
    float sh = mix(0.45, 1.0, smoothstep(0.0, 0.06, d));
    gl_FragColor = vec4(ta(uv).rgb * sh * (1.0 - 0.25 * e), 1.0);
  }`,

  wipe: `void main() {
    float e = ease(p), f = 0.12;
    float c = dir.x < -0.5 ? 1.0 - uv.x : (dir.x > 0.5 ? uv.x : (dir.y < -0.5 ? 1.0 - uv.y : uv.y));
    float th = e * (1.0 + f);
    gl_FragColor = mix(ta(uv), tb(uv), 1.0 - smoothstep(th - f, th, c));
  }`,

  circle: `void main() {
    float e = ease(p);
    vec2 d = uv - 0.5; d.x *= res.x / res.y;
    float maxR = length(vec2(0.5 * res.x / res.y, 0.5)) + 0.08;
    float r = e * maxR;
    gl_FragColor = mix(ta(uv), tb(uv), 1.0 - smoothstep(r - 0.06, r, length(d)));
  }`,

  flash: `void main() {
    vec4 a = ta(uv), b = tb(uv);
    float up = smoothstep(0.0, 0.5, p);
    float dn = 1.0 - pow(1.0 - smoothstep(0.5, 1.0, p), 3.0);
    vec3 ca = mix(min(a.rgb * (1.0 + 3.0 * up * up), 1.0), vec3(1.0), up * up);
    vec3 cb = mix(vec3(1.0), b.rgb, dn);
    gl_FragColor = vec4(p < 0.5 ? ca : cb, 1.0);
  }`,

  glitch: `void main() {
    float s = sin(p * PI);
    float row = floor(uv.y * 28.0), tick = floor(p * 24.0);
    float on = step(0.45, rnd(vec2(row * 1.3, tick)));
    float shift = (rnd(vec2(row, tick * 2.1)) - 0.5) * 0.22 * s * on;
    vec2 q = vec2(uv.x + shift, uv.y);
    float sw = step(0.5, p + (rnd(vec2(row, 7.0)) - 0.5) * 0.5 * s);
    float ca = 0.018 * s;
    vec3 a = vec3(ta(q + vec2(ca, 0.0)).r, ta(q).g, ta(q - vec2(ca, 0.0)).b);
    vec3 b = vec3(tb(q + vec2(ca, 0.0)).r, tb(q).g, tb(q - vec2(ca, 0.0)).b);
    vec3 c = mix(a, b, sw) + (rnd(uv * res + tick) - 0.5) * 0.18 * s;
    gl_FragColor = vec4(c, 1.0);
  }`,

  pixel: `void main() {
    float s = sin(p * PI);
    float bs = max(1.0, s * s * 72.0 * (res.y / 1080.0));
    vec2 cell = bs / res;
    vec2 q = (floor(uv / cell) + 0.5) * cell;
    gl_FragColor = mix(ta(q), tb(q), smoothstep(0.45, 0.55, p));
  }`,

  dissolve: `void main() {
    float n = rnd(floor(uv * res / (3.0 * res.y / 1080.0 + 1.0)));
    gl_FragColor = mix(ta(uv), tb(uv), smoothstep(n - 0.08, n + 0.08, p * 1.16 - 0.08));
  }`,
};

/* ---------- Efeitos (A = quadro atual, t = tempo local, dur = duração, k = intensidade, bp = pulso da batida ou -1) ---------- */
const FX_EFFECT_SHADERS = {
  fadein: `void main() { gl_FragColor = vec4(ta(uv).rgb * smoothstep(0.0, dur, t), 1.0); }`,
  fadeout: `void main() { gl_FragColor = vec4(ta(uv).rgb * (1.0 - smoothstep(0.0, dur, t)), 1.0); }`,
  fromwhite: `void main() { gl_FragColor = vec4(mix(vec3(1.0), ta(uv).rgb, smoothstep(0.0, dur, t)), 1.0); }`,
  towhite: `void main() { gl_FragColor = vec4(mix(ta(uv).rgb, vec3(1.0), smoothstep(0.0, dur, t)), 1.0); }`,

  flash: `void main() {
    vec3 c = ta(uv).rgb;
    float per = mix(1.2, 0.4, k);
    float ph = bp >= 0.0 ? bp : exp(-mod(t, per) * 9.0);
    float f = ph * (0.5 + 0.45 * k);
    c = mix(min(c * (1.0 + 2.0 * f), 1.0), vec3(1.0), f * 0.7);
    gl_FragColor = vec4(c, 1.0);
  }`,

  zoompulse: `void main() {
    float ph = bp >= 0.0 ? bp : exp(-mod(t, 0.5) * 7.0);
    float z = 1.0 + 0.12 * k * ph;
    vec4 acc = vec4(0.0);
    for (int i = 0; i < 6; i++) {
      float f = float(i) / 5.0;
      acc += texture2D(A, mirror(zoomAt(uv, z * (1.0 + 0.03 * k * ph * f))));
    }
    gl_FragColor = acc / 6.0;
  }`,

  lightleak: `void main() {
    vec3 c = ta(uv).rgb;
    float ar = res.x / res.y;
    vec2 a = vec2(uv.x * ar, uv.y);
    vec2 p1 = vec2((0.15 + 0.35 * sin(t * 0.6)) * ar, 0.25 + 0.2 * cos(t * 0.45));
    vec2 p2 = vec2((0.85 + 0.25 * cos(t * 0.5)) * ar, 0.8 + 0.15 * sin(t * 0.7));
    vec3 leak = vec3(1.0, 0.55, 0.2) * smoothstep(0.75, 0.0, distance(a, p1))
              + vec3(1.0, 0.3, 0.45) * smoothstep(0.6, 0.0, distance(a, p2)) * 0.8;
    leak = clamp(leak * 0.85 * k, 0.0, 1.0);
    gl_FragColor = vec4(1.0 - (1.0 - c) * (1.0 - leak), 1.0);
  }`,

  shake: `void main() {
    float amp = 0.035 * k;
    vec2 off = vec2(snoise(t * 18.0), snoise(t * 18.0 + 37.0)) * amp;
    float ang = snoise(t * 14.0 + 11.0) * 0.03 * k;
    gl_FragColor = texture2D(A, mirror(rotAt(zoomAt(uv + off, 1.0 + amp * 2.0), ang)));
  }`,

  blur: `void main() { gl_FragColor = vec4(diskA(uv, (4.0 + 36.0 * k) * res.y / 1080.0).rgb, 1.0); }`,

  vignette: `void main() {
    vec2 d = (uv - 0.5) * vec2(res.x / res.y, 1.0);
    float v = smoothstep(0.85, 0.15, length(d));
    gl_FragColor = vec4(ta(uv).rgb * mix(1.0 - 0.9 * k, 1.0, v), 1.0);
  }`,

  glitch: `void main() {
    float tick = floor(t * 14.0);
    float burst = step(0.62 - 0.3 * k, rnd(vec2(tick, 3.7)));
    float row = floor(uv.y * 32.0);
    float shift = (rnd(vec2(row, tick)) - 0.5) * 0.12 * k * burst * step(0.5, rnd(vec2(row * 2.3, tick)));
    vec2 q = vec2(uv.x + shift, uv.y);
    float ca = (0.004 + 0.016 * burst) * k;
    vec3 c = vec3(ta(q + vec2(ca, 0.0)).r, ta(q).g, ta(q - vec2(ca, 0.0)).b);
    c += (rnd(uv * res + tick) - 0.5) * 0.15 * burst * k;
    gl_FragColor = vec4(c, 1.0);
  }`,

  rgb: `void main() {
    vec2 d = uv - 0.5;
    vec2 o = normalize(d + 1e-5) * 0.012 * k * (0.3 + length(d) * 1.4);
    gl_FragColor = vec4(ta(uv + o).r, ta(uv).g, ta(uv - o).b, 1.0);
  }`,

  pixelate: `void main() {
    vec2 cell = (4.0 + 40.0 * k) * (res.y / 1080.0) / res;
    gl_FragColor = ta((floor(uv / cell) + 0.5) * cell);
  }`,

  neon: `void main() {
    vec2 px = 1.5 / res;
    float tl = lum(ta(uv + px * vec2(-1.0, -1.0)).rgb), tc = lum(ta(uv + px * vec2(0.0, -1.0)).rgb), tr = lum(ta(uv + px * vec2(1.0, -1.0)).rgb);
    float ml = lum(ta(uv + px * vec2(-1.0, 0.0)).rgb), mr = lum(ta(uv + px * vec2(1.0, 0.0)).rgb);
    float bl = lum(ta(uv + px * vec2(-1.0, 1.0)).rgb), bc = lum(ta(uv + px * vec2(0.0, 1.0)).rgb), br = lum(ta(uv + px * vec2(1.0, 1.0)).rgb);
    float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float e = clamp(length(vec2(gx, gy)) * 2.0, 0.0, 1.0);
    vec3 hue = 0.5 + 0.5 * cos(6.2831 * (uv.x + uv.y * 0.5 + t * 0.2) + vec3(0.0, 2.1, 4.2));
    gl_FragColor = vec4(ta(uv).rgb * (1.0 - 0.75 * k) + e * hue * (0.6 + 0.9 * k), 1.0);
  }`,

  vhs: `void main() {
    float line = floor(uv.y * res.y / 2.0);
    float jit = (rnd(vec2(line, floor(t * 30.0))) - 0.5) * 0.004 * k;
    float band = smoothstep(0.03, 0.0, abs(uv.y - fract(t * 0.23)));
    vec2 q = vec2(uv.x + jit + band * 0.03 * k, uv.y);
    float ca = 0.006 * k;
    vec3 c = vec3(ta(q + vec2(ca, 0.0)).r, ta(q).g, ta(q - vec2(ca, 0.0)).b);
    c = mix(c, vec3(lum(c)), 0.25 * k) * vec3(1.06, 1.0, 0.9);
    c *= 1.0 - 0.12 * k * (0.5 + 0.5 * sin(uv.y * res.y * PI * 0.5));
    c += (rnd(uv * res + t) - 0.5) * 0.1 * k + band * 0.25 * k;
    gl_FragColor = vec4(c, 1.0);
  }`,

  film: `void main() {
    vec3 c = ta(uv).rgb;
    c = mix(c, vec3(lum(c)) * vec3(1.07, 0.93, 0.76), 0.55 * k);
    c *= 1.0 + 0.05 * k * sin(t * 47.0);
    c += (rnd(uv * res + fract(t) * 100.0) - 0.5) * 0.16 * k;
    float sx = rnd(vec2(floor(t * 8.0), 1.0));
    c -= 0.25 * k * smoothstep(0.0015, 0.0, abs(uv.x - sx)) * step(0.5, rnd(vec2(floor(t * 8.0), 2.0)));
    vec2 d = uv - 0.5;
    c *= 1.0 - 0.6 * k * dot(d, d) * 1.6;
    gl_FragColor = vec4(c, 1.0);
  }`,

  letterbox: `void main() {
    float a = smoothstep(0.0, 0.6, t) * (1.0 - smoothstep(dur - 0.6, dur, t));
    float h = (0.06 + 0.1 * k) * a;
    vec3 c = ta(uv).rgb;
    if (uv.y < h || uv.y > 1.0 - h) c = vec3(0.0);
    gl_FragColor = vec4(c, 1.0);
  }`,

  mirror: `void main() { vec2 q = uv; if (q.x > 0.5) q.x = 1.0 - q.x; gl_FragColor = ta(q); }`,

  kaleido: `void main() {
    vec2 d = uv - 0.5; d.x *= res.x / res.y;
    float r = length(d), a = atan(d.y, d.x), seg = PI / 3.0;
    a = abs(mod(a, 2.0 * seg) - seg) + t * 0.3 * k;
    vec2 q = vec2(cos(a), sin(a)) * r; q.x *= res.y / res.x;
    gl_FragColor = texture2D(A, mirror(q + 0.5));
  }`,
};

const FX = {
  gl: null,
  failed: false,
  progs: {},

  init() {
    if (this.gl) return true;
    if (this.failed) return false;
    try {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl', { alpha: false, premultipliedAlpha: false, antialias: false, depth: false });
      if (!gl) throw new Error('WebGL indisponível');
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      this.tex = [0, 1].map(i => {
        const tx = gl.createTexture();
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return tx;
      });
      cv.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; this.progs = {}; });
      this.gl = gl;
      this.canvas = cv;
      return true;
    } catch (e) {
      console.warn('efeitos na GPU indisponíveis', e);
      this.failed = true;
      return false;
    }
  },

  prog(key, body) {
    if (key in this.progs) return this.progs[key];
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    try {
      const pr = gl.createProgram();
      gl.attachShader(pr, compile(gl.VERTEX_SHADER, 'attribute vec2 pos; varying vec2 uv; void main(){ uv = vec2(pos.x * 0.5 + 0.5, 0.5 - pos.y * 0.5); gl_Position = vec4(pos, 0.0, 1.0); }'));
      gl.attachShader(pr, compile(gl.FRAGMENT_SHADER, FX_HEADER + body));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      const loc = {};
      for (const u of ['A', 'B', 'p', 't', 'dur', 'k', 'bp', 'res', 'dir']) loc[u] = gl.getUniformLocation(pr, u);
      this.progs[key] = { pr, loc, attr: gl.getAttribLocation(pr, 'pos') };
    } catch (e) {
      console.warn('shader', key, e);
      this.progs[key] = null;
    }
    return this.progs[key];
  },

  run(key, body, W, H, srcA, srcB, u) {
    if (!body || !this.init()) return null;
    const gl = this.gl;
    const P = this.prog(key, body);
    if (!P) return null;
    const cv = this.canvas;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    gl.viewport(0, 0, W, H);
    gl.useProgram(P.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.enableVertexAttribArray(P.attr);
    gl.vertexAttribPointer(P.attr, 2, gl.FLOAT, false, 0, 0);
    try {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[0]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcA);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[1]);
      if (srcB) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, srcB);
    } catch (e) { return null; }
    gl.uniform1i(P.loc.A, 0);
    gl.uniform1i(P.loc.B, 1);
    gl.uniform1f(P.loc.p, u.p || 0);
    gl.uniform1f(P.loc.t, u.t || 0);
    gl.uniform1f(P.loc.dur, Math.max(0.01, u.dur || 1));
    gl.uniform1f(P.loc.k, u.k == null ? 0.6 : u.k);
    gl.uniform1f(P.loc.bp, u.bp == null ? -1 : u.bp);
    gl.uniform2f(P.loc.res, W, H);
    gl.uniform2f(P.loc.dir, (u.dir && u.dir[0]) || 0, (u.dir && u.dir[1]) || 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return cv;
  },

  transition(type, A, B, p, dir, W, H) {
    return this.run('t:' + type, FX_TRANSITION_SHADERS[type], W, H, A, B, { p, dir });
  },
  effect(type, src, W, H, u) {
    return this.run('e:' + type, FX_EFFECT_SHADERS[type], W, H, src, null, u);
  },

  /** Miniaturas dos efeitos aplicados numa imagem de exemplo (para o painel) */
  previews(src, sw, sh) {
    const w = 192, hh = 108;
    const base = document.createElement('canvas');
    base.width = w;
    base.height = hh;
    const bx = base.getContext('2d');
    if (src) {
      const s = Math.max(w / sw, hh / sh);
      bx.drawImage(src, (w - sw * s) / 2, (hh - sh * s) / 2, sw * s, sh * s);
    } else {
      const g = bx.createLinearGradient(0, 0, w, hh);
      g.addColorStop(0, '#60a5fa'); g.addColorStop(0.55, '#a78bfa'); g.addColorStop(1, '#f97316');
      bx.fillStyle = g; bx.fillRect(0, 0, w, hh);
      bx.fillStyle = 'rgba(255,255,255,.85)';
      bx.beginPath(); bx.arc(w * 0.68, hh * 0.42, 18, 0, Math.PI * 2); bx.fill();
      bx.fillStyle = '#1e3a8a';
      bx.beginPath(); bx.moveTo(0, hh); bx.lineTo(w * 0.35, hh * 0.45); bx.lineTo(w * 0.62, hh); bx.fill();
    }
    const out = {};
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = hh;
    const tx = tmp.getContext('2d');
    for (const e of EFFECTS) {
      const r = this.effect(e.id, base, w, hh, { t: e.pt, dur: e.dur, k: 0.8, bp: e.beat ? 0.9 : -1 });
      tx.drawImage(r || base, 0, 0);
      out[e.id] = tmp.toDataURL('image/jpeg', 0.82);
    }
    return out;
  },
};
