'use strict';
/*
 * Lógica de animação e tempo, inspirada no modelo de dados do CapCut (implementação própria):
 *  - KF:     keyframes por propriedade, com curvas de suavização
 *  - Speed:  velocidade constante ou curva de velocidade (rampas)
 *  - Beats:  detecção automática de batidas e marcações manuais
 *  - Chroma: remoção de fundo verde/azul (WebGL)
 *
 * Coordenadas de tempo dos keyframes:
 *  - clipes de vídeo/foto/sobreposição: segundos do ARQUIVO de origem (sobrevivem a cortes, divisões e mudanças de velocidade)
 *  - textos: segundos desde o início do texto
 */

const EASINGS = [
  { id: 'linear', name: 'Linear' },
  { id: 'inout', name: 'Suave (entrada e saída)' },
  { id: 'in', name: 'Acelerar' },
  { id: 'out', name: 'Desacelerar' },
  { id: 'hold', name: 'Constante (salto)' },
];

const KF = {
  PROPS: {
    video: ['x', 'y', 'zoom', 'rotate', 'opacity'],
    overlay: ['x', 'y', 'zoom', 'rotate', 'opacity'],
    text: ['x', 'y', 'scale', 'rotate', 'opacity'],
  },
  ease(e, p) {
    switch (e) {
      case 'in': return p * p * p;
      case 'out': return 1 - Math.pow(1 - p, 3);
      case 'inout': return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      case 'hold': return 0;
      default: return p;
    }
  },
  clipStart(type, c) {
    if (type === 'video') {
      const it = Store.layout().find(i => i.clip.id === c.id);
      return it ? it.start : 0;
    }
    return c.start;
  },
  /** Tempo de keyframe correspondente ao tempo t da linha do tempo */
  timeAt(type, c, t) {
    const local = t - this.clipStart(type, c);
    return type === 'text' ? local : Speed.srcAt(c, local);
  },
  /** Posição na linha do tempo de um tempo de keyframe */
  timelineOf(type, c, k) {
    const s = this.clipStart(type, c);
    return type === 'text' ? s + k : s + Speed.localAt(c, k);
  },
  /** Tolerância de "mesmo quadro" no espaço do keyframe */
  eps(type, c, local) {
    const rate = type === 'text' ? 1 : Speed.rateAt(c, local || 0);
    return (0.5 / 30) * rate;
  },
  list(c, prop) { return (c.kf && c.kf[prop]) || []; },
  has(c, prop) { return this.list(c, prop).length > 0; },
  any(c) { return !!c.kf && Object.values(c.kf).some(a => a && a.length); },
  value(c, prop, k) {
    const arr = this.list(c, prop);
    if (!arr.length) return c[prop];
    if (k <= arr[0].t) return arr[0].v;
    const last = arr[arr.length - 1];
    if (k >= last.t) return last.v;
    let i = 0;
    while (i < arr.length - 2 && arr[i + 1].t <= k) i++;
    const a = arr[i], b = arr[i + 1];
    const p = U.clamp((k - a.t) / (b.t - a.t || 1), 0, 1);
    return a.v + (b.v - a.v) * this.ease(a.e, p);
  },
  at(c, prop, k, eps) {
    return this.list(c, prop).findIndex(f => Math.abs(f.t - k) <= eps);
  },
  /** Altera o valor: com keyframes, cria/atualiza o keyframe no cursor; sem keyframes, muda o valor base */
  set(c, prop, k, v, eps) {
    if (!this.has(c, prop)) { c[prop] = v; return; }
    const arr = c.kf[prop];
    const i = this.at(c, prop, k, eps);
    if (i >= 0) arr[i].v = v;
    else this.insert(c, prop, { t: k, v, e: this.easeNear(c, k) });
  },
  insert(c, prop, f) {
    if (!c.kf) c.kf = {};
    const arr = c.kf[prop] || (c.kf[prop] = []);
    arr.push(f);
    arr.sort((a, b) => a.t - b.t);
  },
  easeNear(c, k) {
    let best = 'linear', bd = Infinity;
    for (const arr of Object.values(c.kf || {})) for (const f of arr || []) {
      if (Math.abs(f.t - k) < bd) { bd = Math.abs(f.t - k); best = f.e || 'linear'; }
    }
    return best;
  },
  toggle(c, prop, k, eps) {
    const i = this.at(c, prop, k, eps);
    if (i >= 0) {
      c.kf[prop].splice(i, 1);
      if (!c.kf[prop].length) delete c.kf[prop];
    } else {
      this.insert(c, prop, { t: k, v: this.value(c, prop, k), e: this.easeNear(c, k) });
    }
  },
  /** Botão de keyframe (como no CapCut): marca todas as propriedades visuais no cursor */
  keyAll(c, props, k, eps) {
    const exists = props.some(p => this.at(c, p, k, eps) >= 0);
    if (exists) {
      for (const p of props) {
        const i = this.at(c, p, k, eps);
        if (i >= 0) { c.kf[p].splice(i, 1); if (!c.kf[p].length) delete c.kf[p]; }
      }
      return false;
    }
    const e = this.easeNear(c, k);
    for (const p of props) this.insert(c, p, { t: k, v: this.value(c, p, k), e });
    return true;
  },
  times(c) {
    const out = [];
    for (const arr of Object.values(c.kf || {})) for (const f of arr || []) {
      if (!out.some(x => Math.abs(x - f.t) < 1e-4)) out.push(f.t);
    }
    return out.sort((a, b) => a - b);
  },
  easeAt(c, k, eps) {
    for (const arr of Object.values(c.kf || {})) {
      const f = (arr || []).find(x => Math.abs(x.t - k) <= eps);
      if (f) return f.e || 'linear';
    }
    return null;
  },
  setEase(c, k, eps, e) {
    for (const arr of Object.values(c.kf || {})) for (const f of arr || []) if (Math.abs(f.t - k) <= eps) f.e = e;
  },
  /** Grava os valores atuais como base (usado ao congelar um quadro) */
  bake(c, k, props) {
    const o = {};
    for (const p of props) o[p] = this.value(c, p, k);
    return o;
  },
  shift(c, dk) {
    for (const arr of Object.values(c.kf || {})) for (const f of arr || []) f.t += dk;
  },
};

