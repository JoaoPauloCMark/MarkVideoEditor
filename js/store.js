'use strict';
/* Estado do projeto, histórico (desfazer/refazer) e ações de edição */

const DEFAULT_ADJUST = { brightness: 0, contrast: 0, saturation: 0, hue: 0, blur: 0, vignette: 0 };
const VISUAL_PROPS = ['fit', 'zoom', 'x', 'y', 'rotate', 'flipH', 'flipV', 'opacity', 'filter', 'adjust', 'canvas', 'blend', 'chroma'];

const Store = {
  state: null,
  runtime: {},            // dados de execução por mídia (urls, miniaturas, ondas)
  _sel: null,             // item principal da seleção (o que aparece no inspetor)
  selection: [],          // todos os selecionados: [{ type, id }] (Ctrl + clique ou arrastar uma caixa)
  get sel() { return this._sel; },
  set sel(v) { this._sel = v || null; this.selection = v ? [v] : []; },
  /** Camadas livres acima da trilha principal: vídeos/fotos, textos e efeitos dividem as mesmas camadas */
  FREE: ['overlay', 'text', 'effect'],
  ui: { leftView: 'media', tab: { video: 'video', overlay: 'video', text: 'text', audio: 'audio', effect: 'effect' }, effTab: 'effects' },
  undoStack: [],
  redoStack: [],
  _ck: { key: null, time: 0 },
  _subs: [],

  init() { this.state = this.blank(); },
  blank() {
    return {
      project: { name: 'Meu vídeo', aspect: '16:9', bg: '#000000' },
      media: [], video: [], overlay: [], text: [], audio: [], effects: [],
    };
  },

  on(fn) { this._subs.push(fn); },
  changed(src = 'app') {
    for (const fn of this._subs) {
      try { fn(src); } catch (e) { console.error(e); }
    }
  },

  /* ---------- Histórico ---------- */
  snap() {
    const s = this.state;
    return JSON.stringify({ project: s.project, video: s.video, overlay: s.overlay, text: s.text, audio: s.audio, effects: s.effects });
  },
  /** Salva um ponto de desfazer. Chamadas seguidas com a mesma chave (ex.: arrastar um slider) viram um único passo. */
  checkpoint(key = null) {
    const now = performance.now();
    if (key && key === this._ck.key && now - this._ck.time < 1200) { this._ck.time = now; return; }
    this._ck = { key, time: now };
    this.undoStack.push(this.snap());
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack.length = 0;
  },
  restore(json) {
    const o = JSON.parse(json);
    const has = id => this.state.media.some(m => m.id === id);
    this.state.project = o.project;
    this.state.video = o.video.filter(c => has(c.mediaId));
    this.state.overlay = (o.overlay || []).filter(c => has(c.mediaId));
    this.state.text = o.text;
    this.state.audio = o.audio.filter(c => has(c.mediaId));
    this.state.effects = o.effects || [];
    this.pruneSel();
  },
  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snap());
    this.restore(this.undoStack.pop());
    this._ck.key = null;
    this.changed('history');
    return true;
  },
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snap());
    this.restore(this.redoStack.pop());
    this._ck.key = null;
    this.changed('history');
    return true;
  },

  /* ---------- Consultas ---------- */
  media(id) { return this.state.media.find(m => m.id === id) || null; },
  rt(id) { return this.runtime[id] || (this.runtime[id] = {}); },
  list(type) {
    const s = this.state;
    return type === 'video' ? s.video : type === 'overlay' ? s.overlay : type === 'text' ? s.text : type === 'audio' ? s.audio : type === 'effect' ? s.effects : [];
  },
  getSel() {
    if (!this.sel) return null;
    return this.list(this.sel.type).find(c => c.id === this.sel.id) || null;
  },
  isSel(type, id) { return this.selection.some(x => x.type === type && x.id === id); },
  select(type, id) {
    if (type && this.selection.length === 1 && this.isSel(type, id)) return;
    if (!type && !this.selection.length) return;
    this.sel = type ? { type, id } : null;
    this.changed('select');
  },
  /** Ctrl + clique: põe ou tira um item da seleção */
  toggleSel(type, id) {
    const i = this.selection.findIndex(x => x.type === type && x.id === id);
    if (i >= 0) {
      this.selection.splice(i, 1);
      this._sel = this.selection[this.selection.length - 1] || null;
    } else {
      this.selection.push({ type, id });
      this._sel = { type, id };
    }
    this.changed('select');
  },
  setSelection(list) {
    const out = [];
    for (const x of list) if (!out.some(y => y.type === x.type && y.id === x.id)) out.push({ type: x.type, id: x.id });
    this.selection = out;
    this._sel = out[out.length - 1] || null;
    this.changed('select');
  },
  selectAll() {
    const all = [];
    for (const type of ['video', 'overlay', 'text', 'effect', 'audio']) for (const c of this.list(type)) all.push({ type, id: c.id });
    this.setSelection(all);
  },
  /** Itens selecionados que ainda existem: [{ type, c }] */
  selItems() {
    return this.selection.map(x => ({ type: x.type, c: this.list(x.type).find(c => c.id === x.id) })).filter(x => x.c);
  },
  pruneSel() {
    this.selection = this.selection.filter(x => this.list(x.type).some(c => c.id === x.id));
    const p = this._sel;
    this._sel = p && this.selection.some(x => x.type === p.type && x.id === p.id) ? p : this.selection[this.selection.length - 1] || null;
  },

  /** Posição de cada clipe da trilha principal (os clipes ficam em sequência, sem espaços). */
  layout() {
    const out = [];
    let t = 0;
    for (const c of this.state.video) {
      const m = this.media(c.mediaId);
      if (!m) continue;
      const dur = Speed.dur(c);
      out.push({ clip: c, media: m, start: t, end: t + dur, dur, trans: 0, tin: 0 });
      t += dur;
    }
    for (let i = 0; i < out.length - 1; i++) {
      const tr = out[i].clip.transition;
      if (tr && tr.type && tr.type !== 'none') {
        out[i].trans = Math.min(tr.duration || 0.8, out[i].dur, out[i + 1].dur);
        out[i + 1].tin = out[i].trans;
      }
    }
    return out;
  },
  audioDur(c) { return Math.max(0, (c.out - c.in) / (c.speed || 1)); },
  clipDur(type, c) {
    if (type === 'video' || type === 'overlay') return Speed.dur(c);
    if (type === 'text' || type === 'effect') return c.duration;
    return this.audioDur(c);
  },
  duration() {
    const L = this.layout();
    let d = L.length ? L[L.length - 1].end : 0;
    for (const c of this.state.overlay) d = Math.max(d, c.start + Speed.dur(c));
    for (const c of this.state.text) d = Math.max(d, c.start + c.duration);
    for (const c of this.state.effects) d = Math.max(d, c.start + c.duration);
    for (const c of this.state.audio) d = Math.max(d, c.start + this.audioDur(c));
    return d;
  },
  itemAt(t) {
    const L = this.layout();
    if (!L.length) return null;
    const last = L[L.length - 1];
    return L.find(it => t >= it.start && t < it.end) || (Math.abs(t - last.end) < 1e-3 ? last : null);
  },
  range(type, c) {
    if (type === 'video') {
      const it = this.layout().find(i => i.clip.id === c.id);
      return it ? [it.start, it.end] : [0, 0];
    }
    return [c.start, c.start + this.clipDur(type, c)];
  },
  isUsed(mid) {
    const s = this.state;
    return s.video.some(c => c.mediaId === mid) || s.overlay.some(c => c.mediaId === mid) || s.audio.some(c => c.mediaId === mid);
  },
  isEmpty() {
    const s = this.state;
    return !s.video.length && !s.overlay.length && !s.text.length && !s.audio.length && !s.effects.length;
  },

  /* ---------- Fábricas ---------- */
  normalizeVideo(c) {
    return Object.assign({
      speed: 1, volume: 1, muted: false, audioFadeIn: 0, audioFadeOut: 0,
      fit: 'fit', zoom: 1, x: 0, y: 0, rotate: 0, flipH: false, flipV: false, opacity: 1,
      filter: 'none', kf: {}, curve: null, blend: 'normal',
      canvas: { type: 'none', blur: 0.5, color: '#000000' },
      chroma: { on: false, color: '#00ff00', sim: 0.25, smooth: 0.08, spill: 0.2 },
      transition: { type: 'none', duration: 0.8, direction: 'left' },
      enter: { type: 'none', duration: 0.5 },
      exit: { type: 'none', duration: 0.5 },
      combo: { type: 'none', k: 0.6 },
    }, c, { adjust: Object.assign({}, DEFAULT_ADJUST, c.adjust) });
  },
  normalizeText(c) {
    return Object.assign({ scale: 1, rotate: 0, opacity: 1, kf: {} }, c);
  },
  normalizeAudio(c) {
    return Object.assign({ speed: 1, volume: 1, fadeIn: 0, fadeOut: 0, beats: { on: false, gear: 1 }, marks: [] }, c);
  },
  newVideoClip(m) {
    return this.normalizeVideo({
      id: U.uid('v'), mediaId: m.id,
      in: 0, out: m.type === 'image' ? 5 : m.duration,
    });
  },
  newOverlayClip(m, start) {
    return this.normalizeVideo({
      id: U.uid('o'), mediaId: m.id, start: Math.max(0, start || 0),
      in: 0, out: m.type === 'image' ? 5 : m.duration,
      zoom: 0.5, x: 0.2, y: -0.18, layer: 0,
    });
  },
  newAudioClip(m, start) {
    return this.normalizeAudio({ id: U.uid('a'), mediaId: m.id, start: Math.max(0, start || 0), in: 0, out: m.duration });
  },
  newTextClip(style, start) {
    return this.normalizeText(Object.assign({
      id: U.uid('t'), start: Math.max(0, start || 0), duration: 3,
      text: 'Seu texto aqui', font: 'Segoe UI', size: 80, color: '#ffffff',
      bold: false, italic: false, align: 'center',
      bg: false, bgColor: '#000000', bgOpacity: 0.6,
      outline: false, outlineColor: '#000000', shadow: false, glow: false,
      x: 0.5, y: 0.5,
      enter: { type: 'fade', duration: 0.5 },
      exit: { type: 'fade', duration: 0.5 },
    }, U.clone(style || {})));
  },

  /* ---------- Ações ---------- */
  addToTimeline(m, opts = {}) {
    if (!m) return null;
    if (m.type === 'audio') return this.addAudioClip(m, opts.time != null ? opts.time : 0);
    return this.addVideoClip(m, opts.index);
  },
  addVideoClip(m, index) {
    this.checkpoint();
    const c = this.newVideoClip(m);
    const V = this.state.video;
    V.splice(index == null ? V.length : U.clamp(index, 0, V.length), 0, c);
    this.sel = { type: 'video', id: c.id };
    this.changed('timeline');
    return c;
  },
  /**
   * Adiciona um vídeo/foto numa camada de sobreposição.
   * Sem camada: usa a primeira camada livre naquele tempo (ou cria uma nova).
   * Com camada: encaixa no espaço livre mais próximo dela (clipes não se encavalam na mesma camada).
   */
  addOverlay(m, start, layer) {
    if (!m || m.type === 'audio') return null;
    const dur = m.type === 'image' ? 5 : m.duration;
    start = Math.max(0, start || 0);
    const L = layer == null ? this.topSlot(start, dur) : layer;
    const s = this.freeStart(L, start, dur);
    this.checkpoint();
    const c = this.newOverlayClip(m, s);
    c.layer = L;
    this.ensureLayers(L);
    this.state.overlay.push(c);
    this.sel = { type: 'overlay', id: c.id };
    this.changed('timeline');
    return c;
  },

  /* ---------- Camadas (vídeos/fotos, textos e efeitos, como no CapCut) ---------- */
  overlayLayers() {
    let n = this.state.project.layers || 1;
    for (const type of this.FREE) for (const c of this.list(type)) n = Math.max(n, (c.layer || 0) + 1);
    return n;
  },
  ensureLayers(layer) {
    if (layer + 1 > (this.state.project.layers || 1)) this.state.project.layers = layer + 1;
  },
  /** Itens de uma camada: [{ type, c, s, e }]. except: um id ou uma lista de ids a ignorar */
  layerItems(layer, except) {
    const ex = except == null ? null : Array.isArray(except) ? except : [except];
    const out = [];
    for (const type of this.FREE) {
      for (const c of this.list(type)) {
        if ((c.layer || 0) !== layer || (ex && ex.includes(c.id))) continue;
        out.push({ type, c, s: c.start, e: c.start + this.clipDur(type, c) });
      }
    }
    return out;
  },
  layerClips(layer, except) { return this.layerItems(layer, except).map(x => x.c); },
  fits(layer, s, dur, except) {
    return this.layerItems(layer, except).every(x => s + dur <= x.s + 1e-4 || s >= x.e - 1e-4);
  },
  /** Início mais próximo de s em que um item de duração dur cabe na camada sem encavalar */
  freeStart(layer, s, dur, except) {
    s = Math.max(0, s);
    if (this.fits(layer, s, dur, except)) return s;
    const items = this.layerItems(layer, except);
    let best = null, bd = Infinity;
    for (const x of items) {
      for (const v of [x.e, x.s - dur]) {
        if (v < -1e-6) continue;
        const vv = Math.max(0, v);
        if (this.fits(layer, vv, dur, except) && Math.abs(vv - s) < bd) { bd = Math.abs(vv - s); best = vv; }
      }
    }
    if (best != null) return best;
    return Math.max(0, ...items.map(x => x.e));
  },
  firstFreeLayer(s, dur, except) {
    const n = this.overlayLayers();
    for (let l = 0; l < n; l++) if (this.fits(l, s, dur, except)) return l;
    return n;
  },
  /** Camada logo acima de tudo o que existe nesse trecho de tempo: o item novo aparece na frente */
  topSlot(s, dur, except) {
    let top = -1;
    const n = this.overlayLayers();
    for (let l = 0; l < n; l++) if (!this.fits(l, s, dur, except)) top = l;
    return top + 1;
  },
  /** Um grupo de itens pode andar dt segundos sem encavalar em ninguém? items: [{ type, c, s0 }] */
  canShift(items, dt) {
    const ids = items.map(x => x.c.id);
    return items.every(x => {
      const s = x.s0 + dt;
      if (s < -1e-6) return false;
      if (!this.FREE.includes(x.type)) return true;
      return this.fits(x.c.layer || 0, s, this.clipDur(x.type, x.c), ids);
    });
  },
  addLayer() {
    this.checkpoint();
    this.state.project.layers = this.overlayLayers() + 1;
    this.changed('timeline');
  },
  removeLayer(layer) {
    if (this.layerItems(layer).length) return false;
    const n = this.overlayLayers();
    if (n <= 1) return false;
    this.checkpoint();
    for (const type of this.FREE) for (const c of this.list(type)) if ((c.layer || 0) > layer) c.layer--;
    this.state.project.layers = n - 1;
    this.changed('timeline');
    return true;
  },
  /** Leva um clipe da trilha principal para uma camada de sobreposição */
  moveToOverlay(id, layer, start) {
    const V = this.state.video;
    const c = V.find(x => x.id === id);
    if (!c) return;
    const dur = Speed.dur(c);
    this.checkpoint();
    V.splice(V.indexOf(c), 1);
    c.layer = layer;
    c.start = this.freeStart(layer, start, dur, c.id);
    c.transition = Object.assign({}, c.transition, { type: 'none' });
    this.ensureLayers(layer);
    this.state.overlay.push(c);
    this.sel = { type: 'overlay', id: c.id };
    this.changed('timeline');
  },
  /** Move um vídeo/foto, texto ou efeito para outra camada/tempo */
  moveOverlay(id, layer, start) { this.moveFree('overlay', id, layer, start); },
  moveFree(type, id, layer, start) {
    const c = this.list(type).find(x => x.id === id);
    if (!c) return;
    const s = this.freeStart(layer, start, this.clipDur(type, c), c.id);
    if ((c.layer || 0) === layer && Math.abs(c.start - s) < 1e-4) return;
    this.checkpoint();
    c.layer = layer;
    c.start = s;
    this.ensureLayers(layer);
    this.changed('timeline');
  },
  /** Leva um clipe de sobreposição para a trilha principal, na posição index */
  moveToMain(id, index) {
    const O = this.state.overlay;
    const c = O.find(x => x.id === id);
    if (!c) return;
    this.checkpoint();
    O.splice(O.indexOf(c), 1);
    delete c.start;
    delete c.layer;
    c.blend = 'normal';
    const V = this.state.video;
    V.splice(U.clamp(index, 0, V.length), 0, c);
    this.sel = { type: 'video', id: c.id };
    this.changed('timeline');
  },
  /**
   * Projetos antigos: sobreposições, textos e efeitos sem camada ganham camadas sem encavalar,
   * mantendo a ordem de desenho de antes (sobreposições, efeitos de vídeo, textos, efeitos por cima).
   */
  migrateLayers() {
    const pending = [], placed = [];
    for (const type of this.FREE) {
      for (const c of this.list(type)) {
        if (c.layer == null) pending.push({ type, c });
        else placed.push({ l: c.layer, s: c.start, e: c.start + this.clipDur(type, c) });
      }
    }
    if (!pending.length) return;
    const group = x => (x.type === 'overlay' ? 0 : x.type === 'text' ? 2 : EFFECT_MAP[x.c.type] && EFFECT_MAP[x.c.type].layer === 'top' ? 3 : 1);
    for (let g = 0; g < 4; g++) {
      const items = pending.filter(x => group(x) === g).sort((a, b) => a.c.start - b.c.start);
      if (!items.length) continue;
      const min = g === 0 || !placed.length ? 0 : Math.max(...placed.map(p => p.l)) + 1;
      for (const x of items) {
        const s = x.c.start, e = s + this.clipDur(x.type, x.c);
        let l = min;
        while (placed.some(p => p.l === l && s < p.e - 1e-4 && p.s < e - 1e-4)) l++;
        x.c.layer = l;
        placed.push({ l, s, e });
      }
    }
    for (const x of pending) this.ensureLayers(x.c.layer);
  },

  /* ---------- Arrastar e soltar: transições e animações ---------- */
  setTransition(clipId, type) {
    const c = this.state.video.find(x => x.id === clipId);
    if (!c) return;
    this.checkpoint();
    c.transition = Object.assign({ duration: 0.8, direction: 'left' }, c.transition, { type });
    this.sel = { type: 'video', id: c.id };
    this.ui.tab.video = 'transitions';
    this.changed('timeline');
  },
  /** kind: 'in' (entrada) | 'out' (saída) | 'combo' (durante o clipe todo) */
  applyAnim(type, clipId, kind, anim) {
    const c = this.list(type).find(x => x.id === clipId);
    if (!c) return false;
    if (type === 'text') {
      if (kind === 'combo') { U.toast('Animações combo são para vídeos e fotos', 'info'); return false; }
      const map = { none: 'none', fade: 'fade', up: 'slide', down: 'slide', slide: 'slide', slideR: 'slide', zoom: 'pop', zoomout: 'pop', bounce: 'pop' };
      const t = map[anim] || 'fade';
      this.checkpoint();
      if (kind === 'in') c.enter = Object.assign({ duration: 0.5 }, c.enter, { type: t });
      else c.exit = Object.assign({ duration: 0.5 }, c.exit, { type: t });
      this.sel = { type, id: c.id };
      this.ui.tab.text = 'anim';
      this.changed('timeline');
      return true;
    }
    if (type !== 'video' && type !== 'overlay') return false;
    this.checkpoint();
    if (kind === 'in') c.enter = Object.assign({ duration: 0.6 }, c.enter, { type: anim });
    else if (kind === 'out') c.exit = Object.assign({ duration: 0.6 }, c.exit, { type: anim });
    else c.combo = Object.assign({ k: 0.6 }, c.combo, { type: anim });
    this.sel = { type, id: c.id };
    this.ui.tab[type] = 'anim';
    this.changed('timeline');
    return true;
  },
  addAudioClip(m, start) {
    this.checkpoint();
    const c = this.newAudioClip(m, start);
    this.state.audio.push(c);
    this.sel = { type: 'audio', id: c.id };
    this.changed('timeline');
    return c;
  },
  /** Efeitos ficam numa camada: valem para tudo o que está abaixo deles */
  addEffect(type, start, duration, layer) {
    const def = EFFECT_MAP[type];
    if (!def) return null;
    const dur = duration || def.dur;
    start = Math.max(0, start || 0);
    const L = layer == null ? this.topSlot(start, dur) : layer;
    this.checkpoint();
    const c = { id: U.uid('e'), type, start: this.freeStart(L, start, dur), duration: dur, intensity: 0.6, speed: 1, layer: L };
    this.ensureLayers(L);
    this.state.effects.push(c);
    this.sel = { type: 'effect', id: c.id };
    this.changed('timeline');
    return c;
  },
  /** Fade do preto no começo e/ou fade para o preto no fim do vídeo */
  addFades(which, dur = 1) {
    const total = this.duration();
    if (total <= 0) { U.toast('Adicione clipes à linha do tempo primeiro', 'info'); return; }
    this.checkpoint();
    const d = Math.min(dur, total / 2);
    const E = this.state.effects;
    const put = (type, start) => {
      const l = this.topSlot(start, d);
      this.ensureLayers(l);
      E.push({ id: U.uid('e'), type, start, duration: d, intensity: 1, speed: 1, layer: l });
    };
    if (which !== 'end' && !E.some(e => e.type === 'fadein' && e.start < 0.05)) put('fadein', 0);
    if (which !== 'start' && !E.some(e => e.type === 'fadeout' && Math.abs(e.start + e.duration - total) < 0.05)) put('fadeout', total - d);
    this.changed('timeline');
  },
  addText(style, start, layer) {
    const c = this.newTextClip(style, start);
    const L = layer == null ? this.topSlot(c.start, c.duration) : layer;
    c.start = this.freeStart(L, c.start, c.duration);
    c.layer = L;
    this.checkpoint();
    this.ensureLayers(L);
    this.state.text.push(c);
    this.sel = { type: 'text', id: c.id };
    this.changed('timeline');
    return c;
  },

  /** Divide um clipe no tempo t da linha do tempo. Retorna [a, b] (sem checkpoint). */
  splitClip(type, c, t) {
    const list = this.list(type);
    const b = U.clone(c);
    b.id = U.uid(type[0]);
    const [start] = this.range(type, c);
    if (type === 'video' || type === 'overlay') {
      const cut = Speed.srcAt(c, t - start);
      if (Speed.pts(c)) {
        const u = U.clamp((cut - c.in) / (c.out - c.in), 0, 1);
        const full = U.clone(c.curve);
        c.curve = Object.assign({}, full, { pts: Speed.sub({ curve: full }, 0, u), k: 1 });
        b.curve = Object.assign({}, full, { pts: Speed.sub({ curve: full }, u, 1), k: 1 });
      }
      b.in = cut; c.out = cut;
      if (type === 'overlay') b.start = t;
      b.enter = Object.assign({}, b.enter, { type: 'none' });
      c.exit = Object.assign({}, c.exit, { type: 'none' });
      if (type === 'video') c.transition = Object.assign({}, c.transition, { type: 'none' });
      b.audioFadeIn = 0; c.audioFadeOut = 0;
    } else if (type === 'effect') {
      const d1 = t - c.start;
      b.start = t; b.duration = c.duration - d1; c.duration = d1;
    } else if (type === 'text') {
      const d1 = t - c.start;
      b.start = t; b.duration = c.duration - d1; c.duration = d1;
      KF.shift(b, -d1);
      b.enter = Object.assign({}, b.enter, { type: 'none' });
      c.exit = Object.assign({}, c.exit, { type: 'none' });
    } else {
      const cut = c.in + (t - c.start) * (c.speed || 1);
      b.start = t; b.in = cut; c.out = cut;
      c.fadeOut = 0; b.fadeIn = 0;
    }
    list.splice(list.indexOf(c) + 1, 0, b);
    return [c, b];
  },
  split(t) {
    const eps = 0.05;
    let type = null, c = null;
    const sc = this.getSel();
    if (sc) {
      const [a, b] = this.range(this.sel.type, sc);
      if (t > a + eps && t < b - eps) { type = this.sel.type; c = sc; }
    }
    if (!c) {
      const it = this.itemAt(t);
      if (it && t > it.start + eps && t < it.end - eps) { type = 'video'; c = it.clip; }
    }
    if (!c) {
      U.toast('Posicione o cursor sobre um clipe para dividir', 'info');
      return false;
    }
    this.checkpoint();
    const [, b] = this.splitClip(type, c, t);
    this.sel = { type, id: b.id };
    this.changed('timeline');
    return true;
  },
  deleteSel() {
    const items = this.selItems();
    if (!items.length) return false;
    this.checkpoint();
    for (const { type, c } of items) {
      const list = this.list(type);
      const i = list.indexOf(c);
      if (i >= 0) list.splice(i, 1);
    }
    this.sel = null;
    this.changed('timeline');
    return true;
  },
  duplicateSel() {
    const c = this.getSel();
    if (!c) return false;
    this.checkpoint();
    const type = this.sel.type, list = this.list(type), b = U.clone(c);
    b.id = U.uid(type[0]);
    if (type !== 'video') b.start = c.start + this.clipDur(type, c);
    if (this.FREE.includes(type)) b.start = this.freeStart(b.layer || 0, b.start, this.clipDur(type, b), b.id);
    list.splice(list.indexOf(c) + 1, 0, b);
    this.sel = { type, id: b.id };
    this.changed('timeline');
    return true;
  },
  moveVideo(id, to) {
    const V = this.state.video;
    const from = V.findIndex(c => c.id === id);
    if (from < 0) return;
    if (to > from) to--;
    if (to === from) return;
    this.checkpoint();
    const [c] = V.splice(from, 1);
    V.splice(U.clamp(to, 0, V.length), 0, c);
    this.changed('timeline');
  },
  /** Sobe ou desce um item uma camada (camadas mais altas aparecem na frente) */
  reorderOverlay(id, dir) { this.reorderFree('overlay', id, dir); },
  reorderFree(type, id, dir) {
    const c = this.list(type).find(x => x.id === id);
    if (!c) return;
    const target = (c.layer || 0) + dir;
    if (target < 0) { U.toast('Já está na camada mais baixa', 'info'); return; }
    this.moveFree(type, id, target, c.start);
  },
  /** Move um clipe entre a trilha principal e a sobreposição */
  toggleOverlay() {
    const c = this.getSel();
    if (!c || (this.sel.type !== 'video' && this.sel.type !== 'overlay')) return false;
    if (this.sel.type === 'video') {
      const [start] = this.range('video', c);
      this.moveToOverlay(c.id, this.topSlot(start, Speed.dur(c)), start);
    } else {
      this.moveToMain(c.id, Timeline.indexAt(Engine.time));
    }
    return true;
  },
  removeMedia(id) {
    const s = this.state;
    s.video = s.video.filter(c => c.mediaId !== id);
    s.overlay = s.overlay.filter(c => c.mediaId !== id);
    s.audio = s.audio.filter(c => c.mediaId !== id);
    s.media = s.media.filter(m => m.id !== id);
    this.pruneSel();
    const rt = this.runtime[id];
    if (rt) {
      const urls = [rt.url, rt.thumbUrl, ...(rt.frames || []).map(f => f.url)];
      for (const u of new Set(urls)) if (u && u.startsWith('blob:')) URL.revokeObjectURL(u);
      delete this.runtime[id];
    }
    this.changed('media');
  },
  applyTransitionAll(tr) {
    const V = this.state.video;
    if (V.length < 2) return false;
    this.checkpoint();
    V.forEach((c, i) => { if (i < V.length - 1) c.transition = Object.assign({}, c.transition, U.clone(tr)); });
    this.changed('timeline');
    return true;
  },
  applyCanvasAll(canvas) {
    this.checkpoint();
    for (const c of this.state.video) c.canvas = U.clone(canvas);
    this.changed('timeline');
  },

  /** Ajusta os clipes da trilha principal para trocarem nas batidas da música */
  matchBeats(ac) {
    const marks = Beats.timeline(ac).map(b => b.t);
    if (marks.length < 2) { U.toast('Ative a batida automática ou adicione marcações na música primeiro', 'info'); return 0; }
    this.checkpoint();
    let cur = 0, n = 0;
    const minD = 0.3;
    for (const c of this.state.video) {
      const m = this.media(c.mediaId);
      if (!m) continue;
      const d = Speed.dur(c);
      if (m.type === 'image') {
        const next = marks.find(b => b > cur + minD);
        if (next == null) { cur += d; continue; }
        c.out = c.in + (next - cur);
        cur = next;
        n++;
      } else if (!Speed.pts(c)) {
        const cand = marks.filter(b => b > cur + minD && b <= cur + d + 1e-6).pop();
        if (cand != null && cand < cur + d - 1e-3) {
          c.out = c.in + (cand - cur) * (c.speed || 1);
          cur = cand;
          n++;
        } else cur += d;
      } else cur += d;
    }
    this.changed('timeline');
    return n;
  },

  /** Extrai o som de um clipe de vídeo para a trilha de áudio (e silencia o clipe) */
  /**
   * Extrai o som de um clipe de vídeo: gera um arquivo de áudio (WAV) na biblioteca,
   * coloca o trecho correspondente na trilha de áudio e silencia o clipe.
   */
  async extractAudio(target) {
    let c = target || this.getSel();
    let type = target ? (this.state.overlay.includes(target) ? 'overlay' : 'video') : this.sel && this.sel.type;
    if (!c || (type !== 'video' && type !== 'overlay')) {
      const it = this.itemAt(Engine.time);
      if (!it) { U.toast('Selecione um clipe de vídeo para extrair o áudio', 'info'); return false; }
      c = it.clip;
      type = 'video';
    }
    const m = this.media(c.mediaId);
    if (!m || m.type !== 'video') { U.toast('Fotos não têm som — selecione um clipe de vídeo', 'info'); return false; }
    if (Speed.pts(c)) { U.toast('Remova a curva de velocidade antes de extrair o áudio', 'info'); return false; }
    if (c.muted && this.state.audio.some(a => { const am = this.media(a.mediaId); return am && am.sourceId === m.id && Math.abs(a.in - c.in) < 0.01; })) {
      U.toast('O áudio deste clipe já foi extraído', 'info');
      return false;
    }
    const am = await Media.audioFor(m);
    if (!am) return false;
    if (!this.list(type).includes(c)) return false; // o clipe foi removido enquanto extraía
    this.checkpoint();
    const [start] = this.range(type, c);
    const a = this.newAudioClip(am, start);
    Object.assign(a, { in: c.in, out: Math.min(c.out, am.duration), speed: c.speed || 1, volume: c.volume, fadeIn: c.audioFadeIn, fadeOut: c.audioFadeOut });
    c.muted = true;
    this.state.audio.push(a);
    this.sel = { type: 'audio', id: a.id };
    this.changed('timeline');
    U.toast('Áudio extraído para a trilha de áudio (o clipe de vídeo ficou mudo)', 'success', 3500);
    return true;
  },

  reset() {
    for (const id of Object.keys(this.runtime)) {
      const rt = this.runtime[id];
      const urls = [rt.url, rt.thumbUrl, ...(rt.frames || []).map(f => f.url)];
      for (const u of new Set(urls)) if (u && u.startsWith('blob:')) URL.revokeObjectURL(u);
    }
    this.runtime = {};
    this.state = this.blank();
    this.sel = null;
    this.undoStack = [];
    this.redoStack = [];
    this.changed('history');
  },
};
