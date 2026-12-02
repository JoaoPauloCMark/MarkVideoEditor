'use strict';
/* Inicialização, barra do player, atalhos de teclado e ligações gerais */

const Player = {
  seeking: false,

  init() {
    this.canvas = $('#previewCanvas');
    this.stage = $('#stage');
    this.seekEl = $('#pbSeek');
    $('#pbPlay').addEventListener('click', () => Engine.toggle());
    $('#pbStart').addEventListener('click', () => { Engine.seek(0); Timeline.scroll.scrollLeft = 0; });
    const seek = this.seekEl;
    seek.addEventListener('pointerdown', () => {
      this.seeking = true;
      this.wasPlaying = Engine.playing;
      if (Engine.playing) Engine.pause();
    });
    seek.addEventListener('input', () => Engine.seek((seek.value / 1000) * Store.duration()));
    const endSeek = () => {
      if (!this.seeking) return;
      this.seeking = false;
      if (this.wasPlaying) { this.wasPlaying = false; Engine.play(); }
    };
    seek.addEventListener('change', endSeek);
    seek.addEventListener('pointerup', endSeek);
    $('#pbAspect').addEventListener('change', e => App.setAspect(e.target.value));
    // qualidade da prévia (economiza GPU em computadores mais fracos)
    const q = $('#pbQuality');
    try { q.value = localStorage.getItem('markedit-preview') || '1'; } catch (e) { q.value = '1'; }
    this.quality = parseFloat(q.value) || 1;
    q.addEventListener('change', () => {
      this.quality = parseFloat(q.value) || 1;
      try { localStorage.setItem('markedit-preview', q.value); } catch (e) { /* ignora */ }
      this.layout();
    });
    $('#pbMute').addEventListener('click', () => { Engine.ensureAudio(); Engine.setMuted(!Engine.muted); this.updateVol(); });
    $('#pbVol').addEventListener('input', e => { Engine.ensureAudio(); Engine.setVolume(+e.target.value); this.updateVol(); });
    $('#pbFull').addEventListener('click', () => this.fullscreen());
    document.addEventListener('engine:state', () => this.updatePlay());
    Engine.onFrame = t => this.frame(t);
    new ResizeObserver(() => this.layout()).observe(this.stage);
    this.bindCanvas();
    this.initHandles();
    this.updatePlay();
    this.updateVol();
    this.layout();
  },

  layout() {
    const pad = document.fullscreenElement ? 0 : 20;
    const W = Math.max(50, this.stage.clientWidth - pad), H = Math.max(50, this.stage.clientHeight - pad);
    const [aw, ah] = U.aspect(Store.state.project.aspect);
    const a = aw / ah;
    let cw = W, ch = W / a;
    if (ch > H) { ch = H; cw = H * a; }
    this.canvas.style.width = Math.floor(cw) + 'px';
    this.canvas.style.height = Math.floor(ch) + 'px';
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * (this.quality || 1);
    let pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
    const cap = 1920 / Math.max(pw, ph);
    if (cap < 1) { pw = Math.round(pw * cap); ph = Math.round(ph * cap); }
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    Engine.dirty = true;
  },

  frame(t) {
    const d = Store.duration();
    const cur = U.fmt(t), dur = U.fmt(d);
    if (cur !== this._cur) { $('#pbCur').textContent = cur; this._cur = cur; }
    if (dur !== this._dur) { $('#pbDur').textContent = dur; this._dur = dur; }
    if (!this.seeking) {
      const v = d > 0 ? Math.round((t / d) * 1000) : 0;
      if (v !== this._sv) { this.seekEl.value = v; U.paintRange(this.seekEl); this._sv = v; }
    }
    Timeline.updatePlayhead();
    Timeline.follow();
    if (t !== this._lt) { this._lt = t; Panels.syncLive(); }
    this.updateHandles();
  },

  /* ----- Alças do item selecionado na prévia (como no CapCut): os cantos mudam o tamanho, a bolinha de baixo gira ----- */
  initHandles() {
    const wrap = h('div', { class: 'pv-handles', id: 'pvHandles', hidden: '' });
    this.hCorners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
      const el = h('div', { class: 'pvh corner', title: 'Arraste para aumentar ou diminuir' });
      el._s = [sx, sy];
      el.addEventListener('pointerdown', e => this.startHandle(e, 'scale'));
      return el;
    });
    this.hRot = h('div', { class: 'pvh rot', title: 'Arraste para girar (encaixa em 0°, 90° e 180°)' }, Icons.el('rotateCw', 12));
    this.hRot.addEventListener('pointerdown', e => this.startHandle(e, 'rotate'));
    this.hTip = h('div', { class: 'pvh-tip' });
    wrap.append(...this.hCorners, this.hRot, this.hTip);
    this.stage.append(wrap);
    this.hWrap = wrap;
  },
  updateHandles() {
    const f = Engine.selFrame;
    const show = !!f && (this.hDrag || (!Engine.playing && !Exporter.busy && !App.picker && !Home.open));
    if (!show) { if (!this.hWrap.hidden) this.hWrap.hidden = true; return; }
    const cv = this.canvas;
    const cr = cv.getBoundingClientRect(), sr = this.stage.getBoundingClientRect();
    if (!cr.width || !cv.width) return;
    const k = cr.width / cv.width, ox = cr.left - sr.left, oy = cr.top - sr.top;
    const cos = Math.cos(f.rot), sin = Math.sin(f.rot);
    const at = (x, y) => [ox + (f.cx + x * cos - y * sin) * k, oy + (f.cy + x * sin + y * cos) * k];
    // fora da área visível (clipe ampliado além da tela), a alça fica na borda para continuar ao alcance
    const put = (el, [x, y]) => {
      el.style.left = U.clamp(x, 8, sr.width - 8).toFixed(1) + 'px';
      el.style.top = U.clamp(y, 8, sr.height - 8).toFixed(1) + 'px';
    };
    for (const el of this.hCorners) {
      const [sx, sy] = el._s;
      put(el, at(sx * f.hw, sy * f.hh));
      const vx = sx * f.hw * cos - sy * f.hh * sin, vy = sx * f.hw * sin + sy * f.hh * cos;
      const ang = ((((Math.atan2(vy, vx) * 180) / Math.PI) % 180) + 180) % 180;
      el.style.cursor = ang < 22.5 || ang >= 157.5 ? 'ew-resize' : ang < 67.5 ? 'nwse-resize' : ang < 112.5 ? 'ns-resize' : 'nesw-resize';
    }
    const [bx, by] = at(0, f.hh);
    put(this.hRot, [bx - sin * 24, by + cos * 24]);
    if (this.hWrap.hidden) this.hWrap.hidden = false;
  },
  startHandle(e, kind) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const f = Engine.selFrame;
    if (!f) return;
    const type = f.type;
    const c = Store.list(type).find(x => x.id === f.id);
    if (!c) return;
    const prop = kind === 'rotate' ? 'rotate' : type === 'text' ? 'scale' : 'zoom';
    const ctx = Panels.kfCtx(type, c);
    if (KF.has(c, prop) && !ctx.inside) { Panels.outsideToast(); return; }
    const cv = this.canvas;
    const toC = ev => { const r = cv.getBoundingClientRect(); return [((ev.clientX - r.left) * cv.width) / r.width, ((ev.clientY - r.top) * cv.height) / r.height]; };
    const [x0, y0] = toC(e);
    const cx = f.cx, cy = f.cy;
    const d0 = Math.max(4, Math.hypot(x0 - cx, y0 - cy)), a0 = Math.atan2(y0 - cy, x0 - cx);
    const v0 = KF.value(c, prop, ctx.k);
    const orig = v0 == null ? (prop === 'rotate' ? 0 : 1) : v0;
    const el = e.currentTarget;
    let moved = false;
    try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
    this.hDrag = true;
    document.body.classList.add('pv-handle-drag');
    if (Engine.playing) Engine.pause();
    const mv = ev => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 2) return;
      if (!moved) { moved = true; Store.checkpoint(); }
      const [x, y] = toC(ev);
      let v, tip;
      if (kind === 'scale') {
        // muda o tamanho a partir do centro, na proporção da distância até ele
        v = U.clamp((orig * Math.hypot(x - cx, y - cy)) / d0, 0.05, type === 'text' ? 8 : 6);
        if (Math.abs(v - 1) < 0.02) v = 1;
        tip = Math.round(v * 100) + '%';
      } else {
        v = orig + ((Math.atan2(y - cy, x - cx) - a0) * 180) / Math.PI;
        v = ((((v + 180) % 360) + 360) % 360) - 180;
        const snap = Math.round(v / 90) * 90;
        if (Math.abs(v - snap) < 4) v = snap;
        if (v <= -180) v = 180;
        tip = Math.round(v) + '°';
      }
      KF.set(c, prop, ctx.k, v, ctx.eps);
      this.handleTip(ev, tip);
      Store.changed('preview-drag');
    };
    const up = () => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      this.hDrag = false;
      document.body.classList.remove('pv-handle-drag');
      this.hTip.style.display = 'none';
      if (moved) Store.changed('timeline');
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  },
  handleTip(ev, text) {
    const sr = this.stage.getBoundingClientRect();
    const t = this.hTip;
    t.textContent = text;
    t.style.display = 'block';
    t.style.left = U.clamp(ev.clientX - sr.left + 14, 4, sr.width - 60) + 'px';
    t.style.top = U.clamp(ev.clientY - sr.top - 28, 4, sr.height - 24) + 'px';
  },

  updatePlay() {
    const b = $('#pbPlay');
    b.innerHTML = Icons.svg(Engine.playing ? 'pause' : 'play', 24);
    b.title = Engine.playing ? 'Pausar (Espaço)' : 'Reproduzir (Espaço)';
  },
  updateVol() {
    const off = Engine.muted || Engine.volume === 0;
    $('#pbMute').innerHTML = Icons.svg(off ? 'volumeX' : 'volume', 20);
    const v = $('#pbVol');
    v.value = Engine.muted ? 0 : Engine.volume;
    U.paintRange(v);
  },
  fullscreen() {
    const el = $('#previewCard');
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  },

  /* Interação direta no vídeo (como no CapCut): arrastar textos e clipes, rodinha para escalar, conta-gotas */
  bindCanvas() {
    const cv = this.canvas;
    const toCanvas = e => {
      const r = cv.getBoundingClientRect();
      return [((e.clientX - r.left) * cv.width) / r.width, ((e.clientY - r.top) * cv.height) / r.height, r];
    };
    const inside = (b, x, y) => {
      const dx = x - b.cx, dy = y - b.cy;
      const cs = Math.cos(-b.rot), sn = Math.sin(-b.rot);
      return Math.abs(dx * cs - dy * sn) <= b.hw && Math.abs(dx * sn + dy * cs) <= b.hh;
    };
    const hitText = (x, y) => {
      const bs = Engine.textBoxes;
      for (let i = bs.length - 1; i >= 0; i--) if (inside(bs[i], x, y)) return bs[i];
      return null;
    };
    const hitClip = (x, y) => {
      const bs = Engine.clipBoxes || [];
      const order = [...bs.filter(b => b.type === 'overlay').reverse(), ...bs.filter(b => b.type === 'video')];
      for (const b of order) if (inside(b, x, y)) return b;
      return null;
    };
    const hitAny = (x, y) => {
      const t = hitText(x, y);
      if (t) return { type: 'text', id: t.id };
      const c = hitClip(x, y);
      return c ? { type: c.type, id: c.id } : null;
    };
    cv.addEventListener('pointermove', e => {
      if (this.dragging) return;
      if (App.picker) { cv.style.cursor = 'crosshair'; return; }
      const [x, y] = toCanvas(e);
      const hh = hitAny(x, y);
      cv.style.cursor = hh && (hh.type === 'text' || Store.isSel(hh.type, hh.id)) ? 'move' : 'default';
    });
    cv.addEventListener('pointerdown', e => {
      if (e.button !== 0 || Exporter.busy) return;
      const [x, y, r] = toCanvas(e);
      if (App.picker) {
        e.preventDefault();
        const px = Engine.ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data;
        const hex = '#' + [px[0], px[1], px[2]].map(v => v.toString(16).padStart(2, '0')).join('');
        const cb = App.picker;
        App.endPick();
        cb(hex);
        return;
      }
      const hit = hitAny(x, y);
      if (!hit) {
        const it = Store.itemAt(Engine.time);
        Store.select(it ? 'video' : null, it ? it.clip.id : null);
        return;
      }
      // vídeo ou foto (trilha principal ou camada): o primeiro clique só seleciona (evita mover sem querer)
      if (hit.type !== 'text' && !Store.isSel(hit.type, hit.id)) { Store.select(hit.type, hit.id); return; }
      e.preventDefault();
      Store.select(hit.type, hit.id);
      const c = Store.getSel();
      if (!c) return;
      const type = hit.type;
      const ctx = Panels.kfCtx(type, c);
      if ((KF.has(c, 'x') || KF.has(c, 'y')) && !ctx.inside) { Panels.outsideToast(); return; }
      const ox = KF.value(c, 'x', ctx.k) || 0, oy = KF.value(c, 'y', ctx.k) || 0;
      const x0 = e.clientX, y0 = e.clientY;
      const center = type === 'text' ? 0.5 : 0;
      let moved = false;
      this.dragging = true;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
      const mv = ev => {
        if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 3) return;
        if (!moved) { moved = true; Store.checkpoint(); }
        let nx = ox + (ev.clientX - x0) / r.width;
        let ny = oy + (ev.clientY - y0) / r.height;
        if (Math.abs(nx - center) < 0.012) nx = center;
        if (Math.abs(ny - center) < 0.012) ny = center;
        if (type === 'text') { nx = U.clamp(nx, 0, 1); ny = U.clamp(ny, 0, 1); }
        KF.set(c, 'x', ctx.k, nx, ctx.eps);
        KF.set(c, 'y', ctx.k, ny, ctx.eps);
        Store.changed('preview-drag');
      };
      const up = () => {
        cv.removeEventListener('pointermove', mv);
        cv.removeEventListener('pointerup', up);
        cv.removeEventListener('pointercancel', up);
        this.dragging = false;
        if (moved) Store.changed('timeline');
      };
      cv.addEventListener('pointermove', mv);
      cv.addEventListener('pointerup', up);
      cv.addEventListener('pointercancel', up);
    });
    // rodinha do mouse sobre o item selecionado: aumenta/diminui
    cv.addEventListener('wheel', e => {
      const s = Store.getSel();
      if (!s || !['video', 'overlay', 'text'].includes(Store.sel.type)) return;
      const [x, y] = toCanvas(e);
      const hh = hitAny(x, y);
      if (!hh || hh.id !== s.id) return;
      e.preventDefault();
      const type = Store.sel.type;
      const prop = type === 'text' ? 'scale' : 'zoom';
      const ctx = Panels.kfCtx(type, s);
      if (KF.has(s, prop) && !ctx.inside) return;
      Store.checkpoint(`${s.id}.${prop}`);
      const cur = KF.value(s, prop, ctx.k) || 1;
      KF.set(s, prop, ctx.k, U.clamp(cur * Math.exp(-e.deltaY * 0.0012), 0.1, type === 'text' ? 4 : 3), ctx.eps);
      Store.changed('inspector');
    }, { passive: false });
    cv.addEventListener('dblclick', e => {
      const [x, y] = toCanvas(e);
      if (hitText(x, y)) { Store.ui.tab.text = 'text'; Panels.renderInspector(); Panels.focusText(true); }
      else this.fullscreen();
    });
  },
};