/* ---------------- Velocidade ---------------- */
const SPEED_CURVES = [
  { id: 'none', name: 'Nenhuma', pts: null },
  { id: 'montage', name: 'Montagem', pts: [[0, 1], [0.3, 1], [0.5, 3.2], [0.7, 1], [1, 1]] },
  { id: 'hero', name: 'Herói', pts: [[0, 1.6], [0.35, 1.6], [0.5, 0.3], [0.65, 1.6], [1, 1.6]] },
  { id: 'bullet', name: 'Bala', pts: [[0, 2.2], [0.3, 2.2], [0.42, 0.25], [0.58, 0.25], [0.7, 2.2], [1, 2.2]] },
  { id: 'jump', name: 'Salto', pts: [[0, 0.6], [0.42, 0.6], [0.5, 4], [0.58, 0.6], [1, 0.6]] },
  { id: 'flashin', name: 'Flash in', pts: [[0, 4], [0.3, 4], [0.55, 1], [1, 1]] },
  { id: 'flashout', name: 'Flash out', pts: [[0, 1], [0.45, 1], [0.7, 4], [1, 4]] },
];

const Speed = {
  _cache: new Map(),
  pts(c) { return c && c.curve && Array.isArray(c.curve.pts) && c.curve.pts.length > 1 ? c.curve.pts : null; },
  /** velocidade em u ∈ [0,1] (interpolação suave no domínio logarítmico) */
  sOf(pts, k, u) {
    u = U.clamp(u, 0, 1);
    let i = 0;
    while (i < pts.length - 2 && pts[i + 1][0] <= u) i++;
    const [x0, s0] = pts[i], [x1, s1] = pts[i + 1];
    const p = U.clamp((u - x0) / (x1 - x0 || 1), 0, 1);
    const w = (1 - Math.cos(Math.PI * p)) / 2;
    const l = Math.log(s0) + (Math.log(s1) - Math.log(s0)) * w;
    return U.clamp(Math.exp(l * (k == null ? 1 : k)), 0.1, 10);
  },
  s(c, u) { return this.sOf(this.pts(c), c.curve.k, u); },
  table(c) {
    const P = this.pts(c);
    const key = `${c.in}|${c.out}|${c.curve.k}|${JSON.stringify(P)}`;
    let tb = this._cache.get(c.id);
    if (tb && tb.key === key) return tb;
    const N = 240, L = Math.max(1e-6, c.out - c.in);
    const T = new Float64Array(N + 1);
    for (let i = 0; i < N; i++) T[i + 1] = T[i] + L / N / this.s(c, (i + 0.5) / N);
    tb = { key, T, N, L, D: T[N] };
    this._cache.set(c.id, tb);
    return tb;
  },
  /** duração do clipe na linha do tempo */
  dur(c) {
    if (!this.pts(c)) return Math.max(0.05, (c.out - c.in) / (c.speed || 1));
    return Math.max(0.05, this.table(c).D);
  },
  /** tempo no arquivo de origem para um tempo local do clipe */
  srcAt(c, local) {
    if (!this.pts(c)) return c.in + local * (c.speed || 1);
    const tb = this.table(c);
    if (local <= 0) return c.in + local * this.s(c, 0);
    if (local >= tb.D) return c.out + (local - tb.D) * this.s(c, 1);
    let lo = 0, hi = tb.N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (tb.T[m] <= local) lo = m; else hi = m; }
    const f = (local - tb.T[lo]) / (tb.T[lo + 1] - tb.T[lo] || 1);
    return c.in + ((lo + f) / tb.N) * tb.L;
  },
  rateAt(c, local) {
    if (!this.pts(c)) return c.speed || 1;
    const tb = this.table(c);
    return this.s(c, (this.srcAt(c, local) - c.in) / tb.L);
  },
  localAt(c, src) {
    if (!this.pts(c)) return (src - c.in) / (c.speed || 1);
    const tb = this.table(c);
    const u = (src - c.in) / tb.L;
    if (u <= 0) return (src - c.in) / this.s(c, 0);
    if (u >= 1) return tb.D + (src - c.out) / this.s(c, 1);
    const x = u * tb.N, i = Math.floor(x);
    return tb.T[i] + (tb.T[i + 1] - tb.T[i]) * (x - i);
  },
  /** curva do trecho [u0,u1] reamostrada para [0,1] (ao dividir um clipe com curva) */
  sub(c, u0, u1) {
    const out = [];
    for (let i = 0; i <= 10; i++) {
      const u = u0 + ((u1 - u0) * i) / 10;
      out.push([i / 10, +this.sOf(this.pts(c), c.curve.k, u).toFixed(3)]);
    }
    return out;
  },
  /** caminho SVG do gráfico de uma curva (eixo y em escala log de 0,1x a 10x) */
  path(pts, k, w, hgt) {
    let d = '';
    for (let i = 0; i <= 48; i++) {
      const u = i / 48;
      const s = this.sOf(pts, k, u);
      const y = hgt / 2 - (Math.log10(s) / 1) * (hgt / 2) * 0.9;
      d += (i ? 'L' : 'M') + (u * w).toFixed(1) + ' ' + y.toFixed(1);
    }
    return d;
  },
};

