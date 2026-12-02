'use strict';
/* Motor de reprodução e renderização: compõe vídeo, imagens, textos, transições e áudio num canvas */

const FILTERS = {
  none:    { name: 'Original', css: '' },
  vivid:   { name: 'Vívido', css: 'saturate(1.55) contrast(1.08)' },
  warm:    { name: 'Quente', css: 'saturate(1.15) sepia(0.15)', tint: 'rgba(255,140,40,0.7)' },
  cool:    { name: 'Frio', css: 'saturate(1.05) brightness(1.03)', tint: 'rgba(40,130,255,0.7)' },
  bw:      { name: 'P&B', css: 'grayscale(1) contrast(1.08)' },
  sepia:   { name: 'Sépia', css: 'sepia(0.9) contrast(1.05)' },
  vintage: { name: 'Vintage', css: 'sepia(0.4) saturate(0.85) contrast(1.1) brightness(1.04)' },
  drama:   { name: 'Drama', css: 'contrast(1.45) saturate(0.75) brightness(0.92)' },
  fade:    { name: 'Desbotado', css: 'contrast(0.82) saturate(0.7) brightness(1.1)' },
  noir:    { name: 'Noir', css: 'grayscale(1) contrast(1.6) brightness(0.85)' },
  pop:     { name: 'Pop', css: 'saturate(2) contrast(1.15)' },
  dream:   { name: 'Sonho', css: 'brightness(1.08) saturate(1.2) contrast(0.9)', tint: 'rgba(255,110,200,0.6)' },
};

// Modos de mesclagem (mesmo conjunto do CapCut, exceto "subexposição linear", que o canvas não oferece)
const BLEND_MODES = [
  ['normal', 'Normal'], ['screen', 'Tela (clarear)'], ['darken', 'Escurecer'], ['lighten', 'Clarear'],
  ['overlay', 'Sobrepor'], ['hard-light', 'Luz forte'], ['soft-light', 'Luz suave'],
  ['color-dodge', 'Superexposição de cor'], ['color-burn', 'Subexposição de cor'],
  ['multiply', 'Multiplicar'], ['difference', 'Diferença'],
];

// Transições entre clipes (renderizadas na GPU por js/fx.js; há versão 2D simples como reserva)
const TRANSITIONS = [
  { id: 'none', name: 'Nenhuma', icon: 'ban' },
  { id: 'fade', name: 'Dissolver', icon: 'tFade' },
  { id: 'black', name: 'Fade p/ preto', icon: 'tBlack' },
  { id: 'white', name: 'Fade p/ branco', icon: 'tWhite' },
  { id: 'blur', name: 'Desfoque', icon: 'tBlur' },
  { id: 'zoom', name: 'Zoom in', icon: 'tZoom' },
  { id: 'zoomout', name: 'Zoom out', icon: 'tZoomOut' },
  { id: 'spin', name: 'Girar', icon: 'rotateCw' },
  { id: 'slide', name: 'Empurrar', icon: 'arrowRight', dir: true },
  { id: 'cover', name: 'Deslizar', icon: 'tCover', dir: true },
  { id: 'whip', name: 'Chicote', icon: 'tWhip', dir: true },
  { id: 'wipe', name: 'Cortina', icon: 'tWipe', dir: true },
  { id: 'circle', name: 'Círculo', icon: 'tCircle' },
  { id: 'flash', name: 'Flash', icon: 'tFlash' },
  { id: 'glitch', name: 'Glitch', icon: 'tGlitch' },
  { id: 'pixel', name: 'Pixelizar', icon: 'tPixel' },
  { id: 'dissolve', name: 'Partículas', icon: 'tDissolve' },
];
// Animações de clipe (como no CapCut): entrada, saída e combo (durante o clipe todo)
const CLIP_ENTER = [
  { id: 'none', name: 'Nenhuma', icon: 'ban' },
  { id: 'fade', name: 'Surgir', icon: 'tFade' },
  { id: 'zoom', name: 'Zoom in', icon: 'tZoom' },
  { id: 'zoomout', name: 'Zoom out', icon: 'tZoomOut' },
  { id: 'slide', name: 'Da esquerda', icon: 'arrowRight' },
  { id: 'slideR', name: 'Da direita', icon: 'arrowLeft' },
  { id: 'up', name: 'De baixo', icon: 'arrowUp' },
  { id: 'down', name: 'De cima', icon: 'arrowDown' },
  { id: 'bounce', name: 'Quicar', icon: 'pop' },
  { id: 'drop', name: 'Cair', icon: 'arrowDown' },
  { id: 'spin', name: 'Girar', icon: 'rotateCw' },
  { id: 'swing', name: 'Balançar', icon: 'rotateCcw' },
  { id: 'flip', name: 'Virar', icon: 'flipH' },
  { id: 'wipe', name: 'Revelar', icon: 'tWipe' },
  { id: 'blur', name: 'Desfocar', icon: 'tBlur' },
];
const CLIP_EXIT = [
  { id: 'none', name: 'Nenhuma', icon: 'ban' },
  { id: 'fade', name: 'Sumir', icon: 'tFade' },
  { id: 'zoom', name: 'Encolher', icon: 'tZoomOut' },
  { id: 'zoomout', name: 'Ampliar', icon: 'tZoom' },
  { id: 'slide', name: 'P/ direita', icon: 'arrowRight' },
  { id: 'slideR', name: 'P/ esquerda', icon: 'arrowLeft' },
  { id: 'up', name: 'P/ cima', icon: 'arrowUp' },
  { id: 'down', name: 'P/ baixo', icon: 'arrowDown' },
  { id: 'bounce', name: 'Quicar', icon: 'pop' },
  { id: 'drop', name: 'Cair', icon: 'arrowDown' },
  { id: 'spin', name: 'Girar', icon: 'rotateCw' },
  { id: 'swing', name: 'Balançar', icon: 'rotateCcw' },
  { id: 'flip', name: 'Virar', icon: 'flipH' },
  { id: 'wipe', name: 'Esconder', icon: 'tWipe' },
  { id: 'blur', name: 'Desfocar', icon: 'tBlur' },
];
const CLIP_COMBO = [
  { id: 'none', name: 'Nenhuma', icon: 'ban' },
  { id: 'kenburns', name: 'Zoom lento', icon: 'tZoom' },
  { id: 'kenout', name: 'Afastar lento', icon: 'tZoomOut' },
  { id: 'panR', name: 'Panorâmica →', icon: 'arrowRight' },
  { id: 'panL', name: 'Panorâmica ←', icon: 'arrowLeft' },
  { id: 'pulse', name: 'Pulsar', icon: 'activity' },
  { id: 'swing', name: 'Balanço', icon: 'rotateCcw' },
  { id: 'shake', name: 'Tremer', icon: 'move' },
  { id: 'float', name: 'Flutuar', icon: 'arrowUp' },
  { id: 'spin', name: 'Girar contínuo', icon: 'rotateCw' },
];
const TEXT_ENTER = [
  { id: 'none', name: 'Nenhuma', icon: 'ban' },
  { id: 'fade', name: 'Surgir', icon: 'tFade' },
  { id: 'slide', name: 'Subir', icon: 'arrowUp' },
  { id: 'pop', name: 'Pop', icon: 'pop' },
  { id: 'type', name: 'Digitar', icon: 'keyboard' },
];
const TEXT_EXIT = [
  { id: 'none', name: 'Nenhuma', icon: 'ban' },
  { id: 'fade', name: 'Sumir', icon: 'tFade' },
  { id: 'slide', name: 'Subir', icon: 'arrowUp' },
  { id: 'pop', name: 'Encolher', icon: 'pop' },
];

