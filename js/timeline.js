'use strict';
/* Linha do tempo: régua, camadas (vídeos/fotos, textos e efeitos juntos, como no CapCut), trilha principal e áudio,
   seleção múltipla (Ctrl + clique ou caixa), clipes compostos, arrastar entre camadas, aparar, zoom e arrastar-e-soltar dos painéis */

const TL_PAD = 16;
const DT = {
  media: 'application/x-markedit-media',
  effect: 'application/x-markedit-effect',
  text: 'application/x-markedit-text',
  trans: 'application/x-markedit-transition',
  anim: 'application/x-markedit-anim',
};

const Timeline = {
  pps: 50,          // pixels por segundo
  minPps: 2,
  maxPps: 400,
  drag: null,
  rows: [],
  rowKey: '',
  tracks: {},
  dragDur: null,    // duração do item que está sendo arrastado de um painel (para a prévia de onde ele cai)

  init() {
    this.view = $('#tlView');
    this.ruler = $('#tlRuler');
    this.scroll = $('#tlScroll');
    this.content = $('#tlContent');
    this.headsInner = $('#tlHeadsInner');
    this.playhead = $('#tlPlayhead');
    this.insert = $('#tlInsert');
    this.tipEl = $('#tlTip');
    this.dropBox = h('div', { class: 'tl-dropbox' });
    this.marquee = h('div', { class: 'tl-marquee' });
    this.render = U.rafThrottle(() => this._render());
    this._mv = e => this.onMove(e);
    this._up = e => this.onUp(e);

    this.scroll.addEventListener('scroll', () => {
      this.drawRuler();
      this.updatePlayhead();
      this.headsInner.style.transform = `translateY(${-this.scroll.scrollTop}px)`;
    });
    this.scroll.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    this.ruler.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    $('#tlHeads').addEventListener('wheel', e => { e.preventDefault(); this.scroll.scrollTop += e.deltaY; }, { passive: false });
    this.ruler.addEventListener('pointerdown', e => this.startScrub(e));
    $('.tl-playhead-knob', this.playhead).addEventListener('pointerdown', e => this.startScrub(e));
    this.content.addEventListener('pointerdown', e => this.onDown(e));
    this.content.addEventListener('contextmenu', e => this.onContext(e));
    this.content.addEventListener('dblclick', e => {
      const el = e.target.closest('.clip');
      if (!el) return;
      if (el.classList.contains('clip-text')) { Store.select('text', el.dataset.id); Store.ui.tab.text = 'text'; Panels.renderInspector(); Panels.focusText(); }
      else if (el.classList.contains('clip-compound')) Store.enterComp(el.dataset.type, el.dataset.id);
    });

    this.content.addEventListener('dragover', e => this.onDragOver(e));
    this.content.addEventListener('dragleave', e => { if (!this.content.contains(e.relatedTarget)) this.hideInsert(); });
    this.content.addEventListener('drop', e => this.onDrop(e));
    // fim de um arraste vindo dos painéis (soltou fora, Esc…): limpa os destaques
    document.addEventListener('dragend', () => {
      this.dnd = false;
      this.dragDur = null;
      this.hideInsert();
      document.body.classList.remove('tl-dnd');
      if (Panels._pendingLeft) { Panels._pendingLeft = false; Panels.renderLeftSoon(); }
    });
    document.addEventListener('dragstart', e => {
      const t = [...((e.dataTransfer && e.dataTransfer.types) || [])];
      if (Object.values(DT).some(x => t.includes(x))) {
        this.dnd = true;   // o painel não é redesenhado no meio do arraste
        document.body.classList.add('tl-dnd');
      }
    });

    $('#tbZoomIn').addEventListener('click', () => this.setZoom(this.pps * 1.5));
    $('#tbZoomOut').addEventListener('click', () => this.setZoom(this.pps / 1.5));
    $('#tbFit').addEventListener('click', () => this.zoomFit());
    const zr = $('#tbZoom');
    zr.addEventListener('input', () => this.setZoom(this.sliderToPps(+zr.value), true));

    this.buildRows();
    new ResizeObserver(() => { this.fitTracks(); this.drawRuler(); this.render(); this.updatePlayhead(); }).observe(this.view);
    this.syncZoomSlider();
  },

  /* ---------- Trilhas ---------- */
  /** De cima para baixo: espaço para nova camada, camadas (a mais alta primeiro), trilha principal, áudio */
  rowSpec() {
    const n = Store.overlayLayers();
    const rows = [{ key: 'ovnew', kind: 'ovnew', icon: 'plus' }];
    for (let l = n - 1; l >= 0; l--) rows.push({ key: 'ov' + l, kind: 'overlay', layer: l, icon: 'layers' });
    rows.push({ key: 'video', kind: 'video', icon: 'video' });
    rows.push({ key: 'audio', kind: 'audio', icon: 'music' });
    return rows;
  },
  buildRows() {
    const spec = this.rowSpec();
    const key = spec.map(r => r.key).join(',');
    if (key === this.rowKey) return false;
    this.rowKey = key;
    const ids = { video: 'trackVideo', audio: 'trackAudio', ovnew: 'trackNewLayer', ov0: 'trackOverlay' };
    this.rows = spec.map(r => {
      const el = h('div', { class: 'tl-track', 'data-track': r.kind, 'data-row': r.key, id: ids[r.key] || 'trackOverlay' + r.layer });
      if (r.layer != null) el.dataset.layer = r.layer;
      return Object.assign({}, r, { el, head: this.headEl(r) });
    });
    this.tracks = { video: this.row('video').el, audio: this.row('audio').el, overlay: this.row('ov0').el };
    this.headsInner.replaceChildren(...this.rows.map(r => r.head));
    this.content.replaceChildren(...this.rows.map(r => r.el), this.insert, this.dropBox);
    this.fitTracks();
    return true;
  },
  headEl(r) {
    if (r.kind === 'ovnew') {
      return h('div', { class: 'tl-head', 'data-track': r.kind, 'data-row': r.key },
        h('button', { class: 'tl-add-layer', title: 'Adicionar uma camada (ou arraste algo para cima da camada mais alta)', onclick: () => Store.addLayer() }, Icons.el('plus', 13)));
    }
    const titles = {
      overlay: `Camada ${r.layer + 1} — vídeos, fotos, textos e efeitos. Camadas de cima aparecem na frente.`,
      video: 'Trilha principal (os clipes ficam em sequência)',
      audio: 'Áudio e músicas',
    };
    const el = h('div', { class: 'tl-head', 'data-track': r.kind, 'data-row': r.key, title: titles[r.kind] }, Icons.el(r.icon, 14));
    if (r.kind === 'overlay') {
      el.append(h('button', { class: 'tl-del-layer', title: 'Remover esta camada vazia', onclick: () => Store.removeLayer(r.layer) }, Icons.el('x', 11)));
    }
    return el;
  },
  row(key) { return this.rows.find(r => r.key === key) || this.rows[0]; },
  ovRow(layer) { return this.row('ov' + layer); },
  /** Trilha sob a coordenada Y da tela (a mais próxima, se estiver num vão) */
  rowAt(y) {
    let best = this.rows[0], bd = Infinity;
    for (const r of this.rows) {
      const b = r.el.getBoundingClientRect();
      const d = y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0;
      if (d < bd) { bd = d; best = r; }
    }
    return best;
  },

  /** Barra "Voltar" que aparece enquanto um clipe composto está aberto para edição */
  renderCrumbs() {
    const el = this.crumbs || (this.crumbs = $('#tlCrumbs'));
    if (!el) return;
    const ch = Store.path.length ? Store.chain() : [];
    const key = ch.map(x => x.clip.id + ':' + x.clip.comp.name).join('|');
    if (key === this._crumbKey) return;
    this._crumbKey = key;
    document.body.classList.toggle('in-comp', ch.length > 0);
    el.hidden = !ch.length;
    if (!ch.length) { el.replaceChildren(); this.fitTracks(); return; }
    const parts = [
      h('button', { class: 'crumb-back', title: 'Voltar para a linha do tempo de fora (Esc)', onclick: () => Store.exitComp() }, Icons.el('arrowLeft', 14), 'Voltar'),
      h('button', { class: 'crumb', title: 'Ir para a linha do tempo principal', onclick: () => Store.exitAll() }, 'Linha do tempo principal'),
    ];
    ch.forEach((x, i) => {
      parts.push(h('span', { class: 'crumb-sep' }, Icons.el('chevronRight', 12)));
      parts.push(i === ch.length - 1
        ? h('span', { class: 'crumb current' }, Icons.el('group', 13), x.clip.comp.name)
        : h('button', { class: 'crumb', onclick: () => Store.exitComp(ch.length - 1 - i) }, x.clip.comp.name));
    });
    parts.push(h('span', { class: 'crumb-note' }, 'Editando o que está dentro do clipe composto'));
    el.replaceChildren(...parts);
    this.fitTracks();
  },

  /* ---------- Conversões ---------- */
  timeAt(clientX) {
    const r = this.scroll.getBoundingClientRect();
    return Math.max(0, (clientX - r.left + this.scroll.scrollLeft - TL_PAD) / this.pps);
  },
  xOf(t) { return TL_PAD + t * this.pps; },
  sliderToPps(v) { return this.minPps * Math.pow(this.maxPps / this.minPps, v / 100); },
  ppsToSlider(p) { return (Math.log(p / this.minPps) / Math.log(this.maxPps / this.minPps)) * 100; },
  syncZoomSlider() {
    const zr = $('#tbZoom');
    zr.value = this.ppsToSlider(this.pps);
    U.paintRange(zr);
  },

  setZoom(pps, fromSlider = false, anchorClientX = null) {
    pps = U.clamp(pps, this.minPps, this.maxPps);
    const r = this.scroll.getBoundingClientRect();
    let ax, at;
    if (anchorClientX != null) {
      ax = anchorClientX - r.left;
      at = this.timeAt(anchorClientX);
    } else {
      at = Engine.time;
      ax = this.xOf(at) - this.scroll.scrollLeft;
      if (ax < 0 || ax > r.width) ax = r.width / 2;
    }
    this.pps = pps;
    this._render();
    this.scroll.scrollLeft = Math.max(0, this.xOf(at) - ax);
    this.drawRuler();
    this.updatePlayhead();
    if (!fromSlider) this.syncZoomSlider();
  },
  zoomFit() {
    const d = Store.duration() || 20;
    const w = this.scroll.clientWidth - TL_PAD * 2 - 24;
    this.pps = U.clamp(w / d, this.minPps, this.maxPps);
    this._render();
    this.scroll.scrollLeft = 0;
    this.drawRuler();
    this.updatePlayhead();
    this.syncZoomSlider();
  },

  /* ---------- Renderização ---------- */
  _render() {
    this.renderCrumbs();
    this.buildRows();
    const pps = this.pps;
    const dur = Store.duration();
    const viewW = this.scroll.clientWidth;
    this.content.style.width = Math.max(viewW, this.xOf(dur) + Math.max(240, viewW * 0.4)) + 'px';
    const n = Store.overlayLayers();

    // trilha principal (sequencial)
    const L = Store.layout();
    const vr = this.row('video').el;
    const vh = vr.clientHeight || 64;
    const vk = [];
    L.forEach(it => vk.push(this.videoClipEl(it, 'video', it.start, it.dur, vh)));
    for (let i = 0; i < L.length - 1; i++) {
      const it = L[i];
      const tr = it.clip.transition;
      const on = tr && tr.type !== 'none';
      if (on && it.trans > 0) {
        vk.push(h('div', { class: 'tr-zone', style: `left:${this.xOf(it.end - it.trans / 2)}px;width:${it.trans * pps}px` }));
      }
      const name = on ? (TRANSITIONS.find(x => x.id === tr.type) || {}).name : '';
      vk.push(h('button', {
        class: 'tr-marker' + (on ? ' active' : ''),
        'data-tr': it.clip.id,
        title: on ? `Transição: ${name} — clique para editar` : 'Adicionar transição (ou arraste uma transição para cá)',
        style: `left:${this.xOf(it.end)}px`,
      }, Icons.el('transitions', 16)));
    }
    vr.replaceChildren(...vk);

    // camadas: cada uma é livre no tempo (pode ter espaços) e aceita vídeos, fotos, textos e efeitos
    for (let l = 0; l < n; l++) {
      const row = this.ovRow(l);
      const oh = row.el.clientHeight || 42;
      const items = Store.layerItems(l);
      const map = this.lanes(items.map(x => ({ id: x.c.id, s: x.s, e: x.e })));
      const els = items.map(x => {
        let el = null;
        if (x.type === 'overlay') {
          const m = Store.media(x.c.mediaId);
          if (m) el = this.videoClipEl({ clip: x.c, media: m }, 'overlay', x.s, x.e - x.s, oh);
        } else if (x.type === 'text') el = this.textClipEl(x.c);
        else el = this.effectClipEl(x.c);
        return el ? this.lane(el, map, x.c.id) : null;
      }).filter(Boolean);
      row.el.replaceChildren(...els);
      row.head.classList.toggle('can-del', !items.length && n > 1);
    }

    // áudio
    const al = this.lanes(Store.state.audio.map(c => ({ id: c.id, s: c.start, e: c.start + Store.audioDur(c) })));
    const ak = Store.state.audio.map(c => { const el = this.audioClipEl(c); return el ? this.lane(el, al, c.id) : null; }).filter(Boolean);
    this.row('audio').el.replaceChildren(...ak);

    this.drawRuler();
    this.updatePlayhead();
  },

  nearestFrame(frames, t) {
    let lo = 0, hi = frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t < t) lo = mid + 1; else hi = mid;
    }
    if (lo > 0 && Math.abs(frames[lo - 1].t - t) < Math.abs(frames[lo].t - t)) lo--;
    return frames[lo];
  },

  /** Distribui itens que se cruzam no tempo em sub-faixas (só visual; normalmente não acontece) */
  lanes(items) {
    const ends = [];
    const map = {};
    for (const it of [...items].sort((a, b) => a.s - b.s)) {
      let l = ends.findIndex(e => e <= it.s + 1e-6);
      if (l < 0) { l = ends.length; ends.push(it.e); } else ends[l] = it.e;
      map[it.id] = l;
    }
    map._n = Math.max(1, ends.length);
    return map;
  },
  lane(el, map, id) {
    const n = map._n;
    if (n > 1) {
      const l = map[id] || 0;
      el.style.top = `calc(${(l * 100) / n}% + ${l ? 1 : 0}px)`;
      el.style.height = `calc(${100 / n}% - 1px)`;
      el.style.bottom = 'auto';
      el.classList.add('compact');
    }
    return el;
  },
  clipClass(type, id) {
    const d = this.drag;
    return (Store.isSel(type, id) ? ' selected' : '') + (d && d.ghost && d.id === id ? ' drag-src' : '');
  },

  /** Losangos dos keyframes do clipe selecionado */
  kfDots(el, type, c, start, dur) {
    if (!Store.sel || Store.sel.id !== c.id || !KF.any(c)) return;
    for (const k of KF.times(c)) {
      const tt = KF.timelineOf(type, c, k);
      if (tt < start - 1e-3 || tt > start + dur + 1e-3) continue;
      el.append(h('div', { class: 'kf-dot', 'data-t': tt, title: `Keyframe em ${U.fmt(tt)} — clique para ir até ele`, style: `left:${(tt - start) * this.pps}px` }));
    }
  },

  /** Faixas que mostram onde estão as animações de entrada, saída e combo */
  animMarks(el, c, en, ex, list) {
    const name = (L, id) => (L.find(x => x.id === id) || {}).name || id;
    if (en > 0) el.append(h('div', { class: 'anim-mark in', title: 'Animação de entrada: ' + name(list.enter, c.enter.type), style: `width:${en * this.pps}px` }));
    if (ex > 0) el.append(h('div', { class: 'anim-mark out', title: 'Animação de saída: ' + name(list.exit, c.exit.type), style: `width:${ex * this.pps}px` }));
    if (list.combo && c.combo && c.combo.type && c.combo.type !== 'none') el.append(h('div', { class: 'anim-mark combo', title: 'Animação combo: ' + name(list.combo, c.combo.type) }));
  },

  /** Miniatura do conteúdo de um clipe composto no tempo t (o clipe principal de dentro, ou a camada de baixo) */
  compThumb(comp, t, depth = 0) {
    if (depth > 6) return null;
    return Store.inScope(Store.view(comp), () => {
      const L = Store.layout();
      const it = L.find(x => t >= x.start && t < x.end);
      let c = it ? it.clip : null, m = it ? it.media : null, lt = it ? t - it.start : 0;
      if (!c) {
        const o = [...Store.state.overlay].sort((a, b) => (a.layer || 0) - (b.layer || 0)).find(x => t >= x.start && t < x.start + Speed.dur(x));
        if (o) { c = o; m = Store.media(o.mediaId); lt = t - o.start; }
      }
      if (!c || !m) return null;
      if (m.type === 'compound') return this.compThumb(c.comp, Speed.srcAt(c, lt), depth + 1);
      const frames = Store.rt(m.id).frames || [];
      if (!frames.length) return null;
      return m.type === 'image' ? frames[0].url : this.nearestFrame(frames, Speed.srcAt(c, lt)).url;
    });
  },

  videoClipEl(it, type, start, dur, th) {
    const c = it.clip, m = it.media, rt = Store.rt(m.id);
    const isComp = m.type === 'compound';
    const x = this.xOf(start), w = Math.max(4, dur * this.pps);
    const el = h('div', {
      class: `clip clip-video${type === 'overlay' ? ' clip-overlay' : ''}${isComp ? ' clip-compound' : ''}${this.clipClass(type, c.id)}`,
      'data-id': c.id, 'data-type': type,
      style: `left:${x}px;width:${w}px`,
    });
    const strip = h('div', { class: 'filmstrip' });
    const ar = m.width && m.height ? m.width / m.height : 16 / 9;
    let tw = Math.max(36, Math.round((th || 60) * U.clamp(ar, 0.5, 2)));
    let n = Math.ceil(w / tw);
    if (n > 120) { n = 120; tw = w / n; }
    const frames = rt.frames || [];
    if (isComp) {
      el.title = 'Clipe composto — clique duas vezes para editar o que está dentro';
      for (let k = 0; k < n; k++) {
        const url = this.compThumb(c.comp, Speed.srcAt(c, Math.min(((k + 0.5) * tw) / this.pps, dur - 0.02)));
        strip.append(url ? h('img', { src: url, draggable: 'false', alt: '', style: `width:${tw}px` }) : h('div', { class: 'fs-empty', style: `width:${tw}px` }));
      }
    } else if (frames.length) {
      for (let k = 0; k < n; k++) {
        const f = m.type === 'image' ? frames[0] : this.nearestFrame(frames, Speed.srcAt(c, ((k + 0.5) * tw) / this.pps));
        strip.append(h('img', { src: f.url, draggable: 'false', alt: '', style: `width:${tw}px` }));
      }
    }
    el.append(strip);
    const span = Engine.animSpan(c, dur, it.tin, it.trans);
    this.animMarks(el, c, span.en, span.ex, { enter: CLIP_ENTER, exit: CLIP_EXIT, combo: CLIP_COMBO });
    const badges = [];
    if (Speed.pts(c)) badges.push(h('span', { class: 'clip-badge', title: 'Curva de velocidade' }, Icons.el('curve', 12), 'Curva'));
    else if ((m.type === 'video' || isComp) && (c.speed || 1) !== 1) badges.push(h('span', { class: 'clip-badge' }, Icons.el('gauge', 12), (+c.speed.toFixed(2)) + 'x'));
    if (c.filter && c.filter !== 'none') badges.push(h('span', { class: 'clip-badge', title: 'Filtro' }, Icons.el('sparkles', 12)));
    if (c.chroma && c.chroma.on) badges.push(h('span', { class: 'clip-badge', title: 'Chroma key' }, Icons.el('pipette', 12)));
    if (KF.any(c)) badges.push(h('span', { class: 'clip-badge', title: 'Tem keyframes' }, Icons.el('diamondFill', 12)));
    if ((m.type === 'video' || isComp) && (c.muted || c.volume === 0)) badges.push(h('span', { class: 'clip-badge', title: 'Sem som' }, Icons.el('volumeX', 12)));
    if (isComp) {
      const n = Store.countItems(c.comp);
      badges.unshift(h('span', { class: 'clip-badge comp-badge', title: `Clipe composto com ${n} ${n > 1 ? 'itens' : 'item'}` }, Icons.el('group', 12), String(n)));
    }
    if (badges.length) el.append(h('div', { class: 'clip-badges' }, badges));
    el.append(h('div', { class: 'clip-label' },
      Icons.el(isComp ? 'group' : m.type === 'image' ? 'image' : 'video', 15),
      h('span', { class: 'clip-name' }, m.name),
      w > 150 ? h('span', { class: 'clip-time' }, U.fmt(dur)) : null));
    el.append(h('div', { class: 'handle l', 'data-handle': 'l', title: 'Arraste para aparar o início' }), h('div', { class: 'handle r', 'data-handle': 'r', title: 'Arraste para aparar o fim' }));
    this.kfDots(el, type, c, start, dur);
    return el;
  },

  textClipEl(c) {
    const el = h('div', {
      class: 'clip clip-text' + this.clipClass('text', c.id),
      'data-id': c.id, 'data-type': 'text',
      style: `left:${this.xOf(c.start)}px;width:${Math.max(4, c.duration * this.pps)}px`,
      title: 'Clique duas vezes para editar o texto',
    },
    h('div', { class: 'clip-label' }, Icons.el('type', 13), h('span', { class: 'clip-name' }, String(c.text).split('\n')[0] || 'Texto')),
    h('div', { class: 'handle l', 'data-handle': 'l' }), h('div', { class: 'handle r', 'data-handle': 'r' }));
    let en = c.enter && c.enter.type && c.enter.type !== 'none' ? c.enter.duration || 0.5 : 0;
    let ex = c.exit && c.exit.type && c.exit.type !== 'none' ? c.exit.duration || 0.5 : 0;
    if (en + ex > c.duration) { const k = c.duration / (en + ex); en *= k; ex *= k; }
    this.animMarks(el, c, en, ex, { enter: TEXT_ENTER, exit: TEXT_EXIT });
    this.kfDots(el, 'text', c, c.start, c.duration);
    return el;
  },

  effectClipEl(c) {
    const def = EFFECT_MAP[c.type] || { name: c.type };
    return h('div', {
      class: 'clip clip-effect' + this.clipClass('effect', c.id),
      'data-id': c.id, 'data-type': 'effect',
      style: `left:${this.xOf(c.start)}px;width:${Math.max(4, c.duration * this.pps)}px`,
      title: `${def.name} — vale para tudo o que está nas camadas abaixo`,
    },
    h('div', { class: 'clip-label' }, Icons.el('sparkles', 12), h('span', { class: 'clip-name' }, def.name)),
    h('div', { class: 'handle l', 'data-handle': 'l' }), h('div', { class: 'handle r', 'data-handle': 'r' }));
  },

  audioClipEl(c) {
    const m = Store.media(c.mediaId);
    if (!m) return null;
    const dur = Store.audioDur(c);
    const w = Math.max(4, dur * this.pps);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = h('canvas');
    cv.width = Math.max(1, Math.min(Math.round(w * dpr), 8000));
    cv.height = Math.round((this.row('audio').el.clientHeight || 46) * dpr);
    this.drawWave(cv, Store.rt(m.id).peaks, c, dpr);
    const fades = [];
    if (c.fadeIn > 0) fades.push(`linear-gradient(90deg, rgba(255,255,255,.55), transparent ${Math.min(100, ((c.fadeIn / dur) * 100)).toFixed(1)}%)`);
    if (c.fadeOut > 0) fades.push(`linear-gradient(270deg, rgba(255,255,255,.55), transparent ${Math.min(100, ((c.fadeOut / dur) * 100)).toFixed(1)}%)`);
    const marks = Beats.timeline(c).map(b => h('div', {
      class: b.kind === 'beat' ? 'beat-dot' : 'mark-dot',
      title: b.kind === 'beat' ? 'Batida' : 'Marcação',
      style: `left:${(b.t - c.start) * this.pps}px`,
    }));
    return h('div', {
      class: 'clip clip-audio' + this.clipClass('audio', c.id),
      'data-id': c.id, 'data-type': 'audio',
      style: `left:${this.xOf(c.start)}px;width:${w}px;${fades.length ? 'background-image:' + fades.join(',') : ''}`,
    },
    cv,
    marks,
    h('div', { class: 'clip-label' }, Icons.el('music', 15), h('span', { class: 'clip-name' }, m.name)),
    h('div', { class: 'handle l', 'data-handle': 'l' }), h('div', { class: 'handle r', 'data-handle': 'r' }));
  },

  drawWave(cv, peaks, c, dpr) {
    const x = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    x.clearRect(0, 0, W, H);
    x.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--audio-wave').trim() || 'rgba(4,92,66,.55)';
    if (!peaks) { x.fillRect(0, H / 2 - dpr, W, 2 * dpr); return; }
    const rate = 50;
    const step = Math.max(2, Math.round(3 * dpr));
    const bar = Math.max(1, Math.round(step * 0.6));
    const span = c.out - c.in;
    const vol = U.clamp(c.volume != null ? c.volume : 1, 0.15, 1.4);
    for (let px = 0; px < W; px += step) {
      const t0 = c.in + (px / W) * span, t1 = c.in + ((px + step) / W) * span;
      const i0 = Math.floor(t0 * rate), i1 = Math.max(i0 + 1, Math.floor(t1 * rate));
      let mx = 0;
      for (let i = i0; i < i1 && i < peaks.length; i++) if (peaks[i] > mx) mx = peaks[i];
      const bh = Math.max(2 * dpr, Math.min(H * 0.9, mx * H * 0.8 * vol));
      x.fillRect(px, (H - bh) / 2, bar, bh);
    }
  },

  drawRuler() {
    const c = this.ruler;
    const dpr = window.devicePixelRatio || 1;
    const w = this.view.clientWidth, hh = c.clientHeight || 30;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(hh * dpr);
    }
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, hh);
    const cs = getComputedStyle(document.documentElement);
    const col = cs.getPropertyValue('--text-2').trim() || '#56657c';
    const col2 = cs.getPropertyValue('--border-2').trim() || '#cfd7e3';
    const pps = this.pps;
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
    const major = steps.find(s => s * pps >= 76) || 600;
    const div = { 0.2: 4, 2: 4, 15: 3, 120: 4 }[major] || 5;
    const minor = major / div;
    const sl = this.scroll.scrollLeft;
    const t0 = Math.max(0, (sl - TL_PAD) / pps);
    const t1 = (sl + w - TL_PAD) / pps;
    x.font = '500 12px ' + getComputedStyle(document.body).fontFamily;
    x.textBaseline = 'top';
    x.textAlign = 'center';
    const i0 = Math.floor(t0 / minor), i1 = Math.ceil(t1 / minor) + 1;
    for (let i = i0; i <= i1; i++) {
      const t = i * minor;
      const X = Math.round(TL_PAD + t * pps - sl) + 0.5;
      const isMajor = i % div === 0;
      x.strokeStyle = isMajor ? col : col2;
      x.lineWidth = 1;
      x.beginPath();
      x.moveTo(X, hh - (isMajor ? 9 : 5));
      x.lineTo(X, hh);
      x.stroke();
      if (isMajor) {
        x.fillStyle = col;
        const m = Math.floor(t / 60), s = t - m * 60;
        const label = major < 1 ? `${m}:${U.pad(Math.floor(s))}.${Math.round((s % 1) * 10) % 10}` : `${m}:${U.pad(Math.round(s))}`;
        x.fillText(label, X, 5);
      }
    }
  },

  updatePlayhead() {
    const x = this.xOf(Engine.time) - this.scroll.scrollLeft;
    this.playhead.style.transform = `translateX(${x}px)`;
    this.playhead.style.visibility = x < -10 || x > this.view.clientWidth + 10 ? 'hidden' : 'visible';
  },
  follow() {
    if (!Engine.playing || this.drag) return;
    const x = this.xOf(Engine.time);
    const sl = this.scroll.scrollLeft, w = this.scroll.clientWidth;
    if (x > sl + w - 40) this.scroll.scrollLeft = x - w * 0.2;
    else if (x < sl) this.scroll.scrollLeft = Math.max(0, x - 40);
  },

  /* ---------- Interações ---------- */
  onWheel(e) {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      this.setZoom(this.pps * Math.exp(-e.deltaY * 0.0018), false, e.clientX);
    } else if (e.shiftKey) {
      e.preventDefault();
      this.scroll.scrollTop += e.deltaY;   // Shift + roda: rolar as camadas na vertical
    } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      this.scroll.scrollLeft += e.deltaY;
    }
  },

  startScrub(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    const was = Engine.playing;
    if (was) Engine.pause();
    const mv = ev => Engine.seek(this.timeAt(ev.clientX));
    const up = () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      if (was) Engine.play();
    };
    mv(e);
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  },

  onDown(e) {
    if (e.button !== 0) return;
    const kd = e.target.closest('.kf-dot');
    if (kd) {
      e.preventDefault();
      if (Engine.playing) Engine.pause();
      Engine.seek(+kd.dataset.t);
      return;
    }
    const mk = e.target.closest('.tr-marker');
    if (mk) {
      e.preventDefault();
      Store.ui.tab.video = 'transitions';
      if (Store.isSel('video', mk.dataset.tr) && Store.selection.length === 1) Panels.renderInspector();
      else Store.select('video', mk.dataset.tr);
      return;
    }
    const clipEl = e.target.closest('.clip');
    if (!clipEl) { this.startMarquee(e); return; }
    e.preventDefault();
    const type = clipEl.dataset.type, id = clipEl.dataset.id;
    const handle = e.target.dataset ? e.target.dataset.handle : null;
    // Ctrl/Shift + clique: põe ou tira da seleção
    if ((e.ctrlKey || e.metaKey || e.shiftKey) && !handle) { Store.toggleSel(type, id); return; }
    const inGroup = Store.selection.length > 1 && Store.isSel(type, id);
    if (!inGroup || handle) Store.select(type, id);
    const c = Store.list(type).find(x => x.id === id);
    if (!c) return;
    let start = c.start || 0;
    if (type === 'video') { const it = Store.layout().find(x => x.clip.id === id); start = it ? it.start : 0; }
    this.drag = { type, id, handle, inGroup, x0: e.clientX, y0: e.clientY, started: false, orig: U.clone(c), grabT: this.timeAt(e.clientX) - start };
    window.addEventListener('pointermove', this._mv);
    window.addEventListener('pointerup', this._up);
  },

  onMove(e) {
    const d = this.drag;
    if (!d) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    const ghostable = d.type !== 'audio';
    if (!d.started) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      if (!ghostable && Math.abs(dx) < 4) return;
      d.started = true;
      document.body.classList.add(d.handle ? 'tl-trimming' : 'tl-dragging');
      if (!d.handle && d.inGroup && d.type !== 'video') this.startGroup(d);
      else if (!d.handle && ghostable) this.startGhost(d);
      else Store.checkpoint();
    }
    if (d.group) { this.moveGroup(d, e, dx); return; }
    const c = Store.list(d.type).find(x => x.id === d.id);
    if (!c) return;
    if (d.ghost) { this.moveGhost(d, e); return; }
    const dt = dx / this.pps;
    const o = d.orig;
    let tip = '';
    if (d.handle) {
      tip = this.trim(d, c, o, dt);
    } else {
      const dur = Store.clipDur(d.type, c);
      c.start = this.snap(Math.max(0, o.start + dt), dur, d.id);
      tip = U.fmt(c.start);
    }
    Store.changed('timeline-drag');
    this.showTip(e, tip);
  },

  /* Arrastar vários itens juntos (todos andam o mesmo tempo; a trilha principal fica onde está) */
  startGroup(d) {
    d.group = Store.selItems().filter(x => x.type !== 'video').map(x => ({ type: x.type, c: x.c, s0: x.c.start }));
    d.ids = d.group.map(x => x.c.id);
    d.lastDt = 0;
    Store.checkpoint();
  },
  moveGroup(d, e, dx) {
    const me = d.group.find(x => x.c.id === d.id);
    let dt = dx / this.pps;
    if (me) dt = this.snap(Math.max(0, me.s0 + dt), Store.clipDur(me.type, me.c), d.ids) - me.s0;
    const minS = Math.min(...d.group.map(x => x.s0));
    if (minS + dt < 0) dt = -minS;
    if (Store.canShift(d.group, dt)) d.lastDt = dt;
    for (const x of d.group) x.c.start = x.s0 + d.lastDt;
    Store.changed('timeline-drag');
    this.showTip(e, `${d.group.length} itens · ${d.lastDt >= 0 ? '+' : '−'}${U.fmt(Math.abs(d.lastDt))}`);
  },

  /* Arrastar entre trilhas: uma "sombra" segue o ponteiro e mostra onde o item vai cair */
  startGhost(d) {
    const src = this.content.querySelector(`.clip[data-id="${d.id}"]`);
    if (!src) return;
    const c = Store.list(d.type).find(x => x.id === d.id);
    d.dur = Store.clipDur(d.type, c);
    d.ghost = src.cloneNode(true);
    d.ghost.classList.remove('selected', 'compact');
    d.ghost.classList.add('ghost');
    Object.assign(d.ghost.style, { top: '0px', bottom: 'auto', transform: 'none' });
    this.content.append(d.ghost);
    src.classList.add('drag-src');
  },
  moveGhost(d, e) {
    const row = this.rowAt(e.clientY);
    const n = Store.overlayLayers();
    const t = Math.max(0, this.timeAt(e.clientX) - d.grabT);
    const g = d.ghost.style;
    const canMain = d.type === 'video' || d.type === 'overlay';
    let T = null, rowEl = row.el, left = this.xOf(t), tip = '';
    d.ghost.classList.remove('invalid');
    if (row.kind === 'video' && canMain) {
      const idx = this.indexAt(this.timeAt(e.clientX));
      T = { kind: 'video', index: idx };
      this.showInsertAt(rowEl, this.xOf(this.indexX(idx)));
      tip = 'Trilha principal';
    } else if (row.kind === 'video' || row.kind === 'audio') {
      d.ghost.classList.add('invalid');
      this.hideInsert();
      tip = row.kind === 'audio' ? 'Aqui só entram músicas e áudios' : 'Textos e efeitos ficam nas camadas acima do vídeo';
    } else {
      // acima da camada mais alta = cria uma camada nova
      const layer = row.kind === 'overlay' ? row.layer : n;
      let s = this.snap(t, d.dur, d.id);
      if (layer < n) s = Store.freeStart(layer, s, d.dur, d.id);
      T = { kind: 'layer', layer, start: s };
      rowEl = layer < n ? this.ovRow(layer).el : this.row('ovnew').el;
      left = this.xOf(s);
      this.hideInsert();
      tip = (layer < n ? `Camada ${layer + 1}` : 'Nova camada') + ' · ' + U.fmt(s);
    }
    g.left = left + 'px';
    g.top = rowEl.offsetTop + 'px';
    g.height = rowEl.offsetHeight + 'px';
    d.target = T;
    this.showTip(e, tip);
  },

  /** Limites para aparar um item de camada sem encostar por cima do vizinho */
  neighbors(c, o, end) {
    const nb = Store.layerItems(c.layer || 0, c.id);
    return {
      prevEnd: Math.max(0, ...nb.filter(x => x.e <= o.start + 1e-3).map(x => x.e)),
      nextStart: Math.min(Infinity, ...nb.filter(x => x.s >= end - 1e-3).map(x => x.s)),
    };
  },
  trim(d, c, o, dt) {
    const minD = 0.1;
    if (d.type === 'video') {
      const m = Store.media(c.mediaId);
      const sp = c.speed || 1;
      if (m.type === 'image') {
        const delta = d.handle === 'r' ? dt : -dt;
        c.out = U.clamp(o.out + delta, o.in + minD, o.in + 3600);
      } else if (d.handle === 'l') {
        c.in = U.clamp(o.in + dt * sp, 0, o.out - minD * sp);
      } else {
        c.out = U.clamp(o.out + dt * sp, o.in + minD * sp, m.duration);
      }
      return U.fmt(Speed.dur(c));
    }
    if (d.type === 'overlay') {
      const m = Store.media(c.mediaId);
      const sp = Speed.pts(c) ? Speed.rateAt(c, 0) : (c.speed || 1);
      const end = o.start + (o.out - o.in) / sp;
      const { prevEnd, nextStart } = this.neighbors(c, o, end);
      if (d.handle === 'l') {
        let ns = this.snapPoint(o.start + dt, d.id);
        ns = U.clamp(ns, Math.max(prevEnd, m.type === 'image' ? 0 : Math.max(0, o.start - o.in / sp)), end - minD);
        c.start = ns;
        if (m.type === 'image') c.out = o.out - (ns - o.start);
        else c.in = o.in + (ns - o.start) * sp;
      } else {
        const ne = Math.min(this.snapPoint(end + dt, d.id), nextStart);
        c.out = U.clamp(o.in + (ne - o.start) * sp, o.in + minD * sp, m.type === 'image' ? o.in + 3600 : m.duration);
      }
      return U.fmt(Speed.dur(c));
    }
    if (d.type === 'text' || d.type === 'effect') {
      const end = o.start + o.duration;
      const { prevEnd, nextStart } = this.neighbors(c, o, end);
      if (d.handle === 'l') {
        let ns = U.clamp(o.start + dt, prevEnd, end - 0.2);
        ns = U.clamp(this.snapPoint(ns, d.id), prevEnd, end - 0.2);
        c.start = ns;
        c.duration = end - c.start;
      } else {
        const ne = Math.min(this.snapPoint(Math.max(o.start + 0.2, end + dt), d.id), nextStart);
        c.duration = Math.max(0.2, ne - o.start);
      }
      return U.fmt(c.duration);
    }
    // áudio
    const m = Store.media(c.mediaId);
    const sp = c.speed || 1;
    if (d.handle === 'l') {
      const end = o.start + (o.out - o.in) / sp;
      let ns = o.start + dt;
      ns = this.snapPoint(ns, d.id);
      ns = U.clamp(ns, Math.max(0, o.start - o.in / sp), end - 0.2);
      c.start = ns;
      c.in = o.in + (ns - o.start) * sp;
    } else {
      c.out = U.clamp(o.out + dt * sp, o.in + 0.2 * sp, m.duration);
    }
    return U.fmt(Store.audioDur(c));
  },

  onUp() {
    const d = this.drag;
    this.drag = null;
    window.removeEventListener('pointermove', this._mv);
    window.removeEventListener('pointerup', this._up);
    document.body.classList.remove('tl-dragging', 'tl-trimming');
    this.hideInsert();
    this.hideTip();
    if (!d) return;
    if (!d.started) {
      // clique simples num item de uma seleção múltipla: fica só ele
      if (d.inGroup) Store.select(d.type, d.id);
      return;
    }
    if (d.ghost) {
      d.ghost.remove();
      const T = d.target;
      if (T && d.type === 'video') {
        if (T.kind === 'video') Store.moveVideo(d.id, T.index);
        else Store.moveToOverlay(d.id, T.layer, T.start);
      } else if (T && d.type === 'overlay' && T.kind === 'video') {
        Store.moveToMain(d.id, T.index);
      } else if (T && T.kind === 'layer') {
        Store.moveFree(d.type, d.id, T.layer, T.start);
      }
    }
    Store.changed('timeline');
  },

  /* Clique no vazio: tira a seleção e leva o cursor até ali. Arrastar no vazio: caixa de seleção (como no CapCut). */
  startMarquee(e) {
    e.preventDefault();
    const add = e.ctrlKey || e.metaKey || e.shiftKey;
    const base = add ? [...Store.selection] : [];
    const m = { x0: e.clientX, y0: e.clientY, moved: false, hits: [] };
    const box = this.marquee;
    const mv = ev => {
      if (!m.moved && Math.hypot(ev.clientX - m.x0, ev.clientY - m.y0) < 4) return;
      if (!m.moved) { m.moved = true; this.content.append(box); }
      const r = this.content.getBoundingClientRect();
      const x1 = Math.min(m.x0, ev.clientX), x2 = Math.max(m.x0, ev.clientX);
      const y1 = Math.min(m.y0, ev.clientY), y2 = Math.max(m.y0, ev.clientY);
      Object.assign(box.style, { display: 'block', left: x1 - r.left + 'px', top: y1 - r.top + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px' });
      m.hits = [];
      for (const el of this.content.querySelectorAll('.clip:not(.ghost)')) {
        const b = el.getBoundingClientRect();
        const hit = b.right > x1 && b.left < x2 && b.bottom > y1 && b.top < y2;
        const inBase = base.some(s => s.type === el.dataset.type && s.id === el.dataset.id);
        el.classList.toggle('selected', hit || inBase);
        if (hit) m.hits.push({ type: el.dataset.type, id: el.dataset.id });
      }
    };
    const up = ev => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      box.style.display = 'none';
      if (!m.moved) {
        if (!add) Store.select(null);
        if (Engine.playing) Engine.pause();
        Engine.seek(this.timeAt(ev.clientX));
        return;
      }
      Store.setSelection([...base, ...m.hits]);
    };
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
  },

  snapPoints(except) {
    const ex = Array.isArray(except) ? except : [except];
    const pts = [0, Engine.time];
    for (const it of Store.layout()) if (!ex.includes(it.clip.id)) pts.push(it.start, it.end);
    for (const type of Store.FREE) {
      for (const c of Store.list(type)) if (!ex.includes(c.id)) pts.push(c.start, c.start + Store.clipDur(type, c));
    }
    for (const c of Store.state.audio) {
      if (!ex.includes(c.id)) pts.push(c.start, c.start + Store.audioDur(c));
      for (const b of Beats.timeline(c)) pts.push(b.t); // encaixa nas batidas, como no CapCut
    }
    return pts;
  },
  snap(start, dur, except) {
    const th = 8 / this.pps;
    let best = start, bd = th;
    for (const p of this.snapPoints(except)) {
      if (Math.abs(p - start) < bd) { bd = Math.abs(p - start); best = p; }
      if (Math.abs(p - (start + dur)) < bd) { bd = Math.abs(p - (start + dur)); best = p - dur; }
    }
    return Math.max(0, best);
  },
  snapPoint(t, except) {
    const th = 8 / this.pps;
    let best = t, bd = th;
    for (const p of this.snapPoints(except)) if (Math.abs(p - t) < bd) { bd = Math.abs(p - t); best = p; }
    return best;
  },

  indexAt(t) {
    const L = Store.layout();
    for (let i = 0; i < L.length; i++) if (t < L[i].start + L[i].dur / 2) return i;
    return L.length;
  },
  indexX(idx) {
    const L = Store.layout();
    return idx < L.length ? L[idx].start : L.length ? L[L.length - 1].end : 0;
  },
  /** Corte (entre dois clipes da trilha principal) mais perto do ponteiro */
  cutAt(clientX) {
    const L = Store.layout();
    if (L.length < 2) return null;
    const t = this.timeAt(clientX);
    let best = null, bd = Infinity;
    for (let i = 0; i < L.length - 1; i++) {
      const d = Math.abs(L[i].end - t);
      if (d < bd) { bd = d; best = { t: L[i].end, id: L[i].clip.id }; }
    }
    return best;
  },
  showInsertAt(track, x) {
    const el = typeof track === 'string' ? (this.tracks[track] || this.row(track).el) : track;
    const s = this.insert.style;
    s.display = 'block';
    s.left = x + 'px';
    s.top = el.offsetTop - 4 + 'px';
    s.height = el.offsetHeight + 8 + 'px';
  },
  /** Caixa que mostra onde um item arrastado de um painel vai cair numa camada */
  showDropBox(rowEl, start, dur, label) {
    const s = this.dropBox.style;
    s.display = 'flex';
    s.left = this.xOf(start) + 'px';
    s.width = Math.max(8, dur * this.pps) + 'px';
    s.top = rowEl.offsetTop + 'px';
    s.height = rowEl.offsetHeight + 'px';
    this.dropBox.textContent = label || '';
  },
  clearDropMarks() {
    for (const el of this.content.querySelectorAll('.drop-target')) el.classList.remove('drop-target');
  },
  hideInsert() {
    this.insert.style.display = 'none';
    if (this.dropBox) this.dropBox.style.display = 'none';
    if (this.content) this.clearDropMarks();
  },
  showTip(e, text) {
    if (!text) return;
    const r = this.view.getBoundingClientRect();
    const s = this.tipEl.style;
    this.tipEl.textContent = text;
    s.display = 'block';
    s.left = U.clamp(e.clientX - r.left + 12, 0, r.width - 170) + 'px';
    s.top = '4px';
  },
  hideTip() { this.tipEl.style.display = 'none'; },

  /* ---------- Menu do botão direito ---------- */
  onContext(e) {
    const el = e.target.closest('.clip');
    if (!el) return;
    e.preventDefault();
    const type = el.dataset.type, id = el.dataset.id;
    if (Store.selection.length > 1 && Store.isSel(type, id)) {
      const n = Store.selection.length;
      Popover.openAt(e.clientX, e.clientY, `${n} itens selecionados`, [
        { label: 'Criar clipe composto', icon: 'group', key: 'Ctrl+G', onClick: () => Store.groupSel() },
        { label: `Excluir os ${n} itens`, icon: 'trash', key: 'Del', danger: true, onClick: () => Store.deleteSel() },
        { label: 'Tirar a seleção', icon: 'x', key: 'Esc', onClick: () => Store.select(null) },
      ]);
      return;
    }
    Store.select(type, id);
    const c = Store.getSel();
    if (!c) return;
    const m = c.mediaId ? Store.media(c.mediaId) : null;
    const isVid = type === 'video' || type === 'overlay';
    const items = [];
    if (c.comp) {
      items.push({ label: 'Editar clipe composto', icon: 'enter', onClick: () => Store.enterComp(type, id) });
      items.push({ label: 'Desfazer clipe composto', icon: 'ungroup', key: 'Ctrl+Shift+G', onClick: () => Store.ungroup(type, id) });
    }
    items.push(
      { label: 'Dividir no cursor', icon: 'scissors', key: 'S', onClick: () => Store.split(Engine.time) },
      { label: 'Duplicar', icon: 'copy', key: 'Ctrl+D', onClick: () => Store.duplicateSel() });
    if (isVid && m && m.type === 'video') items.push({ label: 'Extrair áudio', icon: 'music', onClick: () => Store.extractAudio() });
    if (type === 'video' && m && m.type === 'video') items.push({ label: 'Congelar quadro', icon: 'snowflake', onClick: () => App.freezeFrame() });
    if (isVid || type === 'text') items.push({ label: 'Keyframe no cursor', icon: 'diamond', key: 'K', onClick: () => App.keyframe() });
    if (isVid || type === 'text') items.push({ label: 'Animações…', icon: 'anim', onClick: () => { Store.ui.tab[type] = 'anim'; Panels.renderInspector(); } });
    if (isVid) items.push({ label: type === 'video' ? 'Mover para uma camada' : 'Mover para a trilha principal', icon: 'layers', onClick: () => Store.toggleOverlay() });
    if (Store.FREE.includes(type)) {
      items.push({ label: 'Subir uma camada', icon: 'front', onClick: () => Store.reorderFree(type, id, 1) });
      if ((c.layer || 0) > 0) items.push({ label: 'Descer uma camada', icon: 'back', onClick: () => Store.reorderFree(type, id, -1) });
    }
    if (type === 'audio') {
      items.push({ label: 'Marcar batida aqui', icon: 'flag', key: 'M', onClick: () => App.addMark() });
      if (m) items.push({ label: 'Baixar este áudio', icon: 'download', onClick: () => Media.download(m) });
    }
    if (type !== 'audio' && !c.comp) items.push({ label: 'Criar clipe composto', icon: 'group', key: 'Ctrl+G', onClick: () => Store.groupSel() });
    items.push({ label: 'Excluir', icon: 'trash', key: 'Del', danger: true, onClick: () => Store.deleteSel() });
    Popover.openAt(e.clientX, e.clientY, null, items);
  },

  /** Distribui a altura disponível entre as trilhas; com muitas camadas, a área rola na vertical */
  fitTracks() {
    const tl = $('#timeline');
    if (!tl) return;
    const ruler = this.ruler.clientHeight || 24;
    const cr = $('#tlCrumbs');
    const bar = ($('.tl-toolbar', tl).offsetHeight || 40) + (cr && !cr.hidden ? cr.offsetHeight : 0);
    const gap = 6, ovnew = 16;
    const n = Math.max(1, this.rows.filter(r => r.kind === 'overlay').length);
    const avail = Math.max(150, tl.clientHeight - bar - ruler - gap * (3 + n) - ovnew - 12);
    const spec = { overlay: [0.2, 30, 64], video: [0.5, 48, 130], audio: [0.3, 32, 90] };
    const tw = 0.2 * Math.max(2, n) + 0.5 + 0.3;
    const root = document.documentElement.style;
    let changed = false;
    for (const [k, [w, mn, mx]] of Object.entries(spec)) {
      const v = Math.round(U.clamp((avail * w) / tw, mn, mx)) + 'px';
      if (root.getPropertyValue('--trk-' + k) !== v) { root.setProperty('--trk-' + k, v); changed = true; }
    }
    root.setProperty('--trk-gap', gap + 'px');
    root.setProperty('--trk-ovnew', ovnew + 'px');
    if (changed) this.render();
  },

  /* ---------- Soltar mídia, textos, efeitos, transições e animações vindos dos painéis ---------- */
  /** Onde cai um item de camada (vídeo/foto, texto ou efeito) solto no ponteiro */
  layerTarget(e, dur) {
    const t = this.timeAt(e.clientX);
    const row = this.rowAt(e.clientY);
    const n = Store.overlayLayers();
    const layer = row.kind === 'overlay' ? row.layer : row.kind === 'ovnew' ? n : Store.topSlot(t, dur);
    const start = layer < n ? Store.freeStart(layer, t, dur) : t;
    return { kind: 'layer', t, layer, start, dur, isNew: layer >= n };
  },
  /** Mídia: áudio vai para a trilha de áudio; vídeo/foto vai para a trilha principal ou para uma camada */
  mediaTarget(e, m) {
    const t = this.timeAt(e.clientX);
    if (m && m.type === 'audio') return { kind: 'audio', t };
    const row = this.rowAt(e.clientY);
    if (row.kind === 'video' || row.kind === 'audio') return { kind: 'video', t, index: this.indexAt(t) };
    return this.layerTarget(e, m ? (m.type === 'image' ? 5 : m.duration) : 3);
  },
  showLayerTarget(tgt) {
    const rowEl = tgt.isNew ? this.row('ovnew').el : this.ovRow(tgt.layer).el;
    this.showDropBox(rowEl, tgt.start, tgt.dur, tgt.isNew ? 'Nova camada' : '');
  },
  onDragOver(e) {
    const types = [...(e.dataTransfer.types || [])];
    const has = t => types.includes(t);
    this.clearDropMarks();
    this.insert.style.display = 'none';
    this.dropBox.style.display = 'none';
    if (has(DT.effect) || has(DT.text)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      this.showLayerTarget(this.layerTarget(e, this.dragDur || (has(DT.text) ? 3 : 2)));
      return;
    }
    if (has(DT.trans)) {
      e.preventDefault();
      const cut = this.cutAt(e.clientX);
      if (!cut) { e.dataTransfer.dropEffect = 'none'; return; }
      e.dataTransfer.dropEffect = 'copy';
      const mk = this.content.querySelector(`.tr-marker[data-tr="${cut.id}"]`);
      if (mk) mk.classList.add('drop-target');
      this.showInsertAt(this.row('video').el, this.xOf(cut.t));
      return;
    }
    if (has(DT.anim)) {
      const clipEl = e.target.closest && e.target.closest('.clip');
      if (clipEl && ['video', 'overlay', 'text'].includes(clipEl.dataset.type)) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        clipEl.classList.add('drop-target');
      } else e.dataTransfer.dropEffect = 'none';
      return;
    }
    const isMedia = has(DT.media);
    const isFiles = has('Files');
    if (!isMedia && !isFiles) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const tgt = this.mediaTarget(e, App.dragMedia);
    if (tgt.kind === 'audio') this.showInsertAt(this.row('audio').el, this.xOf(tgt.t));
    else if (tgt.kind === 'video') this.showInsertAt(this.row('video').el, this.xOf(this.indexX(tgt.index)));
    else this.showLayerTarget(tgt);
  },
  onDrop(e) {
    const dt = e.dataTransfer;
    this.hideInsert();
    document.body.classList.remove('tl-dnd');
    const t = this.timeAt(e.clientX);
    const stop = () => { e.preventDefault(); e.stopPropagation(); };

    const fxType = dt.getData(DT.effect);
    if (fxType) {
      stop();
      const def = EFFECT_MAP[fxType];
      const tgt = this.layerTarget(e, def ? def.dur : 2);
      Store.addEffect(fxType, tgt.start, null, tgt.layer);
      return;
    }
    const txt = dt.getData(DT.text);
    if (txt !== '') {
      stop();
      const p = TEXT_PRESETS[+txt] || TEXT_PRESETS[0];
      const tgt = this.layerTarget(e, 3);
      Store.ui.tab.text = 'text';
      Store.addText(p.style, tgt.start, tgt.layer);
      setTimeout(() => Panels.focusText(true), 40);
      return;
    }
    const tr = dt.getData(DT.trans);
    if (tr) {
      stop();
      const cut = this.cutAt(e.clientX);
      if (!cut) { U.toast('Coloque pelo menos dois clipes na trilha principal para usar uma transição', 'info', 4000); return; }
      Store.setTransition(cut.id, tr);
      U.toast(`Transição "${(TRANSITIONS.find(x => x.id === tr) || {}).name || tr}" aplicada`, 'success', 1800);
      return;
    }
    const an = dt.getData(DT.anim);
    if (an) {
      stop();
      let a = null;
      try { a = JSON.parse(an); } catch (err) { a = null; }
      const clipEl = e.target.closest && e.target.closest('.clip');
      if (!a || !clipEl) { U.toast('Solte a animação em cima de um clipe da linha do tempo', 'info'); return; }
      Store.applyAnim(clipEl.dataset.type, clipEl.dataset.id, a.kind, a.id);
      return;
    }
    const id = dt.getData(DT.media);
    if (id) {
      stop();
      App.endFileDrag();
      const m = Store.media(id);
      if (!m) return;
      const tgt = this.mediaTarget(e, m);
      if (tgt.kind === 'audio') Store.addAudioClip(m, t);
      else if (tgt.kind === 'layer') Store.addOverlay(m, tgt.start, tgt.layer);
      else Store.addVideoClip(m, tgt.index);
    } else if (dt.files && dt.files.length) {
      stop();
      App.endFileDrag();
      const tgt = this.mediaTarget(e, null);
      Media.importFiles(dt.files, { timeline: true, overlay: tgt.kind === 'layer', layer: tgt.layer, time: tgt.kind === 'layer' ? tgt.start : t, index: this.indexAt(t) });
    }
  },
};