/* ---------------- Batidas ---------------- */
const Beats = {
  RATE: 100, // quadros de energia por segundo

  /** Detecta batidas (segundos do arquivo) a partir da energia do áudio */
  detect(mediaId, gear = 1) {
    const rt = Store.rt(mediaId);
    if (!rt.energy) return null;
    rt.beats = rt.beats || {};
    if (rt.beats[gear]) return rt.beats[gear];
    const nov = this.novelty(rt.energy);
    const { lag, conf } = this.tempo(nov);
    let frames;
    if (lag && conf > 1.12) frames = this.track(nov, lag);
    if (!frames || frames.length < 4) frames = this.peaks(nov);
    if (gear === 2 && frames.length > 3) {
      const sum = off => frames.filter((_, i) => i % 2 === off).reduce((s, f) => s + nov[f], 0);
      const off = sum(0) >= sum(1) ? 0 : 1;
      frames = frames.filter((_, i) => i % 2 === off);
    }
    const out = frames.map(f => f / this.RATE);
    rt.beats[gear] = out;
    rt.bpm = lag ? Math.round((60 * this.RATE) / lag) : null;
    return out;
  },

  novelty(energy) {
    const n = energy.length;
    const le = new Float32Array(n);
    for (let i = 0; i < n; i++) le[i] = Math.log(1 + 1000 * energy[i]);
    const nov = new Float32Array(n);
    for (let i = 1; i < n; i++) nov[i] = Math.max(0, le[i] - le[i - 1]);
    // remove a média local (±0,4 s) e normaliza
    const W = 40;
    const out = new Float32Array(n);
    let acc = 0;
    const pre = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) { acc += nov[i]; pre[i + 1] = acc; }
    let sum = 0, sq = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - W), b = Math.min(n, i + W + 1);
      const mean = (pre[b] - pre[a]) / (b - a);
      out[i] = Math.max(0, nov[i] - mean);
      sum += out[i];
      sq += out[i] * out[i];
    }
    const m = sum / n, sd = Math.sqrt(Math.max(1e-12, sq / n - m * m));
    for (let i = 0; i < n; i++) out[i] /= sd;
    return out;
  },

  tempo(nov) {
    const n = nov.length;
    const minLag = 33, maxLag = 100; // 180 a 60 BPM
    if (n < maxLag * 4) return { lag: null, conf: 0 };
    const ac = [];
    let mean = 0;
    for (let l = minLag; l <= maxLag; l++) {
      let s = 0;
      for (let i = l; i < n; i++) s += nov[i] * nov[i - l];
      s /= n - l;
      const w = Math.exp(-0.5 * Math.pow(Math.log2(l / 50) / 0.9, 2)); // preferência por ~120 BPM
      ac.push(s * w);
      mean += s * w;
    }
    mean /= ac.length;
    let bi = 0;
    for (let i = 1; i < ac.length; i++) if (ac[i] > ac[bi]) bi = i;
    let lag = bi + minLag;
    if (bi > 0 && bi < ac.length - 1) {
      const a = ac[bi - 1], b = ac[bi], c = ac[bi + 1];
      const d = a - 2 * b + c;
      if (d < 0) lag += (0.5 * (a - c)) / d;
    }
    return { lag, conf: mean > 0 ? ac[bi] / mean : 0 };
  },

  /** Rastreamento por programação dinâmica (batidas regulares que seguem picos de ataque) */
  track(nov, lag) {
    const n = nov.length, alpha = 100;
    const score = new Float32Array(n), back = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, Math.round(i - 2 * lag)), hi = i - Math.round(lag / 2);
      let best = -Infinity, bi = -1;
      for (let j = lo; j <= hi; j++) {
        const v = score[j] - alpha * Math.pow(Math.log((i - j) / lag), 2);
        if (v > best) { best = v; bi = j; }
      }
      score[i] = nov[i] + (bi >= 0 ? Math.max(0, best) : 0);
      back[i] = bi >= 0 && best > 0 ? bi : -1;
    }
    let end = n - 1;
    for (let i = Math.max(0, n - Math.round(lag)); i < n; i++) if (score[i] > score[end]) end = i;
    const out = [];
    for (let i = end; i >= 0; i = back[i]) { out.push(i); if (back[i] < 0) break; }
    return out.reverse();
  },

  /** Alternativa sem tempo regular: picos de ataque */
  peaks(nov) {
    const out = [];
    const minGap = 25;
    for (let i = 3; i < nov.length - 3; i++) {
      if (nov[i] < 2) continue;
      let isMax = true;
      for (let j = i - 3; j <= i + 3; j++) if (nov[j] > nov[i]) { isMax = false; break; }
      if (isMax && (!out.length || i - out[out.length - 1] >= minGap)) out.push(i);
    }
    return out;
  },

  /** Batidas + marcações de um clipe de áudio, em tempo da linha do tempo */
  timeline(c) {
    const out = [];
    const sp = c.speed || 1;
    const toTL = s => c.start + (s - c.in) / sp;
    if (c.beats && c.beats.on) {
      const b = this.detect(c.mediaId, c.beats.gear || 1) || [];
      for (const s of b) if (s >= c.in - 1e-6 && s <= c.out + 1e-6) out.push({ t: toTL(s), kind: 'beat' });
    }
    for (const s of c.marks || []) if (s >= c.in - 1e-6 && s <= c.out + 1e-6) out.push({ t: toTL(s), kind: 'mark' });
    return out.sort((a, b) => a.t - b.t);
  },
};