function fontStack(f) { return `"${f || 'Segoe UI'}", "Segoe UI", system-ui, sans-serif`; }

const Engine = {
  canvas: null,
  ctx: null,
  time: 0,
  playing: false,
  holding: false,
  dirty: true,
  _t0: 0, _p0: 0, _last: 0, _stall: 0, _active: [],
  ac: null, mix: null, out: null, rec: null,
  players: new Map(),
  volume: 1,
  muted: false,
  exportTarget: null,
  onFrame: null, onEnd: null, onHold: null, onExportFrame: null,
  textBoxes: [],
  clipBoxes: [],
  selFrame: null,       // caixa do item selecionado neste quadro (as alças da prévia usam: js/app.js)
  _preview: false,

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.layers = [document.createElement('canvas'), document.createElement('canvas')];
    this._lyr = [this.layers];   // canvases das transições, um par por nível de clipe composto
    this._compCv = [];           // quadro do conteúdo de cada nível de clipe composto
    this._depth = 0;
    this._transp = false;
    this.pool = document.getElementById('mediaPool');
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  },

  /* ---------------- Áudio ---------------- */
  ensureAudio() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ac = new AC();
      this.mix = this.ac.createGain();
      this.out = this.ac.createGain();
      this.mix.connect(this.out);
      this.out.connect(this.ac.destination);
      if (this.ac.createMediaStreamDestination) {
        this.rec = this.ac.createMediaStreamDestination();
        this.mix.connect(this.rec);
      }
      for (const p of this.players.values()) this.connect(p);
      this.applyVolume();
    }
    if (this.ac.state === 'suspended') this.ac.resume().catch(() => {});
    return this.ac;
  },
  connect(p) {
    if (!this.ac || p.gain) return;
    try {
      p.src = this.ac.createMediaElementSource(p.el);
      p.gain = this.ac.createGain();
      p.gain.gain.value = 0;
      p.src.connect(p.gain);
      p.gain.connect(this.mix);
      // o volume do elemento também multiplica a saída do WebAudio: o controle passa a ser só pelo ganho
      p.el.volume = 1;
      p.el.muted = false;
    } catch (e) { console.warn('áudio', e); }
  },
  applyVolume() {
    if (!this.out) return;
    const v = this.exportTarget ? 0 : (this.muted ? 0 : this.volume);
    this.out.gain.setTargetAtTime(v, this.ac.currentTime, 0.02);
  },
  setVolume(v) { this.volume = v; if (v > 0) this.muted = false; this.applyVolume(); },
  setMuted(m) { this.muted = m; this.applyVolume(); },
  setGain(p, g) {
    if (p.gain) {
      if (Math.abs(p.lastGain - g) > 1e-3) {
        p.gain.gain.setTargetAtTime(g, this.ac.currentTime, 0.015);
        p.lastGain = g;
      }
    } else if (!window.AudioContext && !window.webkitAudioContext) {
      p.el.volume = U.clamp(g, 0, 1); // navegador sem WebAudio
    }
  },

  /* ---------------- Players (um elemento de mídia por clipe) ---------------- */
  player(clip, media) {
    let p = this.players.get(clip.id);
    if (p && p.mediaId !== media.id) { this.dispose(clip.id); p = null; }
    if (!p) {
      const el = document.createElement(media.type === 'audio' ? 'audio' : 'video');
      el.preload = 'auto';
      el.playsInline = true;
      el._target = null;
      el.addEventListener('loadedmetadata', () => {
        if (el._target != null) el.currentTime = el._target;
        this.dirty = true;
      });
      el.addEventListener('loadeddata', () => { this.dirty = true; });
      el.addEventListener('seeked', () => {
        if (!this.playing && el._target != null && Math.abs(el.currentTime - el._target) > 0.02) {
          el.currentTime = el._target;
        }
        this.dirty = true;
      });
      const url = Store.rt(media.id).url;
      if (Desktop.isMediaUrl(url)) el.crossOrigin = 'anonymous';
      el.src = url;
      this.pool.append(el);
      p = { el, mediaId: media.id, gain: null, src: null, lastGain: -1 };
      this.players.set(clip.id, p);
      this.connect(p);
    }
    return p;
  },
  dispose(id) {
    const p = this.players.get(id);
    if (!p) return;
    try {
      p.el.pause();
      p.el.removeAttribute('src');
      p.el.load();
      p.el.remove();
      if (p.src) p.src.disconnect();
      if (p.gain) p.gain.disconnect();
    } catch (e) { /* ignora */ }
    this.players.delete(id);
  },
  gc() {
    const ids = new Set(Store.allClips().map(c => c.id));
    for (const id of [...this.players.keys()]) if (!ids.has(id)) this.dispose(id);
  },
  disposeAll() { for (const id of [...this.players.keys()]) this.dispose(id); },

  /* ---------------- Transporte ---------------- */
  play() {
    const d = Store.duration();
    if (d <= 0) return;
    this.ensureAudio();
    if (this.time >= d - 0.02) this.time = 0;
    this.playing = true;
    this.holding = false;
    this._stall = 0;
    this._t0 = this.time;
    this._p0 = performance.now();
    this.emitState();
  },
  pause() {
    if (!this.playing) return;
    this.playing = false;
    this.holding = false;
    for (const p of this.players.values()) if (!p.el.paused) p.el.pause();
    this.dirty = true;
    this.emitState();
  },
  toggle() { if (this.playing) this.pause(); else this.play(); },
  seek(t) {
    this.time = U.clamp(t, 0, Math.max(0, Store.duration()));
    if (this.playing) { this._t0 = this.time; this._p0 = performance.now(); }
    this.dirty = true;
  },
  emitState() { document.dispatchEvent(new CustomEvent('engine:state')); },

  /** Próximo quadro: rAF normalmente; no desktop, durante a exportação, um timer (segue rodando com a janela minimizada) */
  schedule() {
    if (this.exportTarget && Desktop.on) setTimeout(() => this.loop(performance.now()), 8);
    else requestAnimationFrame(this.loop);
  },

  loop(now) {
    this.schedule();
    const dt = this._last ? Math.min(now - this._last, 250) : 16;
    this._last = now;
    if (this.playing) {
      // Se algum vídeo ainda está carregando, "segura" o relógio para não perder sincronia
      if (this.isStalled()) {
        if (!this._stall) this._stall = now;
        if (now - this._stall < 4000) {
          this._p0 += dt;
          if (!this.holding) { this.holding = true; if (this.onHold) this.onHold(true); }
        } else if (this.holding) { this.holding = false; if (this.onHold) this.onHold(false); }
      } else {
        this._stall = 0;
        if (this.holding) { this.holding = false; if (this.onHold) this.onHold(false); }
      }
      this.time = this._t0 + (now - this._p0) / 1000;
      const d = Store.duration();
      if (this.time >= d) {
        this.time = d;
        this.sync(d);
        this.draw();
        this.pause();
        if (this.onEnd) this.onEnd();
        if (this.onFrame) this.onFrame(this.time);
        return;
      }
    }
    if (this.playing || this.dirty) {
      this.dirty = false;
      this.sync(this.time);
      this.draw();
    }
    if (this.onFrame) this.onFrame(this.time);
  },

  isStalled() {
    for (const p of this._active) {
      const el = p.el;
      if (el.error || !el.src) continue;
      if (el.seeking || el.readyState < 2) return true;
    }
    return false;
  },

  /** Mantém cada elemento de mídia na posição certa para o tempo t */
  sync(t) {
    const act = [];
    this.syncScope(t, this.playing && !this.holding, 1, 1, act, true);
    this._active = act;
  },
  /**
   * Sincroniza uma linha do tempo (o projeto ou o conteúdo de um clipe composto).
   * gm e rm multiplicam volume e velocidade (vêm dos clipes compostos de fora); track: conta para "segurar" a reprodução.
   */
  syncScope(t, live, gm, rm, act, track) {
    const L = Store.layout();
    for (let i = 0; i < L.length; i++) {
      const it = L[i];
      const c = it.clip;
      const inH = it.tin / 2, outH = it.trans / 2;
      const ws = it.start - inH, we = it.end + outH;
      if (it.media.type === 'compound') {
        let xf = 1;
        if (inH > 0 && t < it.start + inH) xf *= U.clamp((t - ws) / (2 * inH), 0, 1);
        if (outH > 0 && t > it.end - outH) xf *= U.clamp((we - t) / (2 * outH), 0, 1);
        this.syncComp(c, it.start, it.end, ws, we, t, live, gm, rm, act, track, xf);
        continue;
      }
      if (it.media.type !== 'video') continue;
      if (!this.near(c.id, ws, we, t)) continue;
      const p = this.player(c, it.media);
      const md = it.media.duration;
      if (t >= ws && t < we) {
        const local = t - it.start;
        const src = Speed.srcAt(c, local);
        const ct = U.clamp(src, 0, Math.max(0, md - 0.05));
        const run = live && Math.abs(src - ct) < 1e-6;
        let g = this.clipGain(c, src, local, it.end - t);
        if (inH > 0 && t < it.start + inH) g *= U.clamp((t - ws) / (2 * inH), 0, 1);
        if (outH > 0 && t > it.end - outH) g *= U.clamp((we - t) / (2 * outH), 0, 1);
        this.setGain(p, run ? g * gm : 0);
        this.drive(p.el, ct, run, Speed.rateAt(c, local) * rm);
        if (track) act.push(p);
      } else {
        this.setGain(p, 0);
        if (!p.el.paused) p.el.pause();
        const lead = ws - t;
        if (lead > 0 && lead < 2.5) this.seekEl(p.el, U.clamp(Speed.srcAt(c, -inH), 0, Math.max(0, md - 0.05)));
      }
    }
    // camadas acima da trilha principal
    for (const c of Store.state.overlay) {
      const m = Store.media(c.mediaId);
      if (!m) continue;
      const end = c.start + Speed.dur(c);
      if (m.type === 'compound') { this.syncComp(c, c.start, end, c.start, end, t, live, gm, rm, act, track, 1); continue; }
      if (m.type !== 'video') continue;
      if (!this.near(c.id, c.start, end, t)) continue;
      const p = this.player(c, m);
      const md = m.duration;
      if (t >= c.start && t < end) {
        const local = t - c.start;
        const src = Speed.srcAt(c, local);
        const ct = U.clamp(src, 0, Math.max(0, md - 0.05));
        const run = live && Math.abs(src - ct) < 1e-6;
        this.setGain(p, run ? this.clipGain(c, src, local, end - t) * gm : 0);
        this.drive(p.el, ct, run, Speed.rateAt(c, local) * rm);
        if (track) act.push(p);
      } else {
        this.setGain(p, 0);
        if (!p.el.paused) p.el.pause();
        const lead = c.start - t;
        if (lead > 0 && lead < 2.5) this.seekEl(p.el, U.clamp(c.in, 0, Math.max(0, md - 0.05)));
      }
    }
    for (const c of Store.state.audio) {
      const m = Store.media(c.mediaId);
      if (!m) continue;
      const sp = c.speed || 1;
      const end = c.start + Store.audioDur(c);
      if (!this.near(c.id, c.start, end, t)) continue;
      const p = this.player(c, m);
      if (t >= c.start && t < end) {
        const src = U.clamp(c.in + (t - c.start) * sp, 0, m.duration);
        let g = c.volume != null ? c.volume : 1;
        const lt = t - c.start, rt = end - t;
        if (c.fadeIn > 0 && lt < c.fadeIn) g *= U.clamp(lt / c.fadeIn, 0, 1);
        if (c.fadeOut > 0 && rt < c.fadeOut) g *= U.clamp(rt / c.fadeOut, 0, 1);
        this.setGain(p, live ? g * gm : 0);
        this.drive(p.el, src, live, sp * rm);
        if (track) act.push(p);
      } else {
        this.setGain(p, 0);
        if (!p.el.paused) p.el.pause();
        const lead = c.start - t;
        if (lead > 0 && lead < 2.5) this.seekEl(p.el, c.in);
      }
    }
  },
  /** Clipe composto: o tempo de dentro segue o corte e a velocidade dele; o volume dele vale para tudo o que está dentro */
  syncComp(c, start, end, ws, we, t, live, gm, rm, act, track, xf) {
    const on = t >= ws && t < we;
    const local = t - start;
    const ti = Speed.srcAt(c, local);
    const g = on ? this.clipGain(c, ti, local, end - t) * xf : 0;
    const rate = Speed.rateAt(c, U.clamp(local, 0, Math.max(0, end - start)));
    Store.inScope(Store.view(c.comp), () => this.syncScope(ti, live && on, gm * g, rm * rate, act, track && on));
  },
  /** Só mantém vivos os elementos de mídia perto do cursor (economiza memória e decodificador) */
  near(id, ws, we, t) {
    if (t > ws - 8 && t < we + 3) return true;
    if (this.players.has(id)) this.dispose(id);
    return false;
  },
  clipGain(c, src, local, remain) {
    if (c.muted) return 0;
    let g = KF.value(c, 'volume', src);
    if (g == null) g = 1;
    if (c.audioFadeIn > 0 && local < c.audioFadeIn) g *= U.clamp(local / c.audioFadeIn, 0, 1);
    if (c.audioFadeOut > 0 && remain < c.audioFadeOut) g *= U.clamp(remain / c.audioFadeOut, 0, 1);
    return g;
  },
  drive(el, target, run, rate) {
    if (run) {
      rate = U.clamp(rate, 0.0625, 16);
      if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = rate;
      if (el.paused) {
        if ((el.ended || Math.abs(el.currentTime - target) > 0.08) && !el.seeking && el.readyState > 0) el.currentTime = target;
        const pr = el.play();
        if (pr && pr.catch) pr.catch(() => {});
      } else if (Math.abs(el.currentTime - target) > 0.3 && !el.seeking) {
        el.currentTime = target;
      }
    } else {
      if (!el.paused) el.pause();
      this.seekEl(el, target);
    }
  },
  seekEl(el, target) {
    el._target = target;
    if (el.readyState === 0) return;
    if (!el.seeking && Math.abs(el.currentTime - target) > 0.015) el.currentTime = target;
  },

  /* ---------------- Desenho ---------------- */
  draw() {
    if (this.exportTarget) {
      const { canvas, ctx } = this.exportTarget;
      this.render(ctx, canvas.width, canvas.height, this.time, false);
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.drawImage(canvas, 0, 0, this.canvas.width, this.canvas.height);
      if (this.onExportFrame) this.onExportFrame(this.time);
    } else {
      this.render(this.ctx, this.canvas.width, this.canvas.height, this.time, true);
    }
  },

  /** transparent: o fundo fica transparente (conteúdo de um clipe composto numa camada) */
  render(ctx, W, H, t, preview, transparent) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'none';
    if (transparent) ctx.clearRect(0, 0, W, H);
    else {
      ctx.fillStyle = Store.state.project.bg || '#000';
      ctx.fillRect(0, 0, W, H);
    }
    const prevTransp = this._transp;
    this._transp = !!transparent;
    this._preview = !!preview;
    if (preview) { this.textBoxes = []; this.clipBoxes = []; }

    const L = Store.layout();
    if (L.length) {
      const total = L[L.length - 1].end;
      if (t <= total + 1e-6) {
        const tt = Math.min(t, total - 1e-4);
        const k = L.findIndex(it => tt >= it.start && tt < it.end);
        if (k >= 0) {
          const cur = L[k];
          if (cur.trans > 0 && k + 1 < L.length && tt > cur.end - cur.trans / 2) {
            this.drawTransition(ctx, W, H, cur, L[k + 1], (tt - (cur.end - cur.trans / 2)) / cur.trans, tt);
          } else if (cur.tin > 0 && k > 0 && tt < cur.start + cur.tin / 2) {
            this.drawTransition(ctx, W, H, L[k - 1], cur, (tt - (cur.start - cur.tin / 2)) / cur.tin, tt);
          } else {
            this.drawClip(ctx, W, H, cur, tt);
          }
        }
      }
    }
    // camadas acima da trilha principal (vídeos/fotos, textos e efeitos), de baixo para cima:
    // a camada mais alta aparece na frente, e um efeito vale para tudo o que está abaixo dele
    const items = [];
    for (const type of Store.FREE) {
      for (const c of Store.list(type)) {
        const d = Store.clipDur(type, c);
        if (t >= c.start && t < c.start + d) items.push({ type, c, d });
      }
    }
    items.sort((a, b) => (a.c.layer || 0) - (b.c.layer || 0) || a.c.start - b.c.start);
    for (const x of items) {
      if (x.type === 'overlay') {
        const m = Store.media(x.c.mediaId);
        if (m) this.drawClip(ctx, W, H, { clip: x.c, media: m, start: x.c.start, end: x.c.start + x.d, dur: x.d, trans: 0, tin: 0, overlay: true }, t);
      } else if (x.type === 'text') {
        this.drawText(ctx, W, H, x.c, t, preview);
      } else {
        this.applyEffect(ctx, W, H, t, x.c);
      }
    }
    if (preview) this.drawSelection(ctx, W);
    this._preview = false;
    this._transp = prevTransp;
  },

  /** Contorno tracejado dos itens selecionados que aparecem neste quadro; o único selecionado ganha as alças */
  drawSelection(ctx, W) {
    this.selFrame = null;
    if (!Store.selection.length) return;
    const frames = [];
    for (const x of Store.selection) {
      const b = x.type === 'text' ? this.textBoxes.find(y => y.id === x.id)
        : x.type === 'video' || x.type === 'overlay' ? this.clipBoxes.find(y => y.id === x.id) : null;
      if (b) frames.push(b);
    }
    const k = Math.max(1, W / 900);
    for (const b of frames) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
      ctx.filter = 'none';
      ctx.translate(b.cx, b.cy);
      ctx.rotate(b.rot);
      ctx.setLineDash([7 * k, 5 * k]);
      ctx.lineWidth = 2 * k;
      ctx.strokeStyle = '#3b82f6';
      ctx.strokeRect(-b.hw, -b.hh, b.hw * 2, b.hh * 2);
      ctx.restore();
    }
    if (Store.selection.length === 1 && frames.length === 1) this.selFrame = frames[0];
  },

  /** Quadro do conteúdo de um clipe composto no tempo ti (tempo de dentro dele), do tamanho do canvas de destino */
  compFrame(c, ti, W, H, transparent) {
    const d = this._depth + 1;
    if (d > 8) return null;
    const cv = this._compCv[d] || (this._compCv[d] = document.createElement('canvas'));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const prevPreview = this._preview, prevTransp = this._transp;
    this._depth = d;
    try {
      Store.inScope(Store.view(c.comp), () => this.render(cv.getContext('2d'), W, H, ti, false, transparent));
    } catch (e) {
      console.warn('clipe composto', e);
    } finally {
      this._depth = d - 1;
      this._preview = prevPreview;
      this._transp = prevTransp;
    }
    return cv;
  },

  /** Fundo desfocado: o próprio quadro ampliado e borrado atrás do vídeo (barato: reduz, borra e amplia) */
  blurBackdrop(src, iw, ih, W, H, amount) {
    const ds = U.lerp(10, 28, U.clamp(amount, 0, 1));
    const bw = Math.max(8, Math.round(W / ds)), bh = Math.max(8, Math.round(H / ds));
    const bc = this._blurC || (this._blurC = document.createElement('canvas'));
    if (bc.width !== bw || bc.height !== bh) { bc.width = bw; bc.height = bh; }
    const x = bc.getContext('2d');
    const s = Math.max(bw / iw, bh / ih) * 1.1;
    x.filter = 'blur(1.5px)';
    x.clearRect(0, 0, bw, bh);
    try { x.drawImage(src, (bw - iw * s) / 2, (bh - ih * s) / 2, iw * s, ih * s); } catch (e) { /* ignora */ }
    x.filter = 'none';
    x.fillStyle = 'rgba(0,0,0,0.12)';
    x.fillRect(0, 0, bw, bh);
    return bc;
  },

  sourceFor(it) {
    const m = it.media, rt = Store.rt(m.id);
    if (m.type === 'image') return rt.img || null;
    const p = this.players.get(it.clip.id);
    if (p && p.el.readyState >= 2) return p.el;
    return rt.thumbCanvas || null;
  },

  filterCss(c, H) {
    const parts = [];
    const pre = FILTERS[c.filter];
    if (pre && pre.css) parts.push(pre.css);
    const a = c.adjust || {};
    if (a.brightness) parts.push(`brightness(${(1 + a.brightness / 100).toFixed(3)})`);
    if (a.contrast) parts.push(`contrast(${(1 + a.contrast / 100).toFixed(3)})`);
    if (a.saturation) parts.push(`saturate(${(1 + a.saturation / 100).toFixed(3)})`);
    if (a.hue) parts.push(`hue-rotate(${a.hue}deg)`);
    if (a.blur) parts.push(`blur(${((a.blur * H) / 1080).toFixed(2)}px)`);
    return parts.join(' ');
  },

  /**
   * Animação de entrada (side = -1) ou saída (side = 1).
   * q vai de 0 (escondido) a 1 (visível): na entrada cresce com o tempo, na saída diminui até o fim do clipe.
   */
  fx(type, q, st, W, H, side) {
    const p = U.easeOut(q), r = 1 - p;
    switch (type) {
      case 'fade': st.a *= p; break;
      case 'slide': st.dx += r * W * side; break;
      case 'slideR': st.dx -= r * W * side; break;
      case 'up': st.dy -= r * H * side; break;
      case 'down': st.dy += r * H * side; break;
      case 'zoom': st.sc *= 0.3 + 0.7 * p; st.a *= p; break;
      case 'zoomout': st.sc *= 1 + 0.35 * r; st.a *= p; break;
      case 'spin': st.rot += r * 120 * side; st.sc *= 0.5 + 0.5 * p; st.a *= p; break;
      case 'blur': st.blur += r * 36 * (H / 1080); st.a *= Math.min(1, p * 1.6); break;
      case 'bounce': st.sc *= Math.max(0.01, U.easeOutBack(q)); st.a *= Math.min(1, q * 3); break;
      case 'swing': st.rot += 28 * (1 - q) * Math.cos(q * Math.PI * 2.5) * (side < 0 ? -1 : 1); st.a *= Math.min(1, q * 3); break;
      case 'flip': st.sx *= Math.max(0.001, p); st.a *= Math.min(1, q * 4); break;
      case 'wipe': st.wipe = side < 0 ? [0, p] : [1 - p, p]; break;
      case 'drop': st.dy += side < 0 ? -(1 - U.bounceOut(q)) * H : Math.pow(1 - q, 2) * H; st.a *= Math.min(1, q * 4); break;
      default: break;
    }
  },
  /** Animação combo: acontece durante o clipe todo (lt = segundos desde o início, dur = duração) */
  combo(cb, lt, dur, st, W, H) {
    const k = cb.k == null ? 0.6 : cb.k;
    const u = U.clamp(lt / Math.max(0.01, dur), 0, 1);
    switch (cb.type) {
      case 'kenburns': st.sc *= 1 + 0.22 * k * u; break;
      case 'kenout': st.sc *= 1 + 0.22 * k * (1 - u); break;
      case 'panR': st.sc *= 1 + 0.15 * k; st.dx += (u - 0.5) * 0.12 * k * W; break;
      case 'panL': st.sc *= 1 + 0.15 * k; st.dx -= (u - 0.5) * 0.12 * k * W; break;
      case 'pulse': st.sc *= 1 + 0.07 * k * (0.5 - 0.5 * Math.cos(lt * Math.PI * 2 * 1.2)); break;
      case 'swing': st.rot += 6 * k * Math.sin(lt * Math.PI * 2 * 0.7); break;
      case 'shake':
        st.dx += Math.sin(lt * 41) * Math.sin(lt * 23) * 0.015 * k * W;
        st.dy += Math.sin(lt * 37 + 1) * Math.sin(lt * 19) * 0.015 * k * H;
        break;
      case 'float': st.dy += Math.sin(lt * Math.PI * 2 * 0.45) * 0.025 * k * H; break;
      case 'spin': st.rot += lt * 30 * k; break;
      default: break;
    }
  },
  /** Durações efetivas de entrada/saída (nunca se sobrepõem; somem no lado que tem transição) */
  animSpan(c, dur, tin, tout) {
    let en = c.enter && c.enter.type && c.enter.type !== 'none' && !tin ? (c.enter.duration || 0.5) : 0;
    let ex = c.exit && c.exit.type && c.exit.type !== 'none' && !tout ? (c.exit.duration || 0.5) : 0;
    if (en + ex > dur) { const k = dur / (en + ex); en *= k; ex *= k; }
    return { en, ex };
  },

  drawClip(ctx, W, H, it, t, o) {
    const c = it.clip, m = it.media;
    const isComp = m.type === 'compound';
    let src = isComp ? null : this.sourceFor(it);
    if (!src && !isComp) return;
    const lt = t - it.start, rt = it.end - t;
    // valores animados por keyframes (tempo do arquivo de origem)
    const kt = Speed.srcAt(c, lt);
    const v = p => { const x = KF.value(c, p, kt); return x == null ? 0 : x; };
    const opacity = KF.has(c, 'opacity') ? v('opacity') : (c.opacity != null ? c.opacity : 1);
    const zoom = KF.has(c, 'zoom') ? v('zoom') : (c.zoom || 1);
    const px = v('x'), py = v('y'), rotDeg = v('rotate');
    const a0 = o && o.alpha != null ? o.alpha : 1;
    const st = { a: a0, dx: 0, dy: 0, sc: 1, sx: 1, rot: 0, blur: 0, wipe: null };
    const span = this.animSpan(c, it.dur, it.tin, it.trans);
    if (span.en > 0 && lt < span.en) this.fx(c.enter.type, U.clamp(lt / span.en, 0, 1), st, W, H, -1);
    if (span.ex > 0 && rt < span.ex) this.fx(c.exit.type, U.clamp(rt / span.ex, 0, 1), st, W, H, 1);
    if (c.combo && c.combo.type && c.combo.type !== 'none') this.combo(c.combo, U.clamp(lt, 0, it.dur), it.dur, st, W, H);
    if (st.a <= 0.002) return;
    if (isComp) {
      // na trilha principal o conteúdo tem o fundo do projeto; numa camada, o fundo é transparente
      const ti = U.clamp(kt, c.in, Math.max(c.in, Math.min(c.out, m.duration) - 1e-3));
      src = this.compFrame(c, ti, W, H, !!it.overlay);
      if (!src) return;
    }

    const iw = m.width || 1, ih = m.height || 1;
    const rot = (((rotDeg || 0) % 360) + 360) % 360;
    const swap = Math.abs((rot % 180) - 90) < 45;
    const bw = swap ? ih : iw, bh = swap ? iw : ih;
    const base = c.fit === 'fill' ? Math.max(W / bw, H / bh) : Math.min(W / bw, H / bh);
    const s = base * zoom * st.sc;
    const cx = W / 2 + px * W + st.dx, cy = H / 2 + py * H + st.dy;

    // fundo do quadro (somente trilha principal): cor sólida ou o próprio vídeo desfocado
    const cv = c.canvas;
    if (!it.overlay && cv && cv.type && cv.type !== 'none') {
      ctx.save();
      ctx.globalAlpha = U.clamp(st.a, 0, 1);
      if (cv.type === 'color') { ctx.fillStyle = cv.color || '#000'; ctx.fillRect(0, 0, W, H); }
      else if (cv.type === 'blur') ctx.drawImage(this.blurBackdrop(src, iw, ih, W, H, cv.blur), 0, 0, W, H);
      ctx.restore();
    }

    // chroma key: remove a cor de fundo escolhida
    if (c.chroma && c.chroma.on && !this.noChroma) {
      const keyed = Chroma.apply(src, iw, ih, c.chroma);
      if (keyed) src = keyed;
    }

    ctx.save();
    ctx.globalAlpha = U.clamp(st.a * opacity, 0, 1);
    if (it.overlay && c.blend && c.blend !== 'normal') ctx.globalCompositeOperation = c.blend;
    let f = this.filterCss(c, H);
    if (st.blur > 0.3) f = (f ? f + ' ' : '') + `blur(${st.blur.toFixed(1)}px)`;
    if (f) ctx.filter = f;
    ctx.translate(cx, cy);
    if (rot || st.rot) ctx.rotate(((rot + st.rot) * Math.PI) / 180);
    ctx.scale((c.flipH ? -s : s) * st.sx, c.flipV ? -s : s);
    if (st.wipe) {
      ctx.beginPath();
      ctx.rect(-iw / 2 + st.wipe[0] * iw, -ih / 2, Math.max(0, st.wipe[1]) * iw, ih);
      ctx.clip();
    }
    try { ctx.drawImage(src, -iw / 2, -ih / 2, iw, ih); } catch (e) { /* quadro indisponível */ }
    const pre = FILTERS[c.filter];
    if (pre && pre.tint && !(c.chroma && c.chroma.on)) {
      ctx.filter = 'none';
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = pre.tint;
      ctx.fillRect(-iw / 2, -ih / 2, iw, ih);
    }
    const vg = c.adjust && c.adjust.vignette;
    if (vg > 0 && it.overlay && !(c.chroma && c.chroma.on)) {
      // numa camada a vinheta fica dentro do próprio clipe (ele pode estar menor, girado ou com mesclagem)
      ctx.filter = 'none';
      const g = ctx.createRadialGradient(0, 0, Math.min(iw, ih) * 0.3, 0, 0, Math.hypot(iw, ih) / 2);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${(0.9 * vg).toFixed(3)})`);
      ctx.fillStyle = g;
      ctx.fillRect(-iw / 2, -ih / 2, iw, ih);
    }
    ctx.restore();
    if (this._preview) {
      this.clipBoxes.push({ id: c.id, type: it.overlay ? 'overlay' : 'video', cx, cy, hw: (iw * s) / 2, hh: (ih * s) / 2, rot: (rot * Math.PI) / 180 });
    }

    const vig = c.adjust && c.adjust.vignette;
    if (vig > 0 && !it.overlay) {
      ctx.save();
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${(0.9 * vig).toFixed(3)})`);
      ctx.globalAlpha = U.clamp(st.a, 0, 1);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  },

  layer(i, W, H) {
    const set = this._lyr[this._depth] || (this._lyr[this._depth] = [document.createElement('canvas'), document.createElement('canvas')]);
    const L = set[i];
    if (L.width !== W || L.height !== H) { L.width = W; L.height = H; }
    return L;
  },
  paintLayer(i, W, H, it, t) {
    const L = this.layer(i, W, H);
    const x = L.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    x.filter = 'none';
    if (this._transp) x.clearRect(0, 0, W, H);
    else {
      x.fillStyle = Store.state.project.bg || '#000';
      x.fillRect(0, 0, W, H);
    }
    this.drawClip(x, W, H, it, t);
    return L;
  },

  dissolveMask(p) {
    if (!this.noise) {
      const w = 160, hh = 90;
      this.noise = new Float32Array(w * hh);
      for (let i = 0; i < this.noise.length; i++) this.noise[i] = Math.random();
      this.maskCanvas = document.createElement('canvas');
      this.maskCanvas.width = w;
      this.maskCanvas.height = hh;
      this.maskData = this.maskCanvas.getContext('2d').createImageData(w, hh);
    }
    const d = this.maskData.data, soft = 0.18, th = p * (1 + soft);
    for (let i = 0; i < this.noise.length; i++) {
      d[i * 4 + 3] = U.clamp((th - this.noise[i]) / soft, 0, 1) * 255;
    }
    this.maskCanvas.getContext('2d').putImageData(this.maskData, 0, 0);
    return this.maskCanvas;
  },

  drawTransition(ctx, W, H, A, B, p, t) {
    p = U.clamp(p, 0, 1);
    const e = U.easeInOut(p);
    const tr = A.clip.transition || {};
    const dir = tr.direction || 'left';
    const vx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const vy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    // caminho principal: shader na GPU
    const gpu = tr.type && tr.type !== 'none'
      ? FX.transition(tr.type, this.paintLayer(0, W, H, A, t), this.paintLayer(1, W, H, B, t), p, [vx, vy], W, H)
      : null;
    if (gpu) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(gpu, 0, 0, W, H);
      ctx.restore();
      return;
    }
    ctx.save();
    switch (tr.type) {
      case 'white':
      case 'black': {
        ctx.fillStyle = tr.type === 'white' ? '#fff' : '#000';
        ctx.fillRect(0, 0, W, H);
        if (p < 0.5) {
          ctx.globalAlpha = 1 - U.easeInOut(p * 2);
          ctx.drawImage(this.paintLayer(0, W, H, A, t), 0, 0);
        } else {
          ctx.globalAlpha = U.easeInOut(p * 2 - 1);
          ctx.drawImage(this.paintLayer(1, W, H, B, t), 0, 0);
        }
        break;
      }
      case 'fade': {
        ctx.drawImage(this.paintLayer(0, W, H, A, t), 0, 0);
        ctx.globalAlpha = e;
        ctx.drawImage(this.paintLayer(1, W, H, B, t), 0, 0);
        break;
      }
      case 'dissolve': {
        ctx.drawImage(this.paintLayer(0, W, H, A, t), 0, 0);
        const LB = this.paintLayer(1, W, H, B, t);
        const x = LB.getContext('2d');
        x.globalCompositeOperation = 'destination-in';
        x.imageSmoothingEnabled = true;
        x.drawImage(this.dissolveMask(p), 0, 0, W, H);
        x.globalCompositeOperation = 'source-over';
        ctx.drawImage(LB, 0, 0);
        break;
      }
      case 'slide': {
        ctx.drawImage(this.paintLayer(0, W, H, A, t), vx * e * W, vy * e * H);
        ctx.drawImage(this.paintLayer(1, W, H, B, t), vx * (e - 1) * W, vy * (e - 1) * H);
        break;
      }
      case 'wipe': {
        ctx.drawImage(this.paintLayer(0, W, H, A, t), 0, 0);
        ctx.beginPath();
        if (vx < 0) ctx.rect(W * (1 - e), 0, W * e, H);
        else if (vx > 0) ctx.rect(0, 0, W * e, H);
        else if (vy < 0) ctx.rect(0, H * (1 - e), W, H * e);
        else ctx.rect(0, 0, W, H * e);
        ctx.clip();
        ctx.drawImage(this.paintLayer(1, W, H, B, t), 0, 0);
        break;
      }
      case 'zoom': {
        const LA = this.paintLayer(0, W, H, A, t);
        const sa = 1 + 0.8 * e;
        ctx.drawImage(LA, (W - W * sa) / 2, (H - H * sa) / 2, W * sa, H * sa);
        const LB = this.paintLayer(1, W, H, B, t);
        const sb = 1.5 - 0.5 * e;
        ctx.globalAlpha = e;
        ctx.drawImage(LB, (W - W * sb) / 2, (H - H * sb) / 2, W * sb, H * sb);
        break;
      }
      case 'circle': {
        ctx.drawImage(this.paintLayer(0, W, H, A, t), 0, 0);
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, (e * Math.hypot(W, H)) / 2 + 0.5, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(this.paintLayer(1, W, H, B, t), 0, 0);
        break;
      }
      default: {
        // reserva para os tipos que só existem na GPU: dissolver simples
        ctx.drawImage(this.paintLayer(0, W, H, A, t), 0, 0);
        ctx.globalAlpha = e;
        ctx.drawImage(this.paintLayer(1, W, H, B, t), 0, 0);
      }
    }
    ctx.restore();
  },

  /** Pulso da batida (1 na batida, decai em ~0,3 s) ou -1 se não houver batidas marcadas */
  beatPulse(t) {
    let any = false, last = -Infinity;
    for (const a of Store.state.audio) {
      for (const b of Beats.timeline(a)) {
        any = true;
        if (b.t <= t && b.t > last) last = b.t;
      }
    }
    if (!any) return -1;
    return last === -Infinity ? 0 : Math.exp(-(t - last) * 9);
  },

  /** Aplica um efeito sobre o que já foi desenhado (a trilha principal e as camadas abaixo dele) */
  applyEffect(ctx, W, H, t, e) {
    {
      const def = EFFECT_MAP[e.type];
      if (!def) return;
      const sp = e.speed || 1;
      const local = (t - e.start) * sp;
      const u = { t: local, dur: e.duration * sp, k: e.intensity == null ? 0.6 : e.intensity, bp: def.beat ? this.beatPulse(t) : -1 };
      // conteúdo transparente (clipe composto numa camada): o efeito não pode preencher o que está vazio
      let mask = null;
      if (this._transp) {
        mask = this._maskCv || (this._maskCv = document.createElement('canvas'));
        if (mask.width !== W || mask.height !== H) { mask.width = W; mask.height = H; }
        const mx = mask.getContext('2d');
        mx.globalCompositeOperation = 'copy';
        mx.drawImage(ctx.canvas, 0, 0, W, H);
        mx.globalCompositeOperation = 'source-over';
      }
      const out = FX.effect(e.type, ctx.canvas, W, H, u);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = 'none';
      if (out) {
        ctx.globalCompositeOperation = 'copy';
        ctx.drawImage(out, 0, 0, W, H);
      } else {
        // sem WebGL: só os fades funcionam (desenhados em 2D)
        const f = U.clamp(local / u.dur, 0, 1);
        const fades = { fadein: ['#000', 1 - f], fadeout: ['#000', f], fromwhite: ['#fff', 1 - f], towhite: ['#fff', f] };
        const fd = fades[e.type];
        if (fd) { ctx.globalAlpha = fd[1]; ctx.fillStyle = fd[0]; ctx.fillRect(0, 0, W, H); }
      }
      if (mask) {
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'destination-in';
        ctx.drawImage(mask, 0, 0, W, H);
      }
      ctx.restore();
    }
  },

  drawText(ctx, W, H, c, t, preview) {
    const lt = t - c.start, rt = c.start + c.duration - t;
    const s = Math.min(W, H) / 1080;
    const size = Math.max(1, c.size * s);
    let a = 1, dy = 0, sc = 1, chars = Infinity;
    const en = c.enter || {}, ex = c.exit || {};
    if (en.type && en.type !== 'none' && lt < en.duration) {
      const q = U.clamp(lt / en.duration, 0, 1), p = U.easeOut(q);
      if (en.type === 'fade') a *= p;
      else if (en.type === 'slide') { a *= p; dy += (1 - p) * size * 1.2; }
      else if (en.type === 'pop') { a *= Math.min(1, q * 2.5); sc *= 0.3 + 0.7 * U.easeOutBack(q); }
      else if (en.type === 'type') chars = Math.floor(q * String(c.text).length + 0.5);
    }
    if (ex.type && ex.type !== 'none' && rt < ex.duration) {
      const q = U.clamp(rt / ex.duration, 0, 1), p = U.easeOut(q);
      if (ex.type === 'fade') a *= p;
      else if (ex.type === 'slide') { a *= p; dy -= (1 - p) * size * 1.2; }
      else if (ex.type === 'pop') { a *= p; sc *= 0.5 + 0.5 * p; }
    }

    ctx.save();
    ctx.font = `${c.italic ? 'italic ' : ''}${c.bold ? 700 : 400} ${size}px ${fontStack(c.font)}`;
    const lines = String(c.text || '').split('\n');
    const lh = size * 1.22;
    const widths = lines.map(l => ctx.measureText(l).width);
    const bw = Math.max(size * 0.5, ...widths), bh = lh * lines.length;
    const pad = c.bg ? size * 0.38 : size * 0.12;
    // valores animados por keyframes (tempo relativo ao início do texto)
    const kv = (p, d) => { const x = KF.value(c, p, lt); return x == null ? d : x; };
    const kscale = kv('scale', 1), krot = kv('rotate', 0);
    a *= kv('opacity', 1);
    sc *= kscale;
    const cx = kv('x', 0.5) * W, cy = kv('y', 0.5) * H;
    const hw = (bw / 2 + pad) * kscale, hh = (bh / 2 + pad) * kscale;
    if (preview) this.textBoxes.push({ id: c.id, type: 'text', cx, cy, hw, hh, rot: (krot * Math.PI) / 180, x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2 });

    if (a > 0.002) {
      ctx.translate(cx, cy + dy);
      if (krot) ctx.rotate((krot * Math.PI) / 180);
      ctx.scale(sc, sc);
      ctx.globalAlpha = U.clamp(a, 0, 1);
      if (c.bg) {
        ctx.fillStyle = U.hexA(c.bgColor, c.bgOpacity != null ? c.bgOpacity : 0.6);
        const rx = -bw / 2 - pad, ry = -bh / 2 - pad * 0.7, rw = bw + pad * 2, rh = bh + pad * 1.4, r = size * 0.22;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, r);
        else ctx.rect(rx, ry, rw, rh);
        ctx.fill();
      }
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      let remaining = chars;
      lines.forEach((line, i) => {
        let txt = line;
        if (remaining !== Infinity) {
          txt = line.slice(0, Math.max(0, remaining));
          remaining -= line.length + 1;
        }
        if (!txt) return;
        const w = widths[i];
        const x = c.align === 'left' ? -bw / 2 : c.align === 'right' ? bw / 2 - w : -w / 2;
        const y = -bh / 2 + lh * (i + 0.5);
        if (c.shadow || c.glow) {
          ctx.shadowColor = c.glow ? c.color : 'rgba(0,0,0,0.55)';
          ctx.shadowBlur = c.glow ? size * 0.45 : size * 0.16;
          ctx.shadowOffsetY = c.glow ? 0 : size * 0.04;
        }
        if (c.outline) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(1, size * 0.09);
          ctx.strokeStyle = c.outlineColor || '#000';
          ctx.strokeText(txt, x, y);
          ctx.shadowColor = 'transparent';
        }
        ctx.fillStyle = c.color || '#fff';
        ctx.fillText(txt, x, y);
        if (c.glow) { ctx.shadowBlur = size * 0.14; ctx.fillText(txt, x, y); }
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
      });
    }
    ctx.restore();
  },
};
