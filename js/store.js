'use strict';
/* Estado do projeto, histórico (desfazer/refazer) e ações de edição */

const DEFAULT_ADJUST = { brightness: 0, contrast: 0, saturation: 0, hue: 0, blur: 0, vignette: 0 };
const VISUAL_PROPS = ['fit', 'zoom', 'x', 'y', 'rotate', 'flipH', 'flipV', 'opacity', 'filter', 'adjust', 'canvas', 'blend', 'chroma'];

const Store = {
  state: null,            // linha do tempo em edição: o projeto inteiro ou o conteúdo de um clipe composto aberto
  root: null,             // o projeto inteiro
  path: [],               // ids dos clipes compostos abertos para edição, do mais externo ao mais interno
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

  init() { this.root = this.state = this.blank(); },
  blank() {
    return {
      project: { name: 'Meu vídeo', aspect: '16:9', bg: '#000000' },
      media: [], video: [], overlay: [], text: [], audio: [], effects: [],
    };
  },

  on(fn) { this._subs.push(fn); },
  changed(src = 'app') {
    if (this.path.length) this.syncPath();
    for (const fn of this._subs) {
      try { fn(src); } catch (e) { console.error(e); }
    }
  },

  /* ---------- Histórico ---------- */
  snap() {
    const s = this.root;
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
    const r = this.root;
    const has = id => r.media.some(m => m.id === id);
    r.project = o.project;
    Object.assign(r, this.normalizeScope({ video: o.video, overlay: o.overlay, text: o.text, audio: o.audio, effects: o.effects }, has));
    this.reopen();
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
  media(id) {
    const M = this.root.media;
    for (let i = 0; i < M.length; i++) if (M[i].id === id) return M[i];
    return id && id.startsWith('k_') ? this.compMedia(id) : null;
  },
  rt(id) { return this.runtime[id] || (this.runtime[id] = {}); },
  list(type) { return this.listOf(this.state, type); },
  listOf(s, type) {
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
  isUsed(mid) { return this.allClips(this.root).some(c => c.mediaId === mid); },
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
  /** Clipe numa camada: mesmo tamanho e posição de um clipe da trilha principal (a camada é só outra faixa da edição) */
  newOverlayClip(m, start) {
    return this.normalizeVideo({
      id: U.uid('o'), mediaId: m.id, start: Math.max(0, start || 0),
      in: 0, out: m.type === 'image' ? 5 : m.duration,
      layer: 0,
    });
  },
  /** Tamanho automático que as versões anteriores davam a quem ia para uma camada (miniatura no canto) */
  isOldPip(c) {
    const kf = ['zoom', 'x', 'y'].some(p => KF.has(c, p));
    return !kf && Math.abs((c.zoom || 1) - 0.5) < 1e-6 && Math.abs((c.x || 0) - 0.2) < 1e-6 && Math.abs((c.y || 0) + 0.18) < 1e-6;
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
  _lay() { const s = this.state; return (s.comp ? s.comp.layers : s.project.layers) || 1; },
  _setLay(n) { const s = this.state; if (s.comp) s.comp.layers = n; else s.project.layers = n; },
  overlayLayers() {
    let n = this._lay();
    for (const type of this.FREE) for (const c of this.list(type)) n = Math.max(n, (c.layer || 0) + 1);
    return n;
  },
  ensureLayers(layer) {
    if (layer + 1 > this._lay()) this._setLay(layer + 1);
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
  /** Abre n camadas vazias a partir de from (o que estava ali para cima sobe junto) */
  insertLayers(from, n) {
    if (n <= 0) return;
    const n0 = this.overlayLayers();
    let moved = false;
    for (const ty of this.FREE) for (const x of this.list(ty)) if ((x.layer || 0) >= from) { x.layer += n; moved = true; }
    this._setLay(moved ? n0 + n : Math.max(n0, from + n));
  },
  addLayer() {
    this.checkpoint();
    this._setLay(this.overlayLayers() + 1);
    this.changed('timeline');
  },
  removeLayer(layer) {
    if (this.layerItems(layer).length) return false;
    const n = this.overlayLayers();
    if (n <= 1) return false;
    this.checkpoint();
    for (const type of this.FREE) for (const c of this.list(type)) if ((c.layer || 0) > layer) c.layer--;
    this._setLay(n - 1);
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
    // clipe que só estava pequeno por causa do tamanho automático antigo volta a ocupar a tela
    if (this.isOldPip(c)) Object.assign(c, { zoom: 1, x: 0, y: 0 });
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

  /* ---------- Clipes compostos (agrupar vários itens num clipe só, como no CapCut) ---------- */
  /*
   * Um clipe composto é um clipe de vídeo (na trilha principal ou numa camada) com uma linha do tempo
   * própria em c.comp: { id, name, video, overlay, text, audio, effects, layers, duration }.
   * O id do conteúdo (k_…) faz o papel da mídia do clipe: Store.media(c.mediaId) devolve uma mídia virtual.
   */
  ALL: ['video', 'overlay', 'text', 'effect', 'audio'],
  view(comp) {
    const r = this.root;
    return { project: r.project, media: r.media, video: comp.video, overlay: comp.overlay, text: comp.text, audio: comp.audio, effects: comp.effects, comp };
  },
  /** Roda fn com outra linha do tempo como a atual (para desenhar e tocar o conteúdo dos clipes compostos) */
  inScope(scope, fn) {
    const prev = this.state;
    this.state = scope;
    try { return fn(); } finally { this.state = prev; }
  },
  atRoot(fn) { return this.inScope(this.root, fn); },
  findComp(id) {
    const scan = st => {
      for (const L of [st.video, st.overlay]) {
        for (const c of L) {
          if (!c.comp) continue;
          if (c.comp.id === id) return c.comp;
          const r = scan(c.comp);
          if (r) return r;
        }
      }
      return null;
    };
    return scan(this.state) || (this.state !== this.root ? scan(this.root) : null);
  },
  /** Mídia virtual de um clipe composto: um quadro do tamanho do projeto */
  compMedia(id) {
    const comp = this.findComp(id);
    if (!comp) return null;
    const [aw, ah] = U.aspect(this.root.project.aspect);
    const k = 1920 / Math.max(aw, ah);
    return { id, type: 'compound', name: comp.name || 'Clipe composto', duration: comp.duration || 0, width: Math.round(aw * k), height: Math.round(ah * k), comp };
  },
  /** Todos os itens de uma linha do tempo, inclusive os de dentro dos clipes compostos */
  allClips(s = this.state, out = []) {
    for (const type of this.ALL) {
      for (const c of this.listOf(s, type) || []) {
        out.push(c);
        if (c.comp) this.allClips(c.comp, out);
      }
    }
    return out;
  },
  countItems(comp) {
    let n = 0;
    for (const type of this.ALL) n += (this.listOf(comp, type) || []).length;
    return n;
  },
  /** Mídia de verdade para miniaturas (num clipe composto, a primeira imagem de dentro dele) */
  posterMedia(c) {
    if (!c) return null;
    if (!c.comp) return c.mediaId ? this.media(c.mediaId) : null;
    for (const x of [...c.comp.video, ...c.comp.overlay]) {
      const m = this.posterMedia(x);
      if (m && m.type !== 'audio') return m;
    }
    return null;
  },
  /** A cópia de um clipe composto (duplicar, dividir) ganha ids próprios, por dentro também */
  reid(c) {
    if (!c.comp) return;
    c.comp.id = U.uid('k');
    c.mediaId = c.comp.id;
    for (const type of this.ALL) {
      for (const x of this.listOf(c.comp, type)) { x.id = U.uid(x.id ? x.id[0] : type[0]); this.reid(x); }
    }
  },
  /** Normaliza e limpa as listas de uma linha do tempo, inclusive dentro dos clipes compostos */
  normalizeScope(s, has) {
    const vid = c => {
      const n = this.normalizeVideo(c);
      if (n.comp) {
        this.normalizeScope(n.comp, has);
        n.comp.layers = n.comp.layers || 1;
        n.mediaId = n.comp.id;
      }
      return n;
    };
    const ok = c => !!c && (c.comp ? true : has(c.mediaId));
    s.video = (s.video || []).filter(ok).map(vid);
    s.overlay = (s.overlay || []).filter(ok).map(vid);
    s.text = (s.text || []).map(c => this.normalizeText(c));
    s.audio = (s.audio || []).filter(c => c && has(c.mediaId)).map(c => this.normalizeAudio(c));
    s.effects = (s.effects || []).filter(e => e && EFFECT_MAP[e.type]);
    return s;
  },
  compDur(comp) { return this.inScope(this.view(comp), () => this.duration()); },
  /** A duração do clipe composto acompanha o conteúdo (se o fim não foi aparado, ele cresce ou encolhe junto) */
  fitComp(c) {
    const comp = c.comp;
    const d = this.compDur(comp);
    const old = comp.duration || 0;
    if (Math.abs(d - old) < 1e-6) return;
    const full = c.out >= old - 1e-3;
    comp.duration = d;
    if (full || c.out > d) c.out = Math.max(c.in + 0.05, d);
    if (c.in > c.out - 0.05) c.in = Math.max(0, c.out - 0.05);
  },
  /** Clipes compostos que ficaram vazios saem da linha do tempo (menos os que estão abertos) */
  pruneComps(s) {
    for (const L of [s.video, s.overlay]) {
      for (let i = L.length - 1; i >= 0; i--) {
        const c = L[i];
        if (!c.comp) continue;
        this.pruneComps(c.comp);
        this.fitComp(c);
        if (!this.countItems(c.comp) && !this.path.includes(c.id)) L.splice(i, 1);
      }
    }
  },
  /** Os clipes compostos abertos, do mais externo ao mais interno: [{ scope, type, clip }] */
  chain() {
    const out = [];
    let s = this.root;
    for (const id of this.path) {
      let type = 'video', c = s.video.find(x => x.id === id && x.comp);
      if (!c) { type = 'overlay'; c = s.overlay.find(x => x.id === id && x.comp); }
      if (!c) break;
      out.push({ scope: s, type, clip: c });
      s = this.view(c.comp);
    }
    return out;
  },
  /** Refaz a linha do tempo atual a partir do caminho (depois de desfazer, remover uma mídia…) */
  reopen() {
    const ch = this.chain();
    this.path = ch.map(x => x.clip.id);
    this.state = ch.length ? this.view(ch[ch.length - 1].clip.comp) : this.root;
  },
  syncPath() {
    const ch = this.chain();
    for (let i = ch.length - 1; i >= 0; i--) this.fitComp(ch[i].clip);
  },
  compName() {
    let n = 1;
    const names = new Set(this.allClips(this.root).filter(c => c.comp).map(c => c.comp.name));
    while (names.has('Clipe composto ' + n)) n++;
    return 'Clipe composto ' + n;
  },
  /** O clipe composto selecionado (quando só ele está selecionado) */
  selComp() {
    if (this.selection.length !== 1) return null;
    const c = this.getSel();
    return c && c.comp ? c : null;
  },

  /**
   * Agrupa os itens selecionados num clipe composto.
   * Com clipes da trilha principal: o clipe composto entra no lugar deles (os clipes entre eles vão junto).
   * Sem clipes da trilha principal: ele vai para uma camada, no trecho dos itens.
   * O tempo de tudo continua igual; o que passa do trecho dos clipes principais fica fora do grupo.
   */
  groupSel() {
    const items = this.selItems();
    if (!items.length) { U.toast('Selecione os itens que quer agrupar (Ctrl + clique ou arraste uma caixa na linha do tempo)', 'info', 4000); return false; }
    if (!items.some(x => x.type !== 'audio')) { U.toast('Selecione também um vídeo, foto, texto ou efeito para agrupar', 'info'); return false; }
    const V = this.state.video;
    const L = this.layout();
    const span = x => this.range(x.type, x.c);
    const mains = items.filter(x => x.type === 'video');
    let S, E, mainClips = [], i0 = -1;
    let others = items.filter(x => x.type !== 'video');
    const left = [];
    if (mains.length) {
      const idx = mains.map(x => V.indexOf(x.c)).filter(i => i >= 0);
      i0 = Math.min(...idx);
      const i1 = Math.max(...idx);
      mainClips = V.slice(i0, i1 + 1);
      const first = L.find(it => it.clip === mainClips[0]);
      const last = L.find(it => it.clip === mainClips[mainClips.length - 1]);
      S = first ? first.start : 0;
      E = last ? last.end : S;
      // o que começa antes do primeiro clipe fica de fora; o que passa do último também, a não ser que
      // o grupo seja o fim da trilha principal (aí o clipe composto pode crescer sem empurrar ninguém)
      const atEnd = i1 === V.length - 1;
      others = others.filter(x => {
        const [a, b] = span(x);
        const ok = a >= S - 1e-3 && (atEnd || b <= E + 1e-3);
        if (!ok) left.push(x);
        return ok;
      });
    } else {
      S = Math.min(...others.map(x => span(x)[0]));
      E = Math.max(...others.map(x => span(x)[1]));
    }
    this.checkpoint();
    // camadas de dentro: as que os itens usam, na mesma ordem e sem buracos
    const used = [...new Set(others.filter(x => this.FREE.includes(x.type)).map(x => x.c.layer || 0))].sort((a, b) => a - b);
    const lmap = new Map(used.map((l, i) => [l, i]));
    const comp = { id: U.uid('k'), name: this.compName(), video: [], overlay: [], text: [], audio: [], effects: [], layers: Math.max(1, used.length), duration: 0 };
    for (const x of others) {
      const list = this.list(x.type);
      const i = list.indexOf(x.c);
      if (i >= 0) list.splice(i, 1);
      x.c.start = Math.max(0, x.c.start - S);
      if (this.FREE.includes(x.type)) x.c.layer = lmap.get(x.c.layer || 0) || 0;
      this.listOf(comp, x.type).push(x.c);
    }
    let outTr = null;
    if (mainClips.length) {
      V.splice(i0, mainClips.length);
      const lastC = mainClips[mainClips.length - 1];
      // a transição para o clipe seguinte passa a ser do clipe composto
      outTr = U.clone(lastC.transition);
      lastC.transition = Object.assign({}, lastC.transition, { type: 'none' });
      comp.video.push(...mainClips);
    }
    comp.duration = Math.max(0.05, this.compDur(comp));
    const c = this.normalizeVideo({ id: U.uid(mainClips.length ? 'v' : 'o'), mediaId: comp.id, in: 0, out: comp.duration, zoom: 1, x: 0, y: 0, comp });
    if (mainClips.length) {
      if (outTr) c.transition = outTr;
      V.splice(i0, 0, c);
      this.sel = { type: 'video', id: c.id };
    } else {
      // camada: a mais baixa dos itens agrupados em que o trecho cabe; senão, uma camada nova logo acima deles
      const lo = used.length ? used[0] : 0, hi = used.length ? used[used.length - 1] : 0;
      let layer = -1;
      for (let l = lo; l <= hi && layer < 0; l++) if (this.fits(l, S, E - S)) layer = l;
      if (layer < 0) {
        layer = hi + 1;
        this.insertLayers(layer, 1);
      }
      c.start = S;
      c.layer = layer;
      this.ensureLayers(layer);
      this.state.overlay.push(c);
      this.sel = { type: 'overlay', id: c.id };
    }
    this.changed('timeline');
    const n = others.length + mainClips.length;
    if (left.length) U.toast(`Clipe composto criado com ${n} ${n > 1 ? 'itens' : 'item'}. ${left.length} ${left.length > 1 ? 'itens ficaram' : 'item ficou'} de fora porque ${left.length > 1 ? 'passam' : 'passa'} do trecho dos clipes da trilha principal.`, 'info', 6000);
    else U.toast(`Clipe composto criado com ${n} ${n > 1 ? 'itens' : 'item'}. Clique duas vezes nele para editar o que está dentro.`, 'success', 3500);
    return true;
  },

  /** Desfaz o clipe composto: os itens voltam para a linha do tempo, no mesmo tempo em que apareciam */
  ungroup(type, id) {
    const c = this.list(type).find(x => x.id === id);
    if (!c || !c.comp) return false;
    this.checkpoint();
    const comp = c.comp;
    const [S] = this.range(type, c);
    const lost = (c.speed || 1) !== 1 || !!Speed.pts(c) || KF.any(c) || (c.filter && c.filter !== 'none') ||
      Object.values(c.adjust || {}).some(v => v) || (c.zoom || 1) !== 1 || !!c.x || !!c.y || !!c.rotate || c.flipH || c.flipV ||
      (c.opacity != null && c.opacity !== 1) || ['enter', 'exit', 'combo'].some(k => c[k] && c[k].type && c[k].type !== 'none') ||
      (c.chroma && c.chroma.on) || (c.blend && c.blend !== 'normal') || (c.canvas && c.canvas.type && c.canvas.type !== 'none') ||
      c.muted || (c.volume != null && c.volume !== 1);
    // só o trecho que aparece (o clipe composto pode ter sido aparado): o resto é cortado
    const a = c.in, b = Math.min(c.out, comp.duration);
    const out = this.inScope(this.view(comp), () => {
      for (const t of [a, b]) {
        if (t <= 1e-3 || t >= comp.duration - 1e-3) continue;
        for (const x of this.ALL.flatMap(ty => this.list(ty).map(cc => ({ ty, cc })))) {
          const [s0, e0] = this.range(x.ty, x.cc);
          if (s0 < t - 0.02 && e0 > t + 0.02) this.splitClip(x.ty, x.cc, t);
        }
      }
      const res = [];
      for (const ty of this.ALL) {
        for (const cc of [...this.list(ty)]) {
          const [s0, e0] = this.range(ty, cc);
          if (e0 <= a + 1e-3 || s0 >= b - 1e-3) continue;
          res.push({ type: ty, c: cc, s: s0 });
        }
      }
      return res;
    });
    const off = S - a;
    const V = this.state.video;
    const newSel = [];
    const innerMains = out.filter(x => x.type === 'video');
    const free = out.filter(x => this.FREE.includes(x.type));
    const auds = out.filter(x => x.type === 'audio');
    const used = [...new Set(free.map(x => x.c.layer || 0))].sort((p, q) => p - q);
    const lmap = new Map(used.map((l, i) => [l, i]));
    let base;
    if (type === 'video') {
      V.splice(V.indexOf(c), 1, ...innerMains.map(x => x.c));
      if (innerMains.length) innerMains[innerMains.length - 1].c.transition = U.clone(c.transition);
      for (const x of innerMains) newSel.push({ type: 'video', id: x.c.id });
      // as camadas de dentro ficam logo acima da trilha principal, abaixo das camadas que já existiam
      this.insertLayers(0, used.length);
      base = 0;
    } else {
      // numa camada: os clipes principais de dentro ficam na camada do clipe composto, e as camadas de dentro logo acima
      const L0 = c.layer || 0;
      this.state.overlay.splice(this.state.overlay.indexOf(c), 1);
      base = innerMains.length ? L0 + 1 : L0;
      this.insertLayers(L0 + 1, used.length - (innerMains.length ? 0 : 1));
      for (const x of innerMains) {
        const o = x.c;
        o.start = Math.max(0, x.s + off);
        o.layer = L0;
        o.transition = { type: 'none', duration: 0.8, direction: 'left' };
        this.state.overlay.push(o);
        newSel.push({ type: 'overlay', id: o.id });
      }
    }
    for (const x of free) {
      x.c.start = Math.max(0, x.s + off);
      x.c.layer = base + lmap.get(x.c.layer || 0);
      this.list(x.type).push(x.c);
      newSel.push({ type: x.type, id: x.c.id });
    }
    for (const x of auds) {
      x.c.start = Math.max(0, x.s + off);
      this.state.audio.push(x.c);
      newSel.push({ type: 'audio', id: x.c.id });
    }
    this.selection = newSel;
    this._sel = newSel[newSel.length - 1] || null;
    this.changed('timeline');
    U.toast(lost ? 'Clipe composto desfeito. Os ajustes feitos nele (zoom, filtro, velocidade, animação…) não passam para os itens.' : 'Clipe composto desfeito', lost ? 'info' : 'success', lost ? 5000 : 2200);
    return true;
  },

  /** Abre o clipe composto para editar o que está dentro dele (como no CapCut) */
  enterComp(type, id) {
    const c = this.list(type).find(x => x.id === id);
    if (!c || !c.comp) return false;
    const [S] = this.range(type, c);
    const local = U.clamp(Engine.time - S, 0, Speed.dur(c));
    this._enterTime = U.clamp(Speed.srcAt(c, local), 0, c.comp.duration || 0);
    this.path.push(c.id);
    this.reopen();
    this.sel = null;
    this.changed('scope');
    return true;
  },
  /** Volta para a linha do tempo de fora (levels: quantos níveis subir; Infinity = a principal) */
  exitComp(levels = 1) {
    if (!this.path.length) return false;
    let ti = Engine.time, back = null;
    while (levels-- > 0 && this.path.length) {
      const ch = this.chain();
      const top = ch[ch.length - 1];
      this.path.pop();
      this.reopen();
      if (!top) break;
      const c = top.clip;
      this.fitComp(c);
      const [S] = this.range(top.type, c);
      if (!this.countItems(c.comp)) {
        // ficou vazio: sai da linha do tempo
        const list = this.list(top.type);
        list.splice(list.indexOf(c), 1);
        U.toast('O clipe composto ficou vazio e foi removido', 'info');
        ti = S;
        back = { t: S };
        continue;
      }
      ti = S + U.clamp(Speed.localAt(c, U.clamp(ti, c.in, c.out)), 0, Speed.dur(c));
      back = { t: ti, type: top.type, id: c.id };
    }
    this.sel = back && back.id ? { type: back.type, id: back.id } : null;
    this._enterTime = back ? back.t : 0;
    this.changed('scope');
    return true;
  },
  exitAll() { return this.exitComp(Infinity); },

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
    this.reid(b);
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
    this.reid(b);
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
    const keep = (arr, fn) => { for (let i = arr.length - 1; i >= 0; i--) if (!fn(arr[i])) arr.splice(i, 1); };
    const strip = s => {
      for (const L of [s.video, s.overlay, s.audio]) keep(L, c => c.mediaId !== id);
      for (const c of [...s.video, ...s.overlay]) if (c.comp) strip(c.comp);
    };
    strip(this.root);
    keep(this.root.media, m => m.id !== id);
    this.pruneComps(this.root);
    this.reopen();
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
    if (m && m.type === 'compound') { U.toast('O som do clipe composto vem dos vídeos e áudios dentro dele', 'info'); return false; }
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
    this.root = this.state = this.blank();
    this.path = [];
    this.sel = null;
    this.undoStack = [];
    this.redoStack = [];
    this.changed('history');
  },
};