/* ---------------- Chroma key (WebGL) ---------------- */
const Chroma = {
  gl: null,
  failed: false,

  init() {
    if (this.gl || this.failed) return !!this.gl;
    try {
      const cv = document.createElement('canvas');
      const gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false });
      if (!gl) throw new Error('sem WebGL');
      const vs = 'attribute vec2 p; varying vec2 uv; void main(){ uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5); gl_Position = vec4(p, 0.0, 1.0); }';
      const fs = [
        'precision mediump float;',
        'uniform sampler2D tex; uniform vec3 key; uniform float sim; uniform float smth; uniform float spill;',
        'varying vec2 uv;',
        'vec2 chroma(vec3 c){ return vec2(-0.169*c.r - 0.331*c.g + 0.5*c.b, 0.5*c.r - 0.419*c.g - 0.081*c.b); }',
        'void main(){',
        '  vec4 c = texture2D(tex, uv);',
        '  float d = distance(chroma(c.rgb), chroma(key));',
        '  float a = smoothstep(sim, sim + smth, d);',
        '  float luma = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));',
        '  float s = pow(clamp((d - sim) / max(spill, 0.001), 0.0, 1.0), 1.5);',
        '  vec3 col = mix(vec3(luma), c.rgb, s);',
        '  gl_FragColor = vec4(col * a, a);',
        '}',
      ].join('\n');
      const sh = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const pr = gl.createProgram();
      gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs));
      gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      this.u = {
        key: gl.getUniformLocation(pr, 'key'), sim: gl.getUniformLocation(pr, 'sim'),
        smth: gl.getUniformLocation(pr, 'smth'), spill: gl.getUniformLocation(pr, 'spill'),
      };
      this.gl = gl;
      this.canvas = cv;
      return true;
    } catch (e) {
      console.warn('chroma key indisponível', e);
      this.failed = true;
      return false;
    }
  },

  /** Retorna um canvas com o fundo removido, ou null se não for possível */
  apply(src, w, hgt, opt) {
    if (!this.init()) return null;
    const gl = this.gl, cv = this.canvas;
    const s = Math.min(1, 1280 / Math.max(w, hgt));
    const cw = Math.max(1, Math.round(w * s)), ch = Math.max(1, Math.round(hgt * s));
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    gl.viewport(0, 0, cw, ch);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    } catch (e) { return null; }
    const hex = String(opt.color || '#00ff00').replace('#', '');
    const n = parseInt(hex.length === 3 ? hex.split('').map(x => x + x).join('') : hex, 16) || 0;
    gl.uniform3f(this.u.key, ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
    gl.uniform1f(this.u.sim, U.clamp(opt.sim != null ? opt.sim : 0.25, 0, 1) * 0.5);
    gl.uniform1f(this.u.smth, Math.max(0.002, (opt.smooth != null ? opt.smooth : 0.08) * 0.5));
    gl.uniform1f(this.u.spill, (opt.spill != null ? opt.spill : 0.2) * 0.5);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return cv;
  },
};
