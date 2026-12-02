'use strict';
/* Painel esquerdo (Mídia, Áudio, Texto, Transições, Efeitos) e inspetor de propriedades (direita) */

const TEXT_PRESETS = [
  { id: 'title', name: 'Título', sample: 'Título', style: { text: 'Seu título aqui', font: 'Segoe UI', size: 110, bold: true, color: '#ffffff', shadow: true, y: 0.5, enter: { type: 'pop', duration: 0.6 } } },
  { id: 'subtitle', name: 'Subtítulo', sample: 'Subtítulo', style: { text: 'Subtítulo', font: 'Segoe UI', size: 62, color: '#ffffff', shadow: true, y: 0.64, enter: { type: 'slide', duration: 0.6 } } },
  { id: 'caption', name: 'Legenda', sample: 'Legenda', style: { text: 'Sua legenda aqui', font: 'Segoe UI', size: 46, color: '#ffffff', bg: true, bgColor: '#000000', bgOpacity: 0.6, y: 0.86 } },
  { id: 'script', name: 'Manuscrito', sample: 'Minha Viagem', style: { text: 'Minha Viagem', font: 'Segoe Script', size: 96, bold: true, color: '#ffffff', shadow: true, x: 0.62, y: 0.25 } },
  { id: 'highlight', name: 'Destaque', sample: 'DESTAQUE', style: { text: 'DESTAQUE', font: 'Segoe UI', size: 72, bold: true, color: '#111111', bg: true, bgColor: '#FFD60A', bgOpacity: 1, y: 0.5, enter: { type: 'pop', duration: 0.5 } } },
  { id: 'neon', name: 'Neon', sample: 'NEON', style: { text: 'NEON', font: 'Bahnschrift', size: 120, bold: true, color: '#5eead4', glow: true, y: 0.5 } },
  { id: 'impact', name: 'Impacto', sample: 'IMPACTO', style: { text: 'IMPACTO', font: 'Impact', size: 130, color: '#ffffff', outline: true, outlineColor: '#000000', y: 0.5, enter: { type: 'pop', duration: 0.4 } } },
  { id: 'classic', name: 'Clássico', sample: 'Era uma vez…', style: { text: 'Era uma vez…', font: 'Georgia', size: 80, italic: true, color: '#ffffff', shadow: true, y: 0.5 } },
  { id: 'typing', name: 'Digitando', sample: 'Digitando_', style: { text: 'Digitando...', font: 'Courier New', size: 70, bold: true, color: '#ffffff', bg: true, bgColor: '#0f172a', bgOpacity: 0.75, y: 0.5, enter: { type: 'type', duration: 1.5 }, duration: 4 } },
  { id: 'credits', name: 'Créditos', sample: 'Fim', style: { text: 'Fim\nObrigado por assistir', font: 'Segoe UI', size: 70, color: '#ffffff', y: 0.5, enter: { type: 'fade', duration: 1 }, exit: { type: 'fade', duration: 1 }, duration: 4 } },
];
const FONTS = ['Segoe UI', 'Arial', 'Bahnschrift', 'Calibri', 'Georgia', 'Times New Roman', 'Trebuchet MS', 'Verdana', 'Impact', 'Courier New', 'Segoe Script', 'Segoe Print', 'Comic Sans MS'];
const COLORS = ['#ffffff', '#000000', '#f43f5e', '#f97316', '#facc15', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899'];
const BG_COLORS = ['#000000', '#ffffff', '#0f172a', '#1e3a8a', '#14532d', '#7f1d1d', '#FFD60A', '#f97316'];

function toHex6(c) {
  let x = String(c || '#000000').trim();
  if (/^#[0-9a-f]{3}$/i.test(x)) x = '#' + x.slice(1).split('').map(k => k + k).join('');
  return /^#[0-9a-f]{6}$/i.test(x) ? x.toLowerCase() : '#000000';
}

/* ---------- Construtores de controles do inspetor ---------- */
const UI = {
  section(title, opts, ...kids) {
    opts = opts || {};
    return h('div', { class: 'ins-section', id: opts.id || null },
      title || opts.right ? h('div', { class: 'ins-section-head' }, h('div', { class: 'ins-title' }, title || ''), opts.right || null) : null,
      kids);
  },
  sub(t) { return h('div', { class: 'ins-sub' }, t); },
  row(label, ctl) { return h('div', { class: 'ins-row' }, h('label', {}, label), ctl); },
  hint(text, icon = 'info') { return h('div', { class: 'hint' }, Icons.el(icon, 17), h('span', {}, text)); },
  src(o) { return o.rerender ? 'timeline' : 'inspector'; },

  slider(o) {
    const fmt = o.fmt || (v => String(v));
    const pill = h('span', { class: 'val-pill' }, fmt(o.get()));
    const r = h('input', { type: 'range', min: o.min, max: o.max, step: o.step || 0.01 });
    r.value = o.get();
    U.paintRange(r);
    r.addEventListener('input', () => {
      Store.checkpoint(o.key || null);
      o.set(parseFloat(r.value));
      pill.textContent = fmt(o.get());
      Store.changed('inspector');
    });
    if (o.reset != null) {
      r.title = 'Clique duas vezes para redefinir';
      r.addEventListener('dblclick', () => {
        Store.checkpoint();
        o.set(o.reset);
        r.value = o.reset;
        U.paintRange(r);
        pill.textContent = fmt(o.get());
        Store.changed('inspector');
      });
    }
    const wrap = h('div', { class: 'slider-wrap' }, r, pill);
    return o.label ? UI.row(o.label, wrap) : wrap;
  },
  select(o) {
    const s = h('select', {}, o.options.map(([v, l]) => h('option', { value: v }, l)));
    s.value = o.get();
    s.addEventListener('change', () => { Store.checkpoint(); o.set(s.value); Store.changed(UI.src(o)); });
    const wrap = h('div', { class: 'sel-wrap' }, s, Icons.el('chevronDown', 18));
    return o.label ? UI.row(o.label, wrap) : wrap;
  },
  seg(o) {
    const wrap = h('div', { class: 'seg' });
    const btns = o.options.map(([v, label, icon]) => h('button', {
      class: o.get() === v ? 'active' : '',
      title: label,
      onclick: () => {
        Store.checkpoint();
        o.set(v);
        btns.forEach((b, i) => b.classList.toggle('active', o.options[i][0] === o.get()));
        Store.changed(UI.src(o));
      },
    }, icon ? Icons.el(icon, 16) : null, o.iconOnly ? null : label));
    wrap.append(...btns);
    return o.label ? UI.row(o.label, wrap) : wrap;
  },
  toggle(o) {
    const b = h('button', {
      class: 'switch' + (o.get() ? ' on' : ''), role: 'switch', 'aria-checked': String(!!o.get()),
      'aria-label': o.label || 'Ativar', disabled: !!o.disabled,
      onclick: () => {
        Store.checkpoint();
        o.set(!o.get());
        b.classList.toggle('on', !!o.get());
        b.setAttribute('aria-checked', String(!!o.get()));
        Store.changed(UI.src(o));
      },
    });
    return o.label ? h('div', { class: 'toggle-row' }, h('label', {}, o.label), b) : b;
  },
  chips(o) {
    const wrap = h('div', { class: 'chips' });
    const btns = o.options.map(([v, label]) => h('button', {
      class: 'chip' + (Math.abs(o.get() - v) < 1e-6 ? ' active' : ''),
      onclick: () => {
        Store.checkpoint();
        o.set(v);
        btns.forEach((b, i) => b.classList.toggle('active', Math.abs(o.options[i][0] - o.get()) < 1e-6));
        Store.changed(UI.src(o));
      },
    }, label));
    wrap.append(...btns);
    return o.label ? UI.row(o.label, wrap) : wrap;
  },
  tiles(o) {
    const grid = h('div', { class: 'tile-grid' + (o.cols ? ' cols-' + o.cols : '') });
    const btns = o.items.map(it => h('button', {
      class: 'tile' + (o.get() === it.id ? ' active' : ''), title: it.name,
      onclick: () => {
        Store.checkpoint();
        o.set(it.id);
        btns.forEach((b, i) => b.classList.toggle('active', o.items[i].id === o.get()));
        Store.changed(UI.src(o));
      },
    }, h('div', { class: 'tile-box' }, Icons.el(it.icon, 22)), h('span', {}, it.name)));
    grid.append(...btns);
    return grid;
  },
  colors(o) {
    const wrap = h('div', { class: 'swatches' });
    const inp = h('input', { type: 'color', 'aria-label': 'Escolher cor' });
    inp.value = toHex6(o.get());
    const paint = () => {
      for (const s of wrap.querySelectorAll('.swatch')) s.classList.toggle('active', s.dataset.c.toLowerCase() === String(o.get()).toLowerCase());
    };
    for (const col of o.palette) {
      wrap.append(h('button', {
        class: 'swatch', 'data-c': col, style: `background:${col}`, title: col,
        onclick: () => { Store.checkpoint(); o.set(col); inp.value = toHex6(col); paint(); Store.changed('inspector'); },
      }));
    }
    inp.addEventListener('input', () => { Store.checkpoint(o.key || null); o.set(inp.value); paint(); Store.changed('inspector'); });
    wrap.append(h('label', { class: 'color-pick', title: 'Outra cor' }, inp));
    paint();
    return o.label ? UI.row(o.label, wrap) : wrap;
  },
  iconToggle(icon, title, get, set) {
    const b = h('button', {
      class: 'icon-toggle' + (get() ? ' active' : ''), title, 'aria-pressed': String(!!get()),
      onclick: () => { Store.checkpoint(); set(!get()); b.classList.toggle('active', !!get()); Store.changed('inspector'); },
    }, Icons.el(icon, 18));
    return b;
  },
  iconBtn(icon, title, fn) {
    return h('button', { class: 'icon-toggle', title, onclick: () => { Store.checkpoint(); fn(); Store.changed('inspector'); } }, Icons.el(icon, 18));
  },
};

const Panels = {
  previewAudio: null,
  previewId: null,
  _insKey: null,
  _lastView: null,

  init() {
    this.left = $('#leftPanel');
    this.insp = $('#inspector');
    for (const b of $$('#rail .rail-btn')) {
      b.addEventListener('click', () => {
        if (b.dataset.action === 'export') { Exporter.open(); return; }
        const collapsed = $('#workspace').classList.contains('panel-collapsed');
        if (Store.ui.leftView === b.dataset.view && !collapsed) { Layout.toggleLeft(true); return; }
        if (collapsed) Layout.toggleLeft(false);
        this.setView(b.dataset.view);
      });
    }
    this.renderLeftSoon = U.rafThrottle(() => this.renderLeft());
    this.renderInspectorSoon = U.rafThrottle(() => this.renderInspector());
    this._live = [];
    this.renderLeft();
    this.renderInspector();
  },

  setView(v) {
    Store.ui.leftView = v;
    for (const b of $$('#rail .rail-btn')) b.classList.toggle('active', b.dataset.view === v);
    this.renderLeft();
  },

  /* =============== Painel esquerdo =============== */
  renderLeft() {
    if (App.dragMedia || Timeline.dnd) { this._pendingLeft = true; return; }
    const v = Store.ui.leftView;
    const prev = this.left.querySelector('.panel-body');
    const scroll = prev ? prev.scrollTop : 0;
    const view = ({
      media: () => this.viewMedia(),
      audio: () => this.viewAudio(),
      text: () => this.viewText(),
      transitions: () => this.viewTransitions(),
      anims: () => this.viewAnims(),
      effects: () => this.viewEffects(),
    }[v] || (() => this.viewMedia()))();
    const body = h('div', { class: 'panel-body' }, view.body);
    this.left.replaceChildren(
      h('div', { class: 'panel-head' }, h('h2', {}, view.title), view.count ? h('span', { class: 'panel-count' }, view.count) : null),
      body);
    if (this._lastView === v) body.scrollTop = scroll;
    this._lastView = v;
  },

  dropHint(title, text, small, icon = 'upload') {
    return h('div', { class: 'drop-hint' }, Icons.el(icon, 34), h('strong', {}, title), text, small ? h('small', {}, small) : null);
  },

  viewMedia() {
    const items = Store.state.media;
    const body = [h('button', { class: 'import-btn', onclick: () => App.openFile() }, Icons.el('upload', 22), 'Importar mídia')];
    if (!items.length) {
      body.push(this.dropHint('Arraste arquivos para cá', 'Vídeos, fotos e músicas do seu computador.', 'MP4, WebM, MOV · JPG, PNG, WebP · MP3, WAV, M4A'));
    } else {
      body.push(h('div', { class: 'media-grid' }, items.map(m => this.mediaCard(m))));
    }
    return { title: 'Mídia', count: items.length || null, body };
  },

  mediaCard(m) {
    const rt = Store.rt(m.id);
    const used = Store.isUsed(m.id);
    const icon = m.type === 'video' ? 'video' : m.type === 'image' ? 'image' : 'music';
    const card = h('div', { class: 'media-card', draggable: 'true', title: `${m.name}\nArraste para a linha do tempo ou clique em +` },
      h('div', { class: 'media-thumb' + (m.type === 'audio' ? ' audio' : '') },
        m.type === 'audio' ? Icons.el('music', 30) : rt.thumbUrl ? h('img', { src: rt.thumbUrl, alt: '', draggable: 'false' }) : h('div', { class: 'thumb-loading' }, Icons.el('loader', 22)),
        m.type !== 'audio' ? h('span', { class: 'badge-type' }, Icons.el(icon, 18)) : null,
        m.type !== 'image' ? h('span', { class: 'badge-dur' }, U.fmtShort(m.duration)) : null,
        used ? h('span', { class: 'badge-used', title: 'Em uso na linha do tempo' }, Icons.el('check', 12)) : null,
        h('div', { class: 'media-actions' },
          h('button', { class: 'mini-btn del', title: 'Remover da biblioteca', onclick: e => { e.stopPropagation(); this.removeMedia(m); } }, Icons.el('trash', 14)),
          m.type === 'video' ? h('button', { class: 'mini-btn aud', title: 'Extrair o áudio para a biblioteca (WAV)', onclick: e => { e.stopPropagation(); Media.audioFor(m); } }, Icons.el('music', 13)) : null,
          m.type !== 'audio' ? h('button', { class: 'mini-btn ovl', title: 'Sobrepor no cursor (picture-in-picture)', onclick: e => { e.stopPropagation(); Store.addOverlay(m, Engine.time); } }, Icons.el('layers', 14)) : null,
          h('button', { class: 'mini-btn add', title: 'Adicionar à linha do tempo', onclick: e => { e.stopPropagation(); this.addMedia(m); } }, Icons.el('plus', 16)))),
      h('div', { class: 'media-name' }, m.name));
    this.bindDrag(card, m);
    card.addEventListener('dblclick', () => this.addMedia(m));
    return card;
  },

  bindDrag(el, m) {
    el.addEventListener('dragstart', e => {
      e.dataTransfer.setData('application/x-markedit-media', m.id);
      e.dataTransfer.effectAllowed = 'copy';
      App.dragMedia = m;
    });
    el.addEventListener('dragend', () => {
      App.dragMedia = null;
      Timeline.hideInsert();
      if (this._pendingLeft) { this._pendingLeft = false; this.renderLeftSoon(); }
    });
  },

  addMedia(m) {
    if (m.type === 'audio') Store.addAudioClip(m, Engine.time >= Store.duration() - 0.05 ? 0 : Engine.time);
    else {
      const wasEmpty = !Store.state.video.length;
      Store.addVideoClip(m);
      if (wasEmpty) Timeline.zoomFit();
    }
  },

  async removeMedia(m) {
    if (Store.isUsed(m.id)) {
      const ok = await Modal.confirm({
        title: 'Remover esta mídia?',
        message: `"${m.name}" está sendo usada na linha do tempo. Os clipes que usam este arquivo também serão removidos.`,
        ok: 'Remover', danger: true, icon: 'trash',
      });
      if (!ok) return;
    }
    if (this.previewId === m.id && this.previewAudio) { this.previewAudio.pause(); this.previewId = null; }
    Store.removeMedia(m.id);
    Persist.releaseFile(m.id);
  },

  viewAudio() {
    const items = Store.state.media.filter(m => m.type === 'audio');
    const body = [
      h('button', { class: 'import-btn', onclick: () => App.openFile('audio/*') }, Icons.el('music', 22), 'Importar música'),
    ];
    const vids = Store.state.media.filter(x => x.type === 'video');
    if (vids.length) {
      body.push(h('div', { class: 'fx-cat' }, 'Extrair áudio de um vídeo'));
      body.push(h('div', { class: 'extract-list' }, vids.map(v => {
        const done = Store.state.media.some(x => x.sourceId === v.id);
        return h('button', { class: 'extract-row', title: done ? 'Já extraído — está na lista abaixo' : 'Gerar um arquivo de áudio (WAV) a partir deste vídeo', disabled: done, onclick: () => Media.audioFor(v) },
          Icons.el('video', 14), h('span', {}, v.name), done ? h('small', {}, 'extraído') : Icons.el('music', 14));
      })));
      body.push(h('div', { class: 'fx-cat' }, 'Suas músicas e áudios'));
    }
    if (!items.length) {
      body.push(this.dropHint('Nenhuma música ainda', 'Importe uma trilha sonora (MP3, WAV, M4A…) e arraste para a faixa de áudio.', null, 'music'));
    } else {
      body.push(h('p', { class: 'panel-hint' }, 'Arraste para a faixa de áudio ou clique em + para adicionar no cursor.'));
      body.push(h('div', { class: 'audio-list' }, items.map(m => {
        const playing = this.previewId === m.id;
        const row = h('div', { class: 'audio-row', draggable: 'true' },
          h('button', { class: 'audio-play', title: playing ? 'Parar' : 'Ouvir', onclick: () => this.togglePreview(m) }, Icons.el(playing ? 'pause' : 'play', 16)),
          h('div', { class: 'audio-meta' }, h('div', { class: 'audio-name', title: m.name }, m.name), h('div', { class: 'audio-dur' }, U.fmtShort(m.duration) + (Store.isUsed(m.id) ? ' · em uso' : ''))),
          h('button', { class: 'mini-btn', title: 'Baixar este áudio', onclick: () => Media.download(m) }, Icons.el('download', 13)),
          h('button', { class: 'mini-btn del', title: 'Remover', onclick: () => this.removeMedia(m) }, Icons.el('trash', 14)),
          h('button', { class: 'mini-btn add', title: 'Adicionar à linha do tempo', onclick: () => this.addMedia(m) }, Icons.el('plus', 16)));
        this.bindDrag(row, m);
        return row;
      })));
    }
    return { title: 'Áudio', count: items.length || null, body };
  },

  togglePreview(m) {
    if (!this.previewAudio) {
      this.previewAudio = new Audio();
      this.previewAudio.addEventListener('ended', () => { this.previewId = null; this.renderLeft(); });
    }
    const a = this.previewAudio;
    if (this.previewId === m.id) {
      a.pause();
      this.previewId = null;
    } else {
      Engine.pause();
      a.src = Store.rt(m.id).url;
      a.currentTime = 0;
      a.play().catch(() => {});
      this.previewId = m.id;
    }
    this.renderLeft();
  },
  stopPreview() {
    if (this.previewAudio && this.previewId) {
      this.previewAudio.pause();
      this.previewId = null;
      if (Store.ui.leftView === 'audio') this.renderLeft();
    }
  },

  textStyleCss(s) {
    const parts = [
      `font-family:${fontStack(s.font)}`,
      `font-weight:${s.bold ? 700 : 400}`,
      `font-style:${s.italic ? 'italic' : 'normal'}`,
      `color:${s.color || '#fff'}`,
      `font-size:${U.clamp(Math.round((s.size || 80) / 4.6), 13, 26)}px`,
    ];
    if (s.bg) parts.push(`background:${U.hexA(s.bgColor, s.bgOpacity)}`, 'padding:3px 9px', 'border-radius:6px');
    if (s.shadow) parts.push('text-shadow:0 2px 6px rgba(0,0,0,.6)');
    if (s.glow) parts.push(`text-shadow:0 0 8px ${s.color},0 0 18px ${s.color}`);
    if (s.outline) parts.push(`-webkit-text-stroke:1.2px ${s.outlineColor}`);
    return parts.join(';');
  },

  viewText() {
    return {
      title: 'Texto',
      body: [
        h('p', { class: 'panel-hint' }, 'Clique para adicionar no cursor, ou arraste até uma camada da linha do tempo. Depois é só editar à direita e arrastar no vídeo.'),
        h('div', { class: 'text-grid' }, TEXT_PRESETS.map((p, i) => {
          const tile = h('button', {
            class: 'text-tile', title: `Adicionar "${p.name}" (clique ou arraste)`, draggable: 'true',
            onclick: () => this.addText(p),
          }, h('div', { class: 'text-tile-preview' }, h('span', { style: this.textStyleCss(p.style) }, p.sample || p.name)), h('div', { class: 'text-tile-name' }, p.name));
          tile.addEventListener('dragstart', ev => { ev.dataTransfer.setData(DT.text, String(i)); ev.dataTransfer.effectAllowed = 'copy'; Timeline.dragDur = 3; });
          return tile;
        })),
      ],
    };
  },
  addText(p) {
    const d = Store.duration();
    const start = Engine.time >= d - 0.05 && d > 0 ? Math.max(0, d - 3) : Engine.time;
    Store.ui.tab.text = 'text';
    Store.addText(p.style, start);
    setTimeout(() => this.focusText(true), 40);
  },

  selectedVideo() {
    return Store.sel && (Store.sel.type === 'video' || Store.sel.type === 'overlay') ? Store.getSel() : null;
  },

  viewTransitions() {
    const sel = this.selectedVideo();
    const L = Store.layout();
    const idx = sel ? L.findIndex(i => i.clip.id === sel.id) : -1;
    const canApply = !!sel && idx >= 0 && idx < L.length - 1;
    let hint;
    if (L.length < 2) hint = 'Adicione pelo menos dois clipes na trilha de vídeo para criar transições entre eles.';
    else if (canApply) hint = `Arraste uma transição até qualquer corte da trilha de vídeo, ou clique para aplicar entre o clipe ${idx + 1} e o clipe ${idx + 2}.`;
    else hint = 'Arraste uma transição até o corte entre dois clipes (ícone na trilha de vídeo). Clicar aplica a todos os cortes.';
    const cur = canApply ? sel.transition.type : null;
    return {
      title: 'Transições',
      body: [
        h('p', { class: 'panel-hint' }, hint),
        h('div', { class: 'trans-grid' }, TRANSITIONS.map(t => {
          const tile = h('button', {
            class: 'trans-tile' + (cur === t.id ? ' active' : ''),
            draggable: 'true',
            title: `${t.name} — arraste até um corte entre dois clipes`,
            onclick: () => this.applyTransition(t.id),
          }, h('div', { class: 'tp', 'data-t': t.id }, h('div', { class: 'tp-a' }), h('div', { class: 'tp-b' })), h('span', { class: 'trans-tile-name' }, t.name));
          tile.addEventListener('dragstart', ev => { ev.dataTransfer.setData(DT.trans, t.id); ev.dataTransfer.effectAllowed = 'copy'; });
          return tile;
        })),
        canApply && cur !== 'none' && L.length > 2 ? h('button', {
          class: 'btn btn-soft btn-sm btn-block', style: 'margin-top:16px',
          onclick: () => { Store.applyTransitionAll(U.clone(sel.transition)); U.toast('Transição aplicada a todos os cortes', 'success'); },
        }, Icons.el('copy', 16), 'Aplicar a todos os cortes') : null,
      ],
    };
  },
  applyTransition(type) {
    const sel = this.selectedVideo();
    const L = Store.layout();
    const idx = sel ? L.findIndex(i => i.clip.id === sel.id) : -1;
    if (sel && idx >= 0 && idx < L.length - 1) {
      Store.checkpoint();
      sel.transition.type = type;
      Store.ui.tab.video = 'transitions';
      Store.changed('timeline');
    } else if (L.length >= 2) {
      Store.applyTransitionAll({ type });
      U.toast(type === 'none' ? 'Transições removidas' : 'Transição aplicada a todos os cortes', 'success');
    } else {
      U.toast('Adicione pelo menos dois clipes de vídeo para usar transições', 'info');
    }
  },

  /* ----- Animações (entrada, saída e combo), como no CapCut ----- */
  animList(kind) { return kind === 'in' ? CLIP_ENTER : kind === 'out' ? CLIP_EXIT : CLIP_COMBO; },
  animOf(c, kind) {
    const o = kind === 'in' ? c.enter : kind === 'out' ? c.exit : c.combo;
    return (o && o.type) || 'none';
  },
  animThumb(c) {
    let m = c && c.mediaId ? Store.media(c.mediaId) : null;
    if (m && m.type === 'compound') m = Store.posterMedia(c);
    if (!m || m.type === 'audio') m = Store.state.media.find(x => x.type !== 'audio') || null;
    return m ? Store.rt(m.id).thumbUrl : null;
  },
  /** Quadros-chave CSS da prévia, calculados pelas mesmas funções que desenham o vídeo */
  animFrames(kind, id) {
    const S = 143; // o objeto ocupa 70% da miniatura: 143% do tamanho dele = largura toda
    const base = () => ({ a: 1, dx: 0, dy: 0, sc: 1, sx: 1, rot: 0, blur: 0, wipe: null });
    const mk = (st, offset) => ({
      offset,
      transform: `translate(${st.dx.toFixed(2)}%, ${st.dy.toFixed(2)}%) rotate(${st.rot.toFixed(2)}deg) scale(${(st.sc * st.sx).toFixed(4)}, ${st.sc.toFixed(4)})`,
      opacity: U.clamp(st.a, 0, 1),
      filter: `blur(${st.blur.toFixed(2)}px)`,
      clipPath: st.wipe ? `inset(0 ${((1 - st.wipe[0] - st.wipe[1]) * 100).toFixed(2)}% 0 ${(st.wipe[0] * 100).toFixed(2)}%)` : 'inset(0 0% 0 0%)',
    });
    const N = 28, out = [];
    if (kind === 'combo') {
      for (let i = 0; i <= N; i++) { const st = base(); Engine.combo({ type: id, k: 1 }, (i / N) * 2.4, 2.4, st, S, S); out.push(mk(st, i / N)); }
      return out;
    }
    if (kind === 'out') out.push(mk(base(), 0));
    for (let i = 0; i <= N; i++) {
      const q = i / N, st = base();
      Engine.fx(id, kind === 'in' ? q : 1 - q, st, S, S, kind === 'in' ? -1 : 1);
      out.push(mk(st, kind === 'in' ? q * 0.6 : 0.4 + q * 0.6));
    }
    if (kind === 'in') out.push(mk(base(), 1));
    return out;
  },
  animGrid(kind, cur, thumb, onPick) {
    const list = this.animList(kind);
    return h('div', { class: 'anim-grid' }, list.map(a => {
      const obj = h('div', { class: 'anim-obj' + (a.id === 'none' ? ' none' : '') }, a.id === 'none' ? Icons.el('ban', 18) : null);
      if (thumb && a.id !== 'none') obj.style.backgroundImage = `url("${thumb}")`;
      const tile = h('button', {
        class: 'anim-tile' + (cur === a.id ? ' active' : ''),
        'data-anim': a.id,
        draggable: 'true',
        title: `${a.name} — clique para aplicar ao clipe selecionado ou arraste até um clipe`,
        onclick: () => onPick(a.id),
      }, h('div', { class: 'anim-thumb' }, obj), h('span', { class: 'anim-name' }, a.name));
      let play = null;
      const stop = () => { if (play) play.cancel(); play = null; };
      tile.addEventListener('mouseenter', () => {
        if (a.id === 'none' || !obj.animate) return;
        stop();
        play = obj.animate(this.animFrames(kind, a.id), { duration: kind === 'combo' ? 2400 : 1400, iterations: Infinity });
      });
      tile.addEventListener('mouseleave', stop);
      tile.addEventListener('dragstart', ev => {
        stop();
        ev.dataTransfer.setData(DT.anim, JSON.stringify({ kind, id: a.id }));
        ev.dataTransfer.effectAllowed = 'copy';
      });
      return tile;
    }));
  },
  animTabs(kind, after) {
    return h('div', { class: 'seg seg-sm anim-kinds' },
      [['in', 'Entrada'], ['out', 'Saída'], ['combo', 'Combo']].map(([id, label]) => h('button', {
        class: kind === id ? 'active' : '',
        onclick: () => { Store.ui.animKind = id; after(); },
      }, label)));
  },
  viewAnims() {
    const kind = Store.ui.animKind || 'in';
    const sel = Store.sel && ['video', 'overlay', 'text'].includes(Store.sel.type) ? Store.getSel() : null;
    const type = sel ? Store.sel.type : null;
    const cur = sel && type !== 'text' ? this.animOf(sel, kind) : null;
    const hint = kind === 'combo'
      ? 'Combo: um movimento que dura o clipe inteiro. Arraste até um clipe de vídeo ou foto.'
      : `${kind === 'in' ? 'Entrada: anima o começo' : 'Saída: anima o final'} do clipe. Arraste até qualquer clipe, ou selecione um clipe e clique.`;
    return {
      title: 'Animações',
      body: [
        this.animTabs(kind, () => { this.renderLeft(); if (sel) this.renderInspector(); }),
        h('p', { class: 'panel-hint' }, hint),
        this.animGrid(kind, cur, this.animThumb(sel), id => {
          if (!sel) { U.toast('Selecione um clipe na linha do tempo, ou arraste a animação até ele', 'info'); return; }
          Store.applyAnim(type, sel.id, kind, id);
        }),
      ],
    };
  },

  filterGrid(c, thumb) {
    return h('div', { class: 'filter-grid' }, Object.entries(FILTERS).map(([id, f]) => h('button', {
      class: 'filter-tile' + (c && (c.filter || 'none') === id ? ' active' : ''),
      title: f.name,
      onclick: () => {
        if (!c) { U.toast('Selecione um clipe de vídeo na linha do tempo', 'info'); return; }
        Store.checkpoint();
        c.filter = id;
        Store.changed('timeline');
      },
    },
    h('div', { class: 'filter-thumb' },
      thumb ? h('img', { src: thumb, alt: '', style: `filter:${f.css || 'none'}` }) : h('div', { style: `position:absolute;inset:0;background:inherit;filter:${f.css || 'none'}` }),
      f.tint ? h('div', { class: 'tint', style: `background:${f.tint}` }) : null),
    h('span', { class: 'filter-name' }, f.name))));
  },

  viewEffects() {
    const c = this.selectedVideo();
    let m = c ? Store.media(c.mediaId) : null;
    if (m && m.type === 'compound') m = Store.posterMedia(c);
    if (!m) m = Store.state.media.find(x => x.type !== 'audio') || null;
    const thumb = m ? Store.rt(m.id).thumbUrl : null;
    const tab = Store.ui.effTab || 'effects';
    const tabs = h('div', { class: 'seg seg-sm', style: 'margin-bottom:10px' },
      [['effects', 'Efeitos de vídeo'], ['filters', 'Filtros']].map(([id, label]) => h('button', {
        class: tab === id ? 'active' : '',
        onclick: () => { Store.ui.effTab = id; this.renderLeft(); },
      }, label)));
    if (tab === 'filters') {
      return {
        title: 'Efeitos',
        body: [
          tabs,
          h('p', { class: 'panel-hint' }, c ? 'Clique em um filtro para aplicar ao clipe selecionado.' : 'Selecione um clipe de vídeo na linha do tempo para aplicar um filtro.'),
          this.filterGrid(c, thumb),
        ],
      };
    }
    // miniaturas geradas pelos próprios shaders, sobre um quadro do projeto
    const rt = m ? Store.rt(m.id) : null;
    const key = rt && rt.thumbCanvas ? m.id : 'sample';
    if (!this._fxPrev || this._fxPrev.key !== key) {
      const src = rt && rt.thumbCanvas;
      this._fxPrev = { key, map: FX.previews(src, src ? src.width : 0, src ? src.height : 0) };
    }
    const prev = this._fxPrev.map;
    const cats = [...new Set(EFFECTS.map(e => e.cat))];
    return {
      title: 'Efeitos',
      body: [
        tabs,
        h('div', { class: 'quick-fades' },
          h('button', { class: 'btn btn-soft btn-sm', title: 'Começa o vídeo saindo do preto', onclick: () => Store.addFades('start') }, Icons.el('tBlack', 15), 'Fade no início'),
          h('button', { class: 'btn btn-soft btn-sm', title: 'Termina o vídeo indo para o preto', onclick: () => Store.addFades('end') }, Icons.el('tBlack', 15), 'Fade no final')),
        h('p', { class: 'panel-hint' }, 'Clique para adicionar no cursor, ou arraste até uma camada. O efeito vale para tudo o que está nas camadas abaixo dele.'),
        cats.map(cat => [
          h('div', { class: 'fx-cat' }, cat),
          h('div', { class: 'fx-grid' }, EFFECTS.filter(e => e.cat === cat).map(e => {
            const tile = h('button', { class: 'fx-tile', title: `Adicionar "${e.name}" no cursor`, draggable: 'true', onclick: () => Store.addEffect(e.id, Engine.time) },
              h('div', { class: 'fx-thumb' }, prev[e.id] ? h('img', { src: prev[e.id], alt: '', draggable: 'false' }) : null, e.beat ? h('span', { class: 'fx-beat', title: 'Segue as batidas da música, se houver' }, Icons.el('activity', 11)) : null),
              h('span', { class: 'fx-name' }, e.name));
            tile.addEventListener('dragstart', ev => { ev.dataTransfer.setData(DT.effect, e.id); ev.dataTransfer.effectAllowed = 'copy'; Timeline.dragDur = e.dur; });
            return tile;
          })),
        ]),
      ],
    };
  },

  /* ----- Efeito (trilha de efeitos) ----- */
  ins_effect_effect(c) {
    const def = EFFECT_MAP[c.type] || { name: c.type };
    const K = p => c.id + '.' + p;
    const timeBased = ['fadein', 'fadeout', 'fromwhite', 'towhite', 'letterbox'].includes(c.type);
    return [
      UI.section('Efeito', {},
        UI.select({ label: 'Tipo', options: EFFECTS.map(e => [e.id, `${e.name} · ${e.cat}`]), get: () => c.type, set: v => { c.type = v; }, rerender: true }),
        UI.slider({ label: 'Duração', min: 0.2, max: 30, step: 0.1, get: () => c.duration, set: v => { c.duration = v; }, fmt: U.fmtSec, key: K('dur') }),
        timeBased && c.type !== 'letterbox' ? null : UI.slider({ label: 'Intensidade', min: 0, max: 1, step: 0.01, get: () => c.intensity, set: v => { c.intensity = v; }, fmt: U.fmtPct, key: K('k'), reset: 0.6 }),
        timeBased ? null : UI.slider({ label: 'Velocidade', min: 0.25, max: 3, step: 0.05, get: () => c.speed || 1, set: v => { c.speed = v; }, fmt: v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + 'x', key: K('sp'), reset: 1 }),
        h('div', { class: 'ins-note' }, 'Vale para tudo o que está abaixo dele: a trilha principal e as camadas de baixo. Para não afetar um texto, deixe o texto numa camada acima do efeito.'),
        def.beat ? UI.hint('Se a música tiver batidas marcadas (painel da música → Batidas), o efeito pulsa no ritmo dela.', 'activity') : null),
      this.actions('effect'),
    ];
  },

  /* =============== Inspetor =============== */
  renderInspector() {
    const root = this.insp;
    const prevBody = root.querySelector('.ins-body');
    const prevScroll = prevBody ? prevBody.scrollTop : 0;
    const c = Store.getSel();
    const type = c ? Store.sel.type : null;
    this._live = [];
    let tabs = null, tab = null, content;
    const multi = Store.selection.length > 1;
    if (multi) {
      content = this.insMulti();
    } else if (!c) {
      content = this.insProject();
    } else {
      tabs = type === 'video'
        ? [['video', 'Vídeo'], ['audio', 'Áudio'], ['anim', 'Animação'], ['transitions', 'Transição'], ['effects', 'Efeitos']]
        : type === 'overlay' ? [['video', 'Vídeo'], ['audio', 'Áudio'], ['anim', 'Animação'], ['effects', 'Efeitos']]
          : type === 'text' ? [['text', 'Texto'], ['anim', 'Animação']]
            : type === 'effect' ? [['effect', 'Efeito']] : [['audio', 'Áudio']];
      tab = Store.ui.tab[type];
      if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
      content = this[`ins_${type}_${tab}`](c);
    }
    const key = multi ? 'multi' : c ? `${type}:${c.id}:${tab}` : 'project';
    const header = tabs
      ? h('div', { class: 'ins-tabs', role: 'tablist' }, tabs.map(([id, label]) => h('button', {
        class: 'ins-tab' + (id === tab ? ' active' : ''), role: 'tab', 'aria-selected': String(id === tab),
        onclick: () => { Store.ui.tab[type] = id; this.renderInspector(); },
      }, label)))
      : h('div', { class: 'ins-header' }, h('h2', {}, multi ? 'Seleção' : 'Projeto'));
    const body = h('div', { class: 'ins-body' }, content);
    root.replaceChildren(header, body);
    if (key === this._insKey) body.scrollTop = prevScroll;
    this._insKey = key;
  },

  /** Vários itens selecionados (Ctrl + clique ou caixa de seleção na linha do tempo) */
  insMulti() {
    const items = Store.selItems();
    const count = {};
    for (const x of items) count[x.type] = (count[x.type] || 0) + 1;
    const names = {
      video: ['clipe da trilha principal', 'clipes da trilha principal'], overlay: ['vídeo/foto em camada', 'vídeos/fotos em camadas'],
      text: ['texto', 'textos'], effect: ['efeito', 'efeitos'], audio: ['áudio', 'áudios'],
    };
    const icons = { video: 'video', overlay: 'layers', text: 'type', effect: 'sparkles', audio: 'music' };
    return [
      UI.section(`${items.length} itens selecionados`, {},
        h('div', { class: 'multi-list' }, Object.entries(count).map(([k, v]) => h('div', { class: 'multi-row' }, Icons.el(icons[k], 15), `${v} ${names[k][v > 1 ? 1 : 0]}`))),
        h('button', { class: 'btn btn-soft btn-sm btn-block', style: 'margin-top:12px', title: 'Agrupar num clipe só (Ctrl+G)', onclick: () => Store.groupSel() }, Icons.el('group', 16), 'Criar clipe composto'),
        h('button', { class: 'btn btn-danger btn-sm btn-block', style: 'margin-top:8px', onclick: () => Store.deleteSel() }, Icons.el('trash', 16), `Excluir os ${items.length} itens`)),
      UI.hint('Criar clipe composto (Ctrl+G) junta os itens num clipe só, que você move, corta e anima de uma vez. Arraste qualquer um deles na linha do tempo para mover todos juntos (os clipes da trilha principal ficam no lugar). Ctrl + clique põe ou tira um item; Esc tira a seleção.'),
    ];
  },

  focusSection(id) {
    const el = this.insp.querySelector('#' + id);
    if (!el) return;
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  },
  focusText(selectAll) {
    const ta = this.insp.querySelector('textarea.text-input');
    if (!ta) return;
    ta.focus();
    if (selectAll) ta.select();
  },

  actions(type) {
    const isVid = type === 'video' || type === 'overlay';
    const c = Store.getSel();
    const m = c && isVid ? Store.media(c.mediaId) : null;
    return UI.section(null, {},
      h('div', { class: 'ins-actions' },
        h('button', { class: 'btn btn-outline btn-sm', title: 'Dividir no cursor (S)', onclick: () => Store.split(Engine.time) }, Icons.el('scissors', 16), 'Dividir'),
        h('button', { class: 'btn btn-outline btn-sm', title: 'Duplicar (Ctrl+D)', onclick: () => Store.duplicateSel() }, Icons.el('copy', 16), 'Duplicar'),
        h('button', { class: 'btn btn-danger-soft btn-sm', title: 'Excluir (Delete)', onclick: () => Store.deleteSel() }, Icons.el('trash', 16), 'Excluir')),
      isVid ? h('div', { class: 'ins-actions', style: 'margin-top:8px' },
        m && m.type === 'video' && type === 'video' ? h('button', { class: 'btn btn-outline btn-sm', title: 'Congelar o quadro do cursor por 3 segundos', onclick: () => App.freezeFrame() }, Icons.el('snowflake', 16), 'Congelar') : null,
        m && m.type === 'video' ? h('button', { class: 'btn btn-outline btn-sm', title: 'Separar o som para a trilha de áudio', onclick: () => Store.extractAudio() }, Icons.el('music', 16), 'Extrair áudio') : null,
        h('button', {
          class: 'btn btn-outline btn-sm',
          title: type === 'video' ? 'Mover para a trilha Sobrepor (picture-in-picture)' : 'Mover para a trilha principal',
          onclick: () => Store.toggleOverlay(),
        }, Icons.el('layers', 16), type === 'video' ? 'Sobrepor' : 'Principal')) : null);
  },

  /* ----- Keyframes ----- */
  kfCtx(type, c) {
    const start = KF.clipStart(type, c);
    const dur = Store.clipDur(type, c);
    const local = Engine.time - start;
    return {
      inside: local >= -1e-6 && local <= dur + 1e-6,
      k: type === 'text' ? local : Speed.srcAt(c, local),
      eps: KF.eps(type, c, local),
    };
  },
  outsideToast() {
    U.toast('Mova o cursor para dentro do clipe para editar os keyframes', 'info');
  },
  syncLive() {
    for (const f of this._live || []) f();
  },
  /** Controle deslizante animável: com keyframes, mudar o valor cria/atualiza o keyframe no cursor */
  kslider(type, c, o) {
    const fmt = o.fmt || (v => String(v));
    const ctx = () => this.kfCtx(type, c);
    const get = () => { const v = KF.value(c, o.prop, ctx().k); return v == null ? o.def : v; };
    const pill = h('span', { class: 'val-pill' }, fmt(get()));
    const r = h('input', { type: 'range', min: o.min, max: o.max, step: o.step || 0.01, 'aria-label': o.label || o.prop });
    r.value = get();
    U.paintRange(r);
    const dia = h('button', { class: 'kf-btn', title: 'Keyframe: adicionar ou remover neste ponto' }, Icons.el('diamond', 15));
    const upd = () => {
      const x = ctx();
      const has = KF.has(c, o.prop);
      dia.classList.toggle('has', has);
      dia.classList.toggle('on', has && KF.at(c, o.prop, x.k, x.eps) >= 0);
    };
    const apply = v => {
      const x = ctx();
      if (KF.has(c, o.prop) && !x.inside) { this.outsideToast(); r.value = get(); U.paintRange(r); return; }
      Store.checkpoint(`${c.id}.${o.prop}`);
      KF.set(c, o.prop, x.k, v, x.eps);
      pill.textContent = fmt(v);
      upd();
      Store.changed('inspector');
    };
    r.addEventListener('pointerdown', () => { r._drag = true; });
    r.addEventListener('pointerup', () => { r._drag = false; });
    r.addEventListener('input', () => apply(parseFloat(r.value)));
    if (o.reset != null) {
      r.title = 'Clique duas vezes para redefinir';
      r.addEventListener('dblclick', () => { r.value = o.reset; U.paintRange(r); apply(o.reset); });
    }
    dia.addEventListener('click', () => {
      const x = ctx();
      if (!x.inside) { this.outsideToast(); return; }
      Store.checkpoint();
      KF.toggle(c, o.prop, x.k, x.eps);
      Store.changed('timeline');
    });
    this._live.push(() => {
      if (r._drag) return;
      const v = get();
      if (Math.abs(+r.value - v) > 1e-9) { r.value = v; U.paintRange(r); }
      pill.textContent = fmt(v);
      upd();
    });
    upd();
    const wrap = h('div', { class: 'slider-wrap' }, r, pill, dia);
    return o.label ? UI.row(o.label, wrap) : wrap;
  },
  kfSection(type, c) {
    const props = KF.PROPS[type];
    const x = this.kfCtx(type, c);
    const times = () => KF.times(c).map(k => KF.timelineOf(type, c, k)).sort((a, b) => a - b);
    const isHere = xx => props.some(p => KF.at(c, p, xx.k, xx.eps) >= 0);
    const here = isHere(x);
    const n = times().length;
    const go = dir => {
      const t = Engine.time;
      const list = times();
      const tt = dir < 0 ? [...list].reverse().find(v => v < t - 1e-3) : list.find(v => v > t + 1e-3);
      if (tt == null) return;
      Engine.pause();
      Engine.seek(tt);
    };
    const prevBtn = h('button', { class: 'icon-toggle', title: 'Keyframe anterior', onclick: () => go(-1) }, Icons.el('chevronLeft', 18));
    const nextBtn = h('button', { class: 'icon-toggle', title: 'Próximo keyframe', onclick: () => go(1) }, Icons.el('chevronRight', 18));
    const state = { here };
    const refresh = () => {
      const xx = this.kfCtx(type, c);
      const h2 = isHere(xx);
      if (h2 !== state.here) { state.here = h2; this.renderInspectorSoon(); return; }
      const t = Engine.time, list = times();
      prevBtn.disabled = !list.some(v => v < t - 1e-3);
      nextBtn.disabled = !list.some(v => v > t + 1e-3);
    };
    this._live.push(refresh);
    const ease = here ? KF.easeAt(c, x.k, x.eps) : null;
    const sec = UI.section('Keyframes', {
      id: 'sec-kf',
      right: h('button', { class: 'btn btn-soft btn-sm', title: 'Marcar todas as propriedades neste ponto (K)', onclick: () => App.keyframe() },
        Icons.el(here ? 'diamondFill' : 'diamond', 16), here ? 'Remover' : 'Adicionar'),
    },
    n ? [
      h('div', { class: 'kf-bar' }, prevBtn, h('span', { class: 'kf-count' }, `${n} keyframe${n > 1 ? 's' : ''}${here ? ' · cursor em um keyframe' : ''}`), nextBtn),
      here ? h('div', { style: 'margin-top:8px' }, UI.select({
        label: 'Curva', options: EASINGS.map(e => [e.id, e.name]),
        get: () => ease || 'linear', set: v => KF.setEase(c, x.k, x.eps, v), rerender: true,
      })) : null,
      h('button', { class: 'btn btn-ghost btn-sm', style: 'margin-top:6px', onclick: () => { Store.checkpoint(); c.kf = {}; Store.changed('timeline'); } }, Icons.el('trash', 15), 'Remover todos'),
    ] : UI.hint('Para animar: posicione o cursor, clique em Adicionar (ou tecla K) e ajuste os valores. Mova o cursor, mude de novo — o editor cria o movimento entre os pontos.', 'diamond'));
    refresh();
    return sec;
  },

  /* ----- Clipe de vídeo/foto (principal ou sobreposição) ----- */
  ins_video_video(c, type = 'video') {
    const m = Store.media(c.mediaId);
    const isComp = m.type === 'compound';
    const pm = isComp ? Store.posterMedia(c) : m;
    const rt = pm ? Store.rt(pm.id) : {};
    const isImg = m.type === 'image';
    const K = p => c.id + '.' + p;
    const dur = Store.clipDur(type, c);
    const ks = (label, prop, min, max, step, fmt, reset, def) => this.kslider(type, c, { label, prop, min, max, step, fmt, reset, def });
    const pct = v => Math.round(v * 100) + '%';
    const rotateBy = d => {
      const x = this.kfCtx(type, c);
      let nv = (KF.value(c, 'rotate', x.k) || 0) + d;
      nv = ((((nv + 180) % 360) + 360) % 360) - 180;
      if (nv === -180) nv = 180;
      KF.set(c, 'rotate', x.k, nv, x.eps);
    };
    return [
      UI.section('Clipe', {},
        h('div', { class: 'clip-info' },
          rt.thumbUrl ? h('img', { src: rt.thumbUrl, alt: '' }) : h('div', { class: 'ci-ph' }, Icons.el(isComp ? 'group' : isImg ? 'image' : 'video')),
          h('div', {}, h('div', { class: 'ci-name', title: m.name }, m.name),
            h('div', { class: 'ci-meta' }, isComp
              ? `Clipe composto · ${Store.countItems(c.comp)} itens · ${U.fmt(dur)}`
              : `${type === 'overlay' ? 'Sobreposição' : isImg ? 'Foto' : 'Vídeo'} · ${m.width}×${m.height} · ${U.fmt(dur)}`))),
        isImg ? h('div', { style: 'margin-top:12px' }, UI.slider({ label: 'Duração', min: 0.5, max: 30, step: 0.1, get: () => c.out - c.in, set: v => { c.out = c.in + v; }, fmt: U.fmtSec, key: K('dur') })) : null),
      isComp ? this.compSection(type, c) : null,
      this.kfSection(type, c),
      UI.section('Transformar', { id: 'sec-crop' },
        UI.seg({ options: [['fit', 'Ajustar', 'fit'], ['fill', 'Preencher', 'expand']], get: () => c.fit, set: v => { c.fit = v; } }),
        h('div', { class: 'ins-stack', style: 'margin-top:10px' },
          ks('Zoom', 'zoom', 0.1, 3, 0.01, U.fmtPct, 1, 1),
          ks('Posição X', 'x', -1, 1, 0.005, pct, 0, 0),
          ks('Posição Y', 'y', -1, 1, 0.005, pct, 0, 0),
          ks('Rotação', 'rotate', -180, 180, 1, v => Math.round(v) + '°', 0, 0),
          type === 'video' ? ks('Opacidade', 'opacity', 0, 1, 0.01, U.fmtPct, 1, 1) : null,
          UI.row('Girar', h('div', { class: 'icon-toggles' },
            UI.iconBtn('rotateCcw', 'Girar 90° para a esquerda', () => rotateBy(-90)),
            UI.iconBtn('rotateCw', 'Girar 90° para a direita', () => rotateBy(90)),
            UI.iconToggle('flipH', 'Espelhar na horizontal', () => c.flipH, v => { c.flipH = v; }),
            UI.iconToggle('flipV', 'Espelhar na vertical', () => c.flipV, v => { c.flipV = v; })))),
        h('button', {
          class: 'btn btn-ghost btn-sm', style: 'margin-top:8px',
          onclick: () => {
            Store.checkpoint();
            Object.assign(c, { fit: 'fit', zoom: type === 'overlay' && !isComp ? 0.5 : 1, x: 0, y: 0, rotate: 0, flipH: false, flipV: false, opacity: 1 });
            for (const p of KF.PROPS[type]) if (c.kf) delete c.kf[p];
            Store.changed('timeline');
          },
        }, Icons.el('reset', 16), 'Redefinir')),
      type === 'video' ? this.canvasSection(c) : this.blendSection(c),
      m.type === 'video' || isComp ? this.speedSection(type, c) : null,
      this.chromaSection(type, c),
      this.actions(type),
    ];
  },
  ins_overlay_video(c) { return this.ins_video_video(c, 'overlay'); },

  /** Clipe composto: nome, abrir para editar o conteúdo e desagrupar */
  compSection(type, c) {
    const n = Store.countItems(c.comp);
    const name = h('input', { class: 'text-field', maxlength: 60, 'aria-label': 'Nome do clipe composto' });
    name.value = c.comp.name || '';
    name.addEventListener('input', () => { Store.checkpoint(c.id + '.name'); c.comp.name = name.value; Store.changed('inspector'); });
    name.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') name.blur(); });
    name.addEventListener('blur', () => {
      if (name.value.trim()) return;
      c.comp.name = Store.compName();
      name.value = c.comp.name;
      Store.changed('inspector');
    });
    return UI.section('Clipe composto', { id: 'sec-comp' },
      UI.row('Nome', name),
      h('div', { class: 'ins-actions', style: 'margin-top:10px' },
        h('button', { class: 'btn btn-soft btn-sm', title: 'Abrir para editar o que está dentro (ou clique duas vezes no clipe)', onclick: () => Store.enterComp(type, c.id) }, Icons.el('enter', 16), 'Editar conteúdo'),
        h('button', { class: 'btn btn-outline btn-sm', title: 'Devolver os itens para a linha do tempo (Ctrl+Shift+G)', onclick: () => Store.ungroup(type, c.id) }, Icons.el('ungroup', 16), 'Desagrupar')),
      h('div', { class: 'ins-note' }, `${n} ${n > 1 ? 'itens agrupados' : 'item agrupado'}. Zoom, posição, filtros, velocidade, volume e animações daqui valem para o clipe composto inteiro.`));
  },

  canvasSection(c) {
    const cv = c.canvas || (c.canvas = { type: 'none', blur: 0.5, color: '#000000' });
    return UI.section('Fundo', {
      id: 'sec-canvas',
      right: h('button', { class: 'btn btn-ghost btn-sm', title: 'Usar este fundo em todos os clipes', onclick: () => { Store.applyCanvasAll(c.canvas); U.toast('Fundo aplicado a todos os clipes', 'success'); } }, Icons.el('copy', 15), 'Todos'),
    },
    UI.seg({ options: [['none', 'Nenhum'], ['blur', 'Desfoque'], ['color', 'Cor']], get: () => cv.type, set: v => { cv.type = v; }, rerender: true }),
    cv.type === 'blur' ? h('div', { style: 'margin-top:10px' }, UI.slider({ label: 'Intensidade', min: 0, max: 1, step: 0.01, get: () => cv.blur, set: v => { cv.blur = v; }, fmt: U.fmtPct, key: c.id + '.cvb' })) : null,
    cv.type === 'color' ? h('div', { style: 'margin-top:10px' }, UI.colors({ label: 'Cor', palette: ['#000000', '#ffffff', '#0f172a', '#1e3a8a', '#14532d', '#7c2d12', '#facc15', '#ec4899'], get: () => cv.color, set: v => { cv.color = v; }, key: c.id + '.cvc' })) : null,
    h('div', { class: 'ins-note' }, 'Preenche as barras quando o vídeo não ocupa a tela toda — por exemplo, um vídeo deitado num projeto vertical 9:16.'));
  },

  blendSection(c) {
    return UI.section('Mesclagem', { id: 'sec-blend' },
      UI.select({ label: 'Modo', options: BLEND_MODES, get: () => c.blend || 'normal', set: v => { c.blend = v; } }),
      this.kslider('overlay', c, { label: 'Opacidade', prop: 'opacity', min: 0, max: 1, step: 0.01, fmt: U.fmtPct, reset: 1, def: 1 }));
  },

  chromaSection(type, c) {
    const ch = c.chroma || (c.chroma = { on: false, color: '#00ff00', sim: 0.25, smooth: 0.08, spill: 0.2 });
    const K = p => c.id + '.ck' + p;
    let body = null;
    if (ch.on) {
      const sw = UI.colors({ palette: ['#00ff00', '#00b140', '#0047bb', '#ffffff'], get: () => ch.color, set: v => { ch.color = v; }, key: K('c') });
      sw.append(h('button', {
        class: 'icon-toggle', title: 'Escolher a cor clicando no vídeo',
        onclick: () => App.pickColor(col => { Store.checkpoint(); ch.color = col; Store.changed('timeline'); }),
      }, Icons.el('pipette', 18)));
      body = [
        UI.row('Cor', sw),
        UI.slider({ label: 'Intensidade', min: 0, max: 1, step: 0.01, get: () => ch.sim, set: v => { ch.sim = v; }, fmt: U.fmtPct, key: K('s') }),
        UI.slider({ label: 'Suavizar', min: 0, max: 1, step: 0.01, get: () => ch.smooth, set: v => { ch.smooth = v; }, fmt: U.fmtPct, key: K('m') }),
        UI.slider({ label: 'Reflexo', min: 0, max: 1, step: 0.01, get: () => ch.spill, set: v => { ch.spill = v; }, fmt: U.fmtPct, key: K('p') }),
      ];
    }
    return UI.section('Chroma key', { id: 'sec-chroma', right: UI.toggle({ get: () => ch.on, set: v => { ch.on = v; }, rerender: true }) },
      ch.on ? body : h('div', { class: 'ins-note', style: 'margin-top:0' },
        type === 'overlay' ? 'Remove o fundo verde ou azul deste vídeo para colocá-lo sobre o clipe de baixo.' : 'Remove o fundo verde ou azul. Funciona melhor na trilha Sobrepor, sobre outro clipe.'));
  },

  speedSection(type, c) {
    const K = p => c.id + '.' + p;
    const spFmt = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + 'x';
    const curve = !!Speed.pts(c);
    const seg = UI.seg({
      options: [['normal', 'Normal', 'gauge'], ['curve', 'Curva', 'curve']],
      get: () => (Speed.pts(c) ? 'curve' : 'normal'),
      set: v => {
        if (v === 'normal') c.curve = null;
        else if (!Speed.pts(c)) c.curve = { id: 'montage', pts: U.clone(SPEED_CURVES[1].pts), k: 1 };
      },
      rerender: true,
    });
    let body;
    if (!curve) {
      body = [
        UI.chips({ options: [0.25, 0.5, 1, 1.5, 2, 4].map(v => [v, spFmt(v)]), get: () => c.speed, set: v => { c.speed = v; }, rerender: true }),
        h('div', { style: 'height:10px' }),
        UI.slider({ min: 0.25, max: 4, step: 0.05, get: () => c.speed, set: v => { c.speed = v; }, fmt: spFmt, key: K('speed'), reset: 1 }),
      ];
    } else {
      const gw = 300, gh = 86;
      const graph = h('div', {
        html: `<svg class="curve-graph" viewBox="0 0 ${gw} ${gh}" preserveAspectRatio="none" aria-label="Gráfico da curva de velocidade">`
          + `<line class="grid" x1="0" y1="${gh / 2}" x2="${gw}" y2="${gh / 2}"/>`
          + `<text x="4" y="${gh / 2 - 4}">1x</text><text x="4" y="11">10x</text><text x="4" y="${gh - 4}">0,1x</text>`
          + `<path class="line" d="${Speed.path(c.curve.pts, c.curve.k, gw, gh)}"/></svg>`,
      });
      const pathEl = graph.querySelector('path.line');
      const note = h('div', { class: 'ins-note' });
      const updNote = () => { note.textContent = `Duração na linha do tempo: ${U.fmt(Speed.dur(c))} (original ${U.fmt(c.out - c.in)})`; };
      updNote();
      body = [
        h('div', { class: 'tile-grid cols-3' }, SPEED_CURVES.filter(p => p.pts).map(p => h('button', {
          class: 'tile' + (c.curve.id === p.id ? ' active' : ''), title: p.name,
          onclick: () => { Store.checkpoint(); c.curve = { id: p.id, pts: U.clone(p.pts), k: c.curve.k == null ? 1 : c.curve.k }; Store.changed('timeline'); },
        }, h('div', { class: 'tile-box', html: `<svg class="mini-curve" viewBox="0 0 60 40" preserveAspectRatio="none"><path d="${Speed.path(p.pts, 1, 60, 40)}"/></svg>` }), h('span', {}, p.name)))),
        h('div', { style: 'height:12px' }),
        graph,
        h('div', { style: 'height:8px' }),
        UI.slider({
          label: 'Intensidade', min: 0.2, max: 1.6, step: 0.05,
          get: () => (c.curve.k == null ? 1 : c.curve.k),
          set: v => { c.curve.k = v; pathEl.setAttribute('d', Speed.path(c.curve.pts, v, gw, gh)); updNote(); },
          fmt: v => Math.round(v * 100) + '%', key: K('ck'), reset: 1,
        }),
        note,
      ];
    }
    return UI.section('Velocidade', { id: 'sec-speed' }, seg, h('div', { style: 'height:10px' }), body);
  },

  ins_video_audio(c, type = 'video') {
    const m = Store.media(c.mediaId);
    if (m.type === 'image') {
      return UI.section('Áudio', {},
        UI.hint('Fotos não têm som. Para colocar uma trilha sonora, importe uma música no painel Áudio.'),
        h('button', { class: 'btn btn-soft btn-sm', onclick: () => this.setView('audio') }, Icons.el('music', 16), 'Abrir painel de áudio'));
    }
    const K = p => c.id + '.' + p;
    return [
      UI.section('Som do clipe', {},
        UI.toggle({ label: 'Silenciar este clipe', get: () => c.muted, set: v => { c.muted = v; }, rerender: true }),
        this.kslider(type, c, { label: 'Volume', prop: 'volume', min: 0, max: 2, step: 0.01, fmt: U.fmtPct, reset: 1, def: 1 })),
      UI.section('Suavizar entrada e saída', {},
        UI.slider({ label: 'Fade in', min: 0, max: 5, step: 0.1, get: () => c.audioFadeIn, set: v => { c.audioFadeIn = v; }, fmt: U.fmtSec, key: K('afi'), reset: 0 }),
        UI.slider({ label: 'Fade out', min: 0, max: 5, step: 0.1, get: () => c.audioFadeOut, set: v => { c.audioFadeOut = v; }, fmt: U.fmtSec, key: K('afo'), reset: 0 })),
      m.type === 'video' ? h('div', { style: 'margin-top:8px' }, h('button', { class: 'btn btn-outline btn-sm', onclick: () => Store.extractAudio() }, Icons.el('music', 16), 'Extrair áudio para a trilha')) : null,
      UI.hint('O losango ao lado do volume cria keyframes de volume — útil para abaixar a música só num trecho.'),
    ];
  },
  ins_overlay_audio(c) { return this.ins_video_audio(c, 'overlay'); },

  /** Aba Animação de vídeos e fotos: entrada, saída e combo */
  animSection(type, c) {
    const kind = Store.ui.animKind || 'in';
    const K = p => c.id + '.' + p;
    const cur = this.animOf(c, kind);
    const dur = Store.clipDur(type, c);
    const it = type === 'video' ? Store.layout().find(x => x.clip.id === c.id) : null;
    const blocked = it && ((kind === 'in' && it.tin) || (kind === 'out' && it.trans));
    const anim = () => (kind === 'in' ? c.enter : c.exit);
    let ctl = null;
    if (cur !== 'none') {
      ctl = kind === 'combo'
        ? UI.slider({ label: 'Intensidade', min: 0.1, max: 1, step: 0.05, get: () => c.combo.k, set: v => { c.combo.k = v; }, fmt: U.fmtPct, key: K('cbk') })
        : UI.slider({ label: 'Duração', min: 0.1, max: Math.max(0.2, Math.min(5, Math.floor(dur * 10) / 10)), step: 0.1, get: () => anim().duration, set: v => { anim().duration = v; }, fmt: U.fmtSec, key: K(kind === 'in' ? 'end' : 'exd') });
    }
    const sum = [['in', c.enter], ['out', c.exit], ['combo', c.combo]]
      .filter(([, o]) => o && o.type && o.type !== 'none')
      .map(([k, o]) => `${{ in: 'Entrada', out: 'Saída', combo: 'Combo' }[k]}: ${(this.animList(k).find(x => x.id === o.type) || {}).name || o.type}`);
    return [
      UI.section('Animação', {
        right: h('span', { title: 'Entrada anima o começo do clipe, Saída anima o final e Combo dura o clipe inteiro. Você pode combinar as três.', style: 'color:var(--text-2)' }, Icons.el('info', 18)),
      },
      this.animTabs(kind, () => { this.renderInspector(); if (Store.ui.leftView === 'anims') this.renderLeft(); }),
      this.animGrid(kind, cur, this.animThumb(c), id => Store.applyAnim(type, c.id, kind, id)),
      ctl ? h('div', { style: 'margin-top:10px' }, ctl) : null,
      blocked ? UI.hint(`Este lado do clipe tem uma transição, então a animação de ${kind === 'in' ? 'entrada' : 'saída'} não aparece. Remova a transição para usá-la.`) : null,
      sum.length ? UI.hint('Neste clipe — ' + sum.join(' · ')) : null),
      UI.hint('Dica: no painel Animações (barra à esquerda) você pode arrastar uma animação direto para qualquer clipe.'),
    ];
  },
  ins_video_anim(c) { return this.animSection('video', c); },
  ins_overlay_anim(c) { return this.animSection('overlay', c); },

  ins_video_transitions(c) {
    const L = Store.layout();
    const idx = L.findIndex(i => i.clip.id === c.id);
    const hasNext = idx >= 0 && idx < L.length - 1;
    const tr = c.transition;
    const on = tr.type !== 'none';
    const info = TRANSITIONS.find(t => t.id === tr.type) || TRANSITIONS[0];
    const K = p => c.id + '.' + p;
    const it = L[idx];
    return [
      UI.section('Transição de clipe', {
        right: UI.toggle({ get: () => c.transition.type !== 'none', set: v => { c.transition.type = v ? 'fade' : 'none'; }, disabled: !hasNext, rerender: true }),
      },
      hasNext ? [
        UI.sub('Tipo de transição'),
        UI.tiles({ items: TRANSITIONS, get: () => c.transition.type, set: v => { c.transition.type = v; }, rerender: true }),
        on ? h('div', { class: 'ins-stack', style: 'margin-top:14px' },
          UI.slider({ label: 'Duração', min: 0.2, max: 3, step: 0.1, get: () => c.transition.duration, set: v => { c.transition.duration = v; }, fmt: U.fmtSec, key: K('trd') }),
          info.dir ? UI.select({
            label: 'Direção',
            options: [['left', 'Para a esquerda'], ['right', 'Para a direita'], ['up', 'Para cima'], ['down', 'Para baixo']],
            get: () => c.transition.direction || 'left', set: v => { c.transition.direction = v; },
          }) : null,
          it && it.trans + 1e-6 < tr.duration ? UI.hint(`Os clipes são curtos: a transição vai durar ${U.fmtSec(it.trans)}.`) : null) : null,
        on && L.length > 2 ? h('button', {
          class: 'btn btn-soft btn-sm btn-block', style: 'margin-top:14px',
          onclick: () => { Store.applyTransitionAll(U.clone(c.transition)); U.toast('Transição aplicada a todos os cortes', 'success'); },
        }, Icons.el('copy', 16), 'Aplicar a todos os cortes') : null,
      ] : UI.hint('Este é o último clipe. Adicione outro clipe depois dele para criar uma transição entre os dois.')),
      UI.hint('Dica: arraste uma transição do painel Transições até o corte entre dois clipes.'),
    ];
  },

  ins_video_effects(c) {
    const m = Store.media(c.mediaId);
    const thumb = Store.rt(m.id).thumbUrl;
    const K = p => c.id + '.' + p;
    const signed = v => (v > 0 ? '+' : '') + Math.round(v);
    const a = c.adjust;
    return [
      UI.section('Filtros', {}, this.filterGrid(c, thumb)),
      UI.section('Ajustes', {
        id: 'sec-adjust',
        right: h('button', { class: 'btn btn-ghost btn-sm', onclick: () => { Store.checkpoint(); c.adjust = Object.assign({}, DEFAULT_ADJUST); Store.changed('timeline'); } }, Icons.el('reset', 16), 'Redefinir'),
      },
      h('div', { class: 'ins-stack' },
        UI.slider({ label: 'Brilho', min: -100, max: 100, step: 1, get: () => a.brightness, set: v => { a.brightness = v; }, fmt: signed, key: K('br'), reset: 0 }),
        UI.slider({ label: 'Contraste', min: -100, max: 100, step: 1, get: () => a.contrast, set: v => { a.contrast = v; }, fmt: signed, key: K('ct'), reset: 0 }),
        UI.slider({ label: 'Saturação', min: -100, max: 100, step: 1, get: () => a.saturation, set: v => { a.saturation = v; }, fmt: signed, key: K('sat'), reset: 0 }),
        UI.slider({ label: 'Matiz', min: -180, max: 180, step: 1, get: () => a.hue, set: v => { a.hue = v; }, fmt: v => Math.round(v) + '°', key: K('hue'), reset: 0 }),
        UI.slider({ label: 'Desfoque', min: 0, max: 20, step: 0.5, get: () => a.blur, set: v => { a.blur = v; }, fmt: v => v.toLocaleString('pt-BR'), key: K('blur'), reset: 0 }),
        UI.slider({ label: 'Vinheta', min: 0, max: 1, step: 0.01, get: () => a.vignette, set: v => { a.vignette = v; }, fmt: U.fmtPct, key: K('vig'), reset: 0 }))),
    ];
  },
  ins_overlay_effects(c) { return this.ins_video_effects(c); },

  /* ----- Texto ----- */
  ins_text_text(c) {
    const K = p => c.id + '.' + p;
    const ta = h('textarea', { class: 'text-input', rows: 3, placeholder: 'Digite seu texto', spellcheck: 'false' });
    ta.value = c.text;
    ta.addEventListener('input', () => { Store.checkpoint(K('text')); c.text = ta.value; Store.changed('inspector'); });
    const positions = [];
    for (const y of [0.15, 0.5, 0.85]) for (const x of [0.25, 0.5, 0.75]) positions.push([x, y]);
    const pos = h('div', { class: 'pos-grid' }, positions.map(([x, y]) => h('button', {
      class: Math.abs(c.x - x) < 0.02 && Math.abs(c.y - y) < 0.02 ? 'active' : '',
      title: 'Posicionar',
      onclick: () => {
        Store.checkpoint();
        const xx = this.kfCtx('text', c);
        KF.set(c, 'x', xx.k, x, xx.eps);
        KF.set(c, 'y', xx.k, y, xx.eps);
        Store.changed('timeline');
      },
    })));
    const ks = (label, prop, min, max, step, fmt, reset, def) => this.kslider('text', c, { label, prop, min, max, step, fmt, reset, def });
    const pct = v => Math.round(v * 100) + '%';
    return [
      UI.section('Texto', {},
        ta,
        UI.select({ label: 'Fonte', options: FONTS.map(f => [f, f]), get: () => c.font, set: v => { c.font = v; } }),
        UI.slider({ label: 'Tamanho', min: 16, max: 260, step: 1, get: () => c.size, set: v => { c.size = v; }, fmt: v => Math.round(v) + ' px', key: K('size') }),
        UI.row('Estilo', h('div', { class: 'icon-toggles' },
          UI.iconToggle('bold', 'Negrito', () => c.bold, v => { c.bold = v; }),
          UI.iconToggle('italic', 'Itálico', () => c.italic, v => { c.italic = v; }))),
        UI.seg({ label: 'Alinhar', options: [['left', 'Alinhar à esquerda', 'alignLeft'], ['center', 'Centralizar', 'alignCenter'], ['right', 'Alinhar à direita', 'alignRight']], iconOnly: true, get: () => c.align, set: v => { c.align = v; } }),
        UI.colors({ label: 'Cor', palette: COLORS, get: () => c.color, set: v => { c.color = v; }, key: K('color') })),
      this.kfSection('text', c),
      UI.section('Transformar', { right: h('span', { style: 'font-size:12.5px;color:var(--text-2)' }, 'ou arraste no vídeo') },
        h('div', { class: 'pos-row' }, pos,
          h('div', { class: 'ins-stack' },
            ks(null, 'x', 0, 1, 0.005, v => 'X ' + pct(v), null, 0.5),
            ks(null, 'y', 0, 1, 0.005, v => 'Y ' + pct(v), null, 0.5))),
        h('div', { class: 'ins-stack', style: 'margin-top:10px' },
          ks('Escala', 'scale', 0.2, 4, 0.01, U.fmtPct, 1, 1),
          ks('Rotação', 'rotate', -180, 180, 1, v => Math.round(v) + '°', 0, 0),
          ks('Opacidade', 'opacity', 0, 1, 0.01, U.fmtPct, 1, 1))),
      UI.section('Destaque', {},
        UI.toggle({ label: 'Caixa de fundo', get: () => c.bg, set: v => { c.bg = v; }, rerender: true }),
        c.bg ? [
          UI.colors({ label: 'Cor da caixa', palette: BG_COLORS, get: () => c.bgColor, set: v => { c.bgColor = v; }, key: K('bgc') }),
          UI.slider({ label: 'Opacidade', min: 0.1, max: 1, step: 0.01, get: () => c.bgOpacity, set: v => { c.bgOpacity = v; }, fmt: U.fmtPct, key: K('bgo') }),
        ] : null,
        UI.toggle({ label: 'Contorno', get: () => c.outline, set: v => { c.outline = v; }, rerender: true }),
        c.outline ? UI.colors({ label: 'Cor', palette: ['#000000', '#ffffff', '#1e3a8a', '#be123c', '#f59e0b'], get: () => c.outlineColor, set: v => { c.outlineColor = v; }, key: K('olc') }) : null,
        UI.toggle({ label: 'Sombra', get: () => c.shadow, set: v => { c.shadow = v; } }),
        UI.toggle({ label: 'Brilho neon', get: () => c.glow, set: v => { c.glow = v; } })),
      UI.section('Tempo na tela', {},
        UI.slider({ label: 'Duração', min: 0.5, max: 60, step: 0.1, get: () => c.duration, set: v => { c.duration = v; }, fmt: U.fmtSec, key: K('dur') })),
      this.actions('text'),
    ];
  },

  ins_text_anim(c) {
    const K = p => c.id + '.' + p;
    return [
      UI.section('Entrada', {},
        UI.tiles({ items: TEXT_ENTER, cols: 5, get: () => c.enter.type, set: v => { c.enter.type = v; }, rerender: true }),
        c.enter.type !== 'none' ? h('div', { style: 'margin-top:10px' }, UI.slider({ label: 'Duração', min: 0.1, max: 4, step: 0.1, get: () => c.enter.duration, set: v => { c.enter.duration = v; }, fmt: U.fmtSec, key: K('end') })) : null),
      UI.section('Saída', {},
        UI.tiles({ items: TEXT_EXIT, get: () => c.exit.type, set: v => { c.exit.type = v; }, rerender: true }),
        c.exit.type !== 'none' ? h('div', { style: 'margin-top:10px' }, UI.slider({ label: 'Duração', min: 0.1, max: 4, step: 0.1, get: () => c.exit.duration, set: v => { c.exit.duration = v; }, fmt: U.fmtSec, key: K('exd') })) : null),
      UI.hint('Dica: aperte Espaço para ver a animação. Para movimentos personalizados, use os keyframes na aba Texto.'),
    ];
  },

  /* ----- Música ----- */
  beatsSection(c) {
    const b = c.beats || (c.beats = { on: false, gear: 1 });
    if (!c.marks) c.marks = [];
    const rt = Store.rt(c.mediaId);
    const list = Beats.timeline(c);
    return UI.section('Batidas', { id: 'sec-beats', right: UI.toggle({ get: () => b.on, set: v => { b.on = v; }, rerender: true }) },
      b.on && !rt.energy ? UI.hint('Analisando o ritmo da música…', 'loader') : null,
      b.on ? UI.seg({ label: 'Densidade', options: [[1, 'Todas'], [2, 'Metade']], get: () => b.gear || 1, set: v => { b.gear = v; }, rerender: true }) : null,
      h('div', { class: 'ins-note' }, b.on || c.marks.length
        ? `${list.length} marcaç${list.length === 1 ? 'ão' : 'ões'} na linha do tempo${b.on && rt.bpm ? ` · ritmo ~${rt.bpm} BPM` : ''}`
        : 'Liga a detecção automática do ritmo: as batidas aparecem como pontos amarelos e os clipes "grudam" nelas ao arrastar.'),
      h('div', { class: 'ins-actions', style: 'margin-top:10px' },
        h('button', { class: 'btn btn-outline btn-sm', title: 'Marcar o ponto do cursor (tecla M)', onclick: () => App.addMark() }, Icons.el('flag', 16), 'Marcar'),
        h('button', { class: 'btn btn-outline btn-sm', disabled: !c.marks.length, onclick: () => { Store.checkpoint(); c.marks = []; Store.changed('timeline'); } }, Icons.el('x', 16), 'Limpar'),
        h('button', {
          class: 'btn btn-soft btn-sm', title: 'Faz os clipes da trilha principal trocarem nas batidas',
          onclick: () => { const n = Store.matchBeats(c); if (n) U.toast(`${n} clipe(s) ajustado(s) às batidas`, 'success'); },
        }, Icons.el('activity', 16), 'Sincronizar')));
  },

  ins_audio_audio(c) {
    const m = Store.media(c.mediaId);
    const K = p => c.id + '.' + p;
    const spFmt = v => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) + 'x';
    return [
      UI.section('Música', {},
        h('div', { class: 'clip-info' },
          h('div', { class: 'ci-ph', style: 'background:linear-gradient(135deg,#34d399,#0ea5e9);color:#fff' }, Icons.el('music', 22)),
          h('div', {}, h('div', { class: 'ci-name', title: m.name }, m.name), h('div', { class: 'ci-meta' }, `${U.fmt(Store.audioDur(c))} na linha do tempo · arquivo de ${U.fmt(m.duration)}`)))),
      UI.section('Volume', {},
        UI.slider({ label: 'Volume', min: 0, max: 2, step: 0.01, get: () => c.volume, set: v => { c.volume = v; }, fmt: U.fmtPct, key: K('vol'), reset: 1 }),
        UI.slider({ label: 'Fade in', min: 0, max: 10, step: 0.1, get: () => c.fadeIn, set: v => { c.fadeIn = v; }, fmt: U.fmtSec, key: K('fi'), reset: 0 }),
        UI.slider({ label: 'Fade out', min: 0, max: 10, step: 0.1, get: () => c.fadeOut, set: v => { c.fadeOut = v; }, fmt: U.fmtSec, key: K('fo'), reset: 0 })),
      this.beatsSection(c),
      UI.section('Velocidade', {},
        UI.chips({ options: [0.5, 0.75, 1, 1.25, 1.5, 2].map(v => [v, spFmt(v)]), get: () => c.speed || 1, set: v => { c.speed = v; }, rerender: true })),
      this.actions('audio'),
    ];
  },

  /* ----- Projeto (nada selecionado) ----- */
  insProject() {
    const p = Store.state.project;
    const name = h('input', { class: 'field-input', maxlength: 60, 'aria-label': 'Nome do projeto' });
    name.value = p.name;
    name.addEventListener('input', () => { Store.checkpoint('pname'); p.name = name.value; Store.changed('inspector'); });
    const aspects = [['16:9', 'Paisagem', 'YouTube, TV'], ['9:16', 'Vertical', 'Reels, TikTok, Shorts'], ['1:1', 'Quadrado', 'Feed'], ['4:3', 'Clássico', 'Apresentações'], ['4:5', 'Retrato', 'Instagram']];
    const stat = (v, l) => h('div', { class: 'stat' }, h('b', {}, v), h('span', {}, l));
    const keys = [
      ['Espaço', 'Reproduzir / pausar'], ['S', 'Dividir no cursor'], ['Delete', 'Excluir selecionado'],
      ['K', 'Keyframe no cursor'], ['M', 'Marcar batida na música'],
      ['Ctrl + Z', 'Desfazer'], ['Ctrl + Y', 'Refazer'], ['Ctrl + D', 'Duplicar'],
      ['← →', 'Avançar/voltar 1 quadro'], ['Shift + ← →', 'Avançar/voltar 1 s'], ['Ctrl + roda', 'Zoom na linha do tempo'],
    ];
    return [
      h('div', { style: 'margin-top:10px' }, UI.hint('Selecione um clipe na linha do tempo para editar vídeo, áudio, transições e efeitos.', 'info')),
      UI.section('Projeto', {}, UI.row('Nome', name)),
      UI.section('Formato do vídeo', {},
        h('div', { class: 'aspect-grid' }, aspects.map(([a, label, sub]) => {
          const [w, hh] = U.aspect(a);
          const s = 22 / Math.max(w, hh);
          return h('button', { class: 'aspect-tile' + (p.aspect === a ? ' active' : ''), title: sub, onclick: () => App.setAspect(a) },
            h('i', { style: `width:${Math.round(w * s)}px;height:${Math.round(hh * s)}px` }), a, h('small', {}, label));
        }))),
      UI.section('Cor de fundo', {},
        UI.colors({ palette: ['#000000', '#ffffff', '#0f172a', '#1e3a8a', '#14532d', '#7c2d12', '#4c1d95'], get: () => p.bg, set: v => { p.bg = v; }, key: 'bg' })),
      UI.section('Resumo', {},
        h('div', { class: 'stats' },
          stat(U.fmt(Store.duration()), 'Duração total'),
          stat(Store.layout().length, 'Clipes de vídeo'),
          stat(Store.state.text.length, 'Textos'),
          stat(Store.state.audio.length, 'Músicas'))),
      UI.section('Atalhos de teclado', {},
        h('div', { class: 'shortcuts' }, keys.map(([k, d]) => [h('kbd', {}, k), h('span', {}, d)]))),
    ];
  },
};