const App = {
  dragMedia: null,

  async init() {
    U.hydrateIcons();
    $('#brandLogo').innerHTML = Icons.logo;
    for (const el of $$('.home-logo')) el.innerHTML = Icons.logo.split('lgMark').join('lgMarkHome');
    Store.init();
    Layout.init();
    if (Desktop.on) document.documentElement.classList.add('desktop');
    Engine.init($('#previewCanvas'));
    Timeline.init();
    Panels.init();
    Player.init();
    Exporter.init();
    this.initTheme();
    Store.on(src => this.onChange(src));
    this.bindHeader();
    this.bindToolbar();
    this.bindKeys();
    this.bindDnD();
    $('#fileInput').addEventListener('change', e => {
      const f = e.target.files;
      if (f && f.length) Media.importFiles(f);
      e.target.value = '';
    });
    $('#emptyImportBtn').addEventListener('click', () => this.openFile());
    Home.init();
    this.refresh();
    // salva o que estiver pendente ao fechar ou minimizar a janela
    window.addEventListener('pagehide', () => Persist.flush());
    document.addEventListener('visibilitychange', () => { if (document.hidden) Persist.flush(); });
    await Persist.open();
    if (!Persist.db) Persist.status('off');
    // F5 no editor reabre o mesmo projeto; ao abrir o app, aparece a tela inicial
    const id = (location.hash.match(/p=([\w-]+)/) || [])[1];
    if (id && await Persist.getProject(id)) await this.openProject(id);
    else await Home.show();
  },

  /* ----- Projetos ----- */
  /** Fecha o projeto aberto (salvando antes) e deixa o editor vazio */
  async closeProject() {
    await Persist.flush();
    Persist.end();
    Engine.pause();
    Panels.stopPreview();
    Engine.disposeAll();
    Popover.close();
    this._zoomStack = [];
    Store.reset();
  },
  enterEditor(id) {
    Home.hide();
    document.title = `${Store.state.project.name || 'Sem título'} · MarkEdit`;
    history.replaceState(null, '', '#p=' + id);
    Engine.seek(0);
    Player.layout();
    Timeline.fitTracks();
    Timeline.zoomFit();
    Panels.renderLeft();
    Panels.renderInspector();
    this.refresh();
  },
  async createProject(files) {
    if (Persist.currentId) await this.closeProject();
    Store.state.project.name = Persist.db ? await Persist.nextName() : 'Meu vídeo';
    const id = U.uid('p');
    Persist.begin(id, null);
    this.enterEditor(id);
    if (files && files.length) await Media.importFiles(files);
  },
  async openProject(id) {
    if (Persist.currentId === id && !Home.open) return;
    const rec = await Persist.getProject(id);
    if (!rec) { U.toast('Projeto não encontrado', 'error'); return; }
    if (Persist.currentId) await this.closeProject();
    const ok = await Persist.load(rec);
    if (!ok) { Store.reset(); return; }
    Store.changed('history');
    Persist.begin(id, rec);
    this.enterEditor(id);
    // rascunho antigo sem miniatura: gera assim que os quadros carregarem (sem mudar a data de edição)
    if (!rec.thumb) setTimeout(() => { if (Persist.currentId === id && Persist.makeThumb()) { Persist._pending = true; Persist.flush(); } }, 2500);
  },
  async goHome() {
    if (Exporter.busy) return;
    await this.closeProject();
    await Home.show();
  },

  onChange(src) {
    Engine.dirty = true;
    if (src === 'preview-drag') { Persist.saveSoon(); Panels.syncLive(); return; }
    if (src === 'scope') {
      // entrou ou saiu de um clipe composto: o cursor vai para o mesmo ponto do vídeo
      Engine.pause();
      Engine.seek(Store._enterTime || 0);
    }
    if (Persist.currentId) document.title = `${Store.state.project.name || 'Sem título'} · MarkEdit`;
    if (src === 'inspector') Panels.syncLive();
    if (src !== 'select' && src !== 'frames' && src !== 'inspector') Engine.gc();
    const d = Store.duration();
    if (Engine.time > d) Engine.seek(d);
    Timeline.render();
    const quiet = src === 'inspector' || src === 'timeline-drag' || src === 'frames';
    if (!quiet) {
      Panels.renderInspector();
      Panels.renderLeftSoon();
    }
    if (src !== 'select' && src !== 'frames') Persist.saveSoon();
    if (src === 'project' || src === 'history' || src === 'scope') Player.layout();
    if (src === 'scope' || src === 'history') this.scopeZoom();
    this.refresh();
  },
  /** Ao abrir um clipe composto, a linha do tempo mostra o conteúdo todo; ao voltar, o zoom de antes */
  scopeZoom() {
    const depth = Store.path.length;
    const st = this._zoomStack || (this._zoomStack = []);
    if (depth === st.length) return;
    if (depth > st.length) {
      while (st.length < depth) st.push({ pps: Timeline.pps, sl: Timeline.scroll.scrollLeft });
      Timeline.zoomFit();
    } else {
      let z = null;
      while (st.length > depth) z = st.pop();
      if (z) {
        Timeline.pps = z.pps;
        Timeline._render();
        Timeline.scroll.scrollLeft = z.sl;
        Timeline.drawRuler();
        Timeline.updatePlayhead();
        Timeline.syncZoomSlider();
      }
    }
  },

  refresh() {
    $('#tbUndo').disabled = !Store.undoStack.length;
    $('#tbRedo').disabled = !Store.redoStack.length;
    const hasSel = Store.selection.length > 0;
    $('#tbDelete').disabled = !hasSel;
    $('#tbDuplicate').disabled = !hasSel;
    const gb = $('#tbGroup');
    const comp = Store.selComp();
    const canGroup = Store.selection.some(x => x.type !== 'audio');
    gb.disabled = !comp && !canGroup;
    const gk = comp ? 'ungroup' : 'group';
    if (gb.dataset.mode !== gk) {
      gb.dataset.mode = gk;
      gb.replaceChildren(Icons.el(gk, 15), comp ? 'Desagrupar' : 'Agrupar');
      gb.title = comp ? 'Desfazer o clipe composto: os itens voltam para a linha do tempo (Ctrl+Shift+G)' : 'Agrupar os itens selecionados num clipe composto (Ctrl+G)';
    }
    $('#tbSplit').disabled = Store.isEmpty();
    $('#stageEmpty').hidden = !Store.isEmpty();
    const pn = $('#projectName');
    if (document.activeElement !== pn) pn.value = Store.state.project.name;
    this.fitName();
    const asp = $('#pbAspect');
    if (asp.value !== Store.state.project.aspect) asp.value = Store.state.project.aspect;
  },

  fitName() {
    const pn = $('#projectName');
    pn.style.width = U.clamp(pn.value.length + 2, 6, 34) + 'ch';
  },

  openFile(accept) {
    const fi = $('#fileInput');
    fi.accept = accept || 'video/*,image/*,audio/*';
    fi.click();
  },

  setAspect(a) {
    if (Store.state.project.aspect === a) return;
    Store.checkpoint();
    Store.state.project.aspect = a;
    Store.changed('project');
  },

  /* ----- Tema ----- */
  initTheme() {
    let t = 'light';
    try { t = localStorage.getItem('markedit-theme') || 'light'; } catch (e) { /* ignora */ }
    this.setTheme(t);
    $('#themeBtn').addEventListener('click', () => this.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  },
  setTheme(t) {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('markedit-theme', t); } catch (e) { /* ignora */ }
    for (const b of $$('#themeBtn, #homeTheme')) b.innerHTML = Icons.svg(t === 'dark' ? 'sun' : 'moon', 20);
    Timeline.render();
  },

  /* ----- Cabeçalho ----- */
  bindHeader() {
    const pn = $('#projectName');
    pn.addEventListener('input', () => { this.fitName(); Store.checkpoint('pname'); Store.state.project.name = pn.value; Store.changed('project'); });
    // clicar no nome seleciona tudo, para renomear direto (o soltar do clique não desfaz a seleção)
    let fresh = false;
    pn.addEventListener('focus', () => { fresh = true; pn.select(); setTimeout(() => { if (document.activeElement === pn && fresh) pn.select(); }, 0); });
    pn.addEventListener('mouseup', e => { if (fresh) { e.preventDefault(); pn.select(); fresh = false; } });
    pn.addEventListener('keydown', () => { fresh = false; });
    pn.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') pn.blur(); });
    pn.addEventListener('blur', () => {
      if (!pn.value.trim()) { Store.state.project.name = 'Meu vídeo'; pn.value = 'Meu vídeo'; Store.changed('project'); }
    });
    // o projeto atual continua salvo nos rascunhos
    $('#newProjectBtn').addEventListener('click', () => this.createProject());
    $('#homeBtn').addEventListener('click', () => this.goHome());
    $('#saveCopyBtn').addEventListener('click', async () => {
      if (!Persist.currentId) return;
      await Persist.save();
      Home.saveCopy(Persist.currentId);
    });
  },

  /* ----- Barra de ferramentas da linha do tempo ----- */
  bindToolbar() {
    $('#tbUndo').addEventListener('click', () => Store.undo());
    $('#tbRedo').addEventListener('click', () => Store.redo());
    $('#tbSplit').addEventListener('click', () => Store.split(Engine.time));
    $('#tbDelete').addEventListener('click', () => Store.deleteSel());
    $('#tbDuplicate').addEventListener('click', () => Store.duplicateSel());
    $('#tbGroup').addEventListener('click', () => this.groupToggle());
    $('#tbCrop').addEventListener('click', () => {
      if (!this.ensureVideoSel()) return;
      Store.ui.tab.video = 'video';
      Panels.renderInspector();
      Panels.focusSection('sec-crop');
    });
    $('#tbAdjust').addEventListener('click', () => {
      if (!this.ensureVideoSel()) return;
      Store.ui.tab.video = 'effects';
      Panels.renderInspector();
      Panels.focusSection('sec-adjust');
    });
    $('#tbSpeed').addEventListener('click', e => this.speedMenu(e.currentTarget));
    $('#tbKeyframe').addEventListener('click', () => this.keyframe());
    $('#tbFreeze').addEventListener('click', () => this.freezeFrame());
    $('#tbExtract').addEventListener('click', () => Store.extractAudio());
  },

  /** Agrupar (clipe composto) ou, com um clipe composto selecionado, desagrupar */
  groupToggle() {
    const c = Store.selComp();
    if (c) Store.ungroup(Store.sel.type, c.id);
    else Store.groupSel();
  },
  ungroupSel() {
    const c = Store.selComp();
    if (c) Store.ungroup(Store.sel.type, c.id);
    else U.toast('Selecione um clipe composto para desagrupar', 'info');
  },

  /** Botão de keyframe (como no CapCut): marca posição, zoom, rotação e opacidade no cursor */
  keyframe() {
    let c = Store.getSel();
    let type = Store.sel && Store.sel.type;
    if (!c || type === 'audio') {
      if (!this.ensureVideoSel()) return;
      c = Store.getSel();
      type = 'video';
    }
    const x = Panels.kfCtx(type, c);
    if (!x.inside) { Panels.outsideToast(); return; }
    Store.checkpoint();
    const added = KF.keyAll(c, KF.PROPS[type], x.k, x.eps);
    U.toast(added ? 'Keyframe adicionado. Agora mova o cursor e mude posição, zoom, rotação ou opacidade.' : 'Keyframe removido', added ? 'success' : 'info', 3000);
    Store.changed('timeline');
  },

  /** Marcação manual de batida na música (tecla M) */
  addMark() {
    let c = Store.sel && Store.sel.type === 'audio' ? Store.getSel() : null;
    const t = Engine.time;
    if (!c || t < c.start || t > c.start + Store.audioDur(c)) {
      c = Store.state.audio.find(a => t >= a.start && t <= a.start + Store.audioDur(a)) || null;
    }
    if (!c) { U.toast('Coloque o cursor sobre uma música para marcar a batida', 'info'); return; }
    const s = c.in + (t - c.start) * (c.speed || 1);
    if (!c.marks) c.marks = [];
    Store.checkpoint();
    const i = c.marks.findIndex(m => Math.abs(m - s) < 0.05);
    if (i >= 0) c.marks.splice(i, 1);
    else c.marks.push(s);
    c.marks.sort((a, b) => a - b);
    Store.changed('timeline');
  },

  /** Congela o quadro do cursor: vira uma foto de 3 s inserida no meio do clipe */
  async freezeFrame() {
    let c = Store.sel && Store.sel.type === 'video' ? Store.getSel() : null;
    const t = Engine.time;
    let it = c ? Store.layout().find(i => i.clip.id === c.id) : null;
    if (!it || t < it.start || t > it.end) { it = Store.itemAt(t); c = it ? it.clip : null; }
    if (!c) { U.toast('Posicione o cursor sobre um clipe de vídeo da trilha principal', 'info'); return; }
    const m = Store.media(c.mediaId);
    if (m.type !== 'video') { U.toast('Congelar funciona em clipes de vídeo', 'info'); return; }
    Engine.pause();
    Engine.dirty = true;
    const p = Engine.players.get(c.id);
    const el = p && p.el;
    await new Promise(res => {
      const t0 = performance.now();
      const chk = () => {
        Engine.sync(t);
        if ((el && !el.seeking && el.readyState >= 2) || performance.now() - t0 > 3000) res();
        else setTimeout(chk, 40);
      };
      chk();
    });
    if (!el || el.readyState < 2) { U.toast('O quadro ainda não carregou. Tente de novo.', 'error'); return; }
    const sc = Math.min(1, 1920 / Math.max(m.width, m.height));
    const cvs = document.createElement('canvas');
    cvs.width = Math.round(m.width * sc);
    cvs.height = Math.round(m.height * sc);
    cvs.getContext('2d').drawImage(el, 0, 0, cvs.width, cvs.height);
    const blob = await new Promise(r => cvs.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) { U.toast('Não foi possível capturar o quadro', 'error'); return; }
    const name = `Quadro ${U.fmt(t).replace(':', '-')}.jpg`;
    const file = new File([blob], name, { type: 'image/jpeg' });
    const id = U.uid('m');
    const meta = await Media.load(id, file, 'image', name);
    Store.state.media.push(meta);
    Persist.putFile(id, file);
    Store.checkpoint();
    const V = Store.state.video;
    it = Store.layout().find(i => i.clip.id === c.id);
    const img = Store.newVideoClip(meta);
    for (const k of VISUAL_PROPS) if (c[k] !== undefined) img[k] = U.clone(c[k]);
    Object.assign(img, KF.bake(c, Speed.srcAt(c, t - it.start), KF.PROPS.video), { kf: {}, out: 3 });
    let idx;
    if (t <= it.start + 0.05) idx = V.indexOf(c);
    else if (t >= it.end - 0.05) idx = V.indexOf(c) + 1;
    else { const [a] = Store.splitClip('video', c, t); idx = V.indexOf(a) + 1; }
    V.splice(idx, 0, img);
    Store.sel = { type: 'video', id: img.id };
    Store.changed('timeline');
    U.toast('Quadro congelado por 3 segundos', 'success');
  },

  /** Conta-gotas: o próximo clique no vídeo escolhe a cor (o chroma fica desligado enquanto escolhe) */
  pickColor(cb) {
    this.picker = cb;
    Engine.noChroma = true;
    Engine.dirty = true;
    document.body.classList.add('pick-mode');
    U.toast('Clique no vídeo, sobre o fundo que quer remover', 'info', 3000);
  },
  endPick() {
    this.picker = null;
    Engine.noChroma = false;
    Engine.dirty = true;
    document.body.classList.remove('pick-mode');
  },

  ensureVideoSel() {
    if (Store.sel && Store.sel.type === 'video' && Store.getSel()) return true;
    const it = Store.itemAt(Engine.time);
    if (it) { Store.select('video', it.clip.id); return true; }
    U.toast('Selecione um clipe de vídeo na linha do tempo', 'info');
    return false;
  },

  speedMenu(anchor) {
    let c = Store.getSel();
    const hasSpeed = x => ['video', 'compound'].includes(Store.media(x.mediaId).type);
    const ok = c && (Store.sel.type === 'audio' || ((Store.sel.type === 'video' || Store.sel.type === 'overlay') && hasSpeed(c)));
    if (!ok) {
      if (!this.ensureVideoSel()) return;
      c = Store.getSel();
      if (!hasSpeed(c)) {
        U.toast('Fotos não têm velocidade — ajuste a duração no painel à direita', 'info');
        return;
      }
    }
    const speeds = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
    Popover.open(anchor, 'Velocidade do clipe', speeds.map(v => ({
      label: v.toLocaleString('pt-BR') + 'x' + (v === 1 ? ' (normal)' : ''),
      active: Math.abs((c.speed || 1) - v) < 1e-6,
      onClick: () => {
        Store.checkpoint();
        c.speed = v;
        Store.changed('timeline');
      },
    })));
  },

  /* ----- Teclado ----- */
  bindKeys() {
    document.addEventListener('keydown', e => {
      if (Exporter.busy || document.querySelector('.modal-backdrop') || Home.open) return;
      const t = e.target;
      const tag = t && t.tagName;
      const typing = (tag === 'INPUT' && !['range', 'button', 'checkbox', 'color'].includes(t.type)) || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable);
      if (typing) return;
      const k = e.key;
      const ctrl = e.ctrlKey || e.metaKey;
      const lower = k.length === 1 ? k.toLowerCase() : k;
      if (k === ' ' || k === 'Spacebar') {
        e.preventDefault();
        if (tag === 'BUTTON' || tag === 'INPUT') t.blur();
        Engine.toggle();
        return;
      }
      if (ctrl && lower === 'z') { e.preventDefault(); if (e.shiftKey) Store.redo(); else Store.undo(); return; }
      if (ctrl && lower === 'y') { e.preventDefault(); Store.redo(); return; }
      if (ctrl && lower === 'd') { e.preventDefault(); Store.duplicateSel(); return; }
      if (ctrl && lower === 's') { e.preventDefault(); Persist.save().then(() => U.toast('Projeto salvo nos rascunhos (ele também é salvo sozinho)', 'success')); return; }
      if (ctrl && lower === 'a') { e.preventDefault(); Store.selectAll(); return; }
      // clipe composto: Ctrl+G (ou Alt+G, como no CapCut) agrupa; com Shift, desagrupa
      if ((ctrl || e.altKey) && lower === 'g') { e.preventDefault(); if (e.shiftKey) this.ungroupSel(); else this.groupToggle(); return; }
      if ((ctrl && lower === 'b') || (!ctrl && !e.altKey && lower === 's')) { e.preventDefault(); Store.split(Engine.time); return; }
      if (k === 'Delete' || k === 'Backspace') {
        if (Store.selection.length) { e.preventDefault(); Store.deleteSel(); }
        return;
      }
      if (k === 'Escape') {
        if (this.picker) { this.endPick(); return; }
        if (Popover.el) { Popover.close(); return; }
        // sem nada selecionado, Esc sai do clipe composto aberto
        if (!Store.selection.length && Store.path.length) { Store.exitComp(); return; }
        Store.select(null);
        return;
      }
      if (!ctrl && !e.altKey && lower === 'k') { e.preventDefault(); this.keyframe(); return; }
      if (!ctrl && !e.altKey && lower === 'm') { e.preventDefault(); this.addMark(); return; }
      if (tag === 'INPUT') return; // sliders usam as setas
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 1 / 30;
        Engine.seek(Engine.time + (k === 'ArrowLeft' ? -step : step));
        return;
      }
      if (k === 'Home') { e.preventDefault(); Engine.seek(0); return; }
      if (k === 'End') { e.preventDefault(); Engine.seek(Store.duration()); return; }
      if (!ctrl && (k === '+' || k === '=')) { Timeline.setZoom(Timeline.pps * 1.5); return; }
      if (!ctrl && (k === '-' || k === '_')) { Timeline.setZoom(Timeline.pps / 1.5); }
    });
  },

  /* ----- Arrastar arquivos do computador ----- */
  bindDnD() {
    let depth = 0;
    const hasFiles = e => [...((e.dataTransfer && e.dataTransfer.types) || [])].includes('Files');
    window.addEventListener('dragenter', e => {
      if (!hasFiles(e)) return;
      $('#dropText').textContent = Home.open ? 'Solte para criar um projeto' : 'Solte para importar';
      depth++;
      document.body.classList.add('dragging-files');
    });
    window.addEventListener('dragleave', e => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) document.body.classList.remove('dragging-files');
    });
    window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
    window.addEventListener('drop', e => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      this.endFileDrag();
      const files = [...e.dataTransfer.files];
      if (!files.length) return;
      if (Home.open) {
        const pack = files.find(x => /\.markedit$/i.test(x.name));
        if (pack) Home.importFile(pack);
        else this.createProject(files);
        return;
      }
      Media.importFiles(files);
    });
    this._resetDrag = () => { depth = 0; };
  },
  endFileDrag() {
    if (this._resetDrag) this._resetDrag();
    document.body.classList.remove('dragging-files');
  },
};

App.init();
