'use strict';
/* Exportação: grava o canvas + mixagem de áudio com MediaRecorder (MP4 quando o navegador suporta, senão WebM) */

const Exporter = {
  busy: false,
  cancelled: false,
  opts: null,
  modal: null,
  lastUrl: null,

  init() {
    $('#exportBtn').addEventListener('click', () => this.open());
    document.addEventListener('visibilitychange', () => this.onVisibility());
  },

  formats() {
    if (!window.MediaRecorder) return [];
    const ok = t => { try { return MediaRecorder.isTypeSupported(t); } catch (e) { return false; } };
    const out = [];
    const mp4 = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4'].find(ok);
    const webm = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(ok);
    if (mp4) out.push({ id: 'mp4', label: 'MP4', mime: mp4, ext: 'mp4', note: 'Compatível com celulares, Windows e redes sociais' });
    if (webm) out.push({ id: 'webm', label: 'WebM', mime: webm, ext: 'webm', note: 'Ideal para web e navegadores' });
    return out;
  },

  dims(res) {
    const [aw, ah] = U.aspect(Store.state.project.aspect);
    if (aw >= ah) return [Math.round((res * aw) / ah / 2) * 2, res];
    return [res, Math.round((res * ah) / aw / 2) * 2];
  },

  seg(options, get, set) {
    const wrap = h('div', { class: 'seg' });
    const btns = options.map(([v, label]) => h('button', {
      class: get() === v ? 'active' : '',
      onclick: () => { set(v); btns.forEach((b, i) => b.classList.toggle('active', options[i][0] === get())); },
    }, label));
    wrap.append(...btns);
    return wrap;
  },

  field(label, ctl) {
    return h('div', { class: 'modal-field' }, h('label', {}, label), ctl);
  },

  open() {
    if (this.busy) return;
    if (Store.path.length) Store.exitAll();   // dentro de um clipe composto: volta para a linha do tempo principal
    const dur = Store.duration();
    if (dur <= 0) { U.toast('Adicione clipes à linha do tempo antes de exportar', 'info'); return; }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      U.toast('Este navegador não consegue exportar vídeo. Use o Google Chrome ou o Microsoft Edge.', 'error', 6000);
      return;
    }
    const fmts = this.formats();
    if (!fmts.length) { U.toast('Nenhum formato de vídeo disponível neste navegador.', 'error', 5000); return; }
    Engine.pause();
    Panels.stopPreview();

    const o = Object.assign({ res: 1080, quality: 'high', fmt: fmts[0].id }, this.opts || {});
    if (!fmts.some(f => f.id === o.fmt)) o.fmt = fmts[0].id;
    o.name = Store.state.project.name || 'meu-video';

    const dimLabel = h('small', {});
    const updDims = () => { const [w, hh] = this.dims(o.res); dimLabel.textContent = `${w} × ${hh} px`; };
    updDims();
    const fmtNote = h('small', {});
    const updFmt = () => { fmtNote.textContent = (fmts.find(f => f.id === o.fmt) || {}).note || ''; };
    updFmt();
    const name = h('input', { class: 'field-input', maxlength: 80, 'aria-label': 'Nome do arquivo' });
    name.value = o.name;
    name.addEventListener('input', () => { o.name = name.value; });
    name.addEventListener('keydown', e => { if (e.key === 'Enter') this.start(o); });
    const human = dur < 60 ? `${Math.ceil(dur)} segundos` : `${Math.ceil(dur / 60)} minuto${Math.ceil(dur / 60) > 1 ? 's' : ''}`;

    this.modal = Modal.open([
      h('div', { class: 'modal-icon' }, Icons.el('upload', 28)),
      h('h3', {}, 'Exportar vídeo'),
      h('p', { class: 'sub' }, `Duração ${U.fmt(dur)} · proporção ${Store.state.project.aspect}`),
      this.field('Nome do arquivo', name),
      this.field(['Resolução', dimLabel], this.seg([[480, '480p'], [720, '720p HD'], [1080, '1080p Full HD']], () => o.res, v => { o.res = v; updDims(); })),
      this.field('Qualidade', this.seg([['standard', 'Padrão · arquivo menor'], ['high', 'Alta']], () => o.quality, v => { o.quality = v; })),
      this.field(['Formato', fmtNote], this.seg(fmts.map(f => [f.id, f.label]), () => o.fmt, v => { o.fmt = v; updFmt(); })),
      UI.hint(Desktop.on
        ? `O vídeo é gravado em tempo real, então leva cerca de ${human}. Você pode minimizar a janela enquanto isso.`
        : `O vídeo é gravado em tempo real, então leva cerca de ${human}. Deixe esta aba aberta e visível até terminar.`),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn btn-outline', onclick: () => this.modal.close() }, 'Cancelar'),
        h('button', { class: 'btn btn-primary', onclick: () => this.start(o) }, Icons.el('download', 18), 'Exportar')),
    ], { width: 540 });
  },

  async start(o) {
    if (this.busy) return;
    const fmt = this.formats().find(f => f.id === o.fmt);
    if (!fmt) return;
    const [W, H] = this.dims(o.res);
    this.busy = true;
    this.cancelled = false;
    this.opts = { res: o.res, quality: o.quality, fmt: o.fmt };
    this.name = (String(o.name || '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'meu-video').slice(0, 80);
    this.fmt = fmt;
    this.W = W;
    this.H = H;
    if (this.lastUrl) { URL.revokeObjectURL(this.lastUrl); this.lastUrl = null; }

    const pct = h('div', { class: 'export-pct' }, '0%');
    const bar = h('div');
    const left = h('span', {}, 'Preparando…');
    const right = h('span');
    const spin = Icons.el('loader', 28);
    spin.classList.add('spin');
    this.modal.closable = false;
    this.modal.set([
      h('div', { class: 'modal-icon' }, spin),
      h('h3', {}, 'Exportando seu vídeo…'),
      h('p', { class: 'sub' }, `${W} × ${H} · ${fmt.label}. ${Desktop.on ? 'Pode minimizar a janela.' : 'Deixe esta aba aberta até terminar.'}`),
      pct,
      h('div', { class: 'progress' }, bar),
      h('div', { class: 'export-meta' }, left, right),
      h('div', { class: 'modal-actions' }, h('button', { class: 'btn btn-outline', onclick: () => this.cancel() }, 'Cancelar')),
    ]);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    Engine.pause();
    Engine.ensureAudio();
    const stream = canvas.captureStream(30);
    const tracks = [...stream.getVideoTracks()];
    if (Engine.rec) tracks.push(...Engine.rec.stream.getAudioTracks());
    const ms = new MediaStream(tracks);
    const bpp = o.quality === 'high' ? 0.2 : 0.1;
    const vbr = Math.round(U.clamp(W * H * 30 * bpp, 1.5e6, 25e6));
    let rec;
    try {
      rec = new MediaRecorder(ms, { mimeType: fmt.mime, videoBitsPerSecond: vbr, audioBitsPerSecond: 192000 });
    } catch (e) {
      try { rec = new MediaRecorder(ms, { mimeType: fmt.mime }); } catch (e2) {
        stream.getTracks().forEach(t => t.stop());
        this.busy = false;
        this.modal.close();
        U.toast('Não foi possível iniciar a exportação neste formato. Tente o outro formato.', 'error', 5000);
        return;
      }
    }
    this.rec = rec;
    this.stream = stream;
    this.chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) this.chunks.push(e.data); };
    rec.onstop = () => this.onStop();

    Engine.exportTarget = { canvas, ctx };
    Engine.applyVolume();
    Engine.seek(0);
    await this.waitReady();
    if (this.cancelled) return;

    const total = Store.duration();
    const t0 = performance.now();
    let lastP = -1;
    Engine.onExportFrame = t => {
      const p = U.clamp(t / total, 0, 1);
      const pi = Math.floor(p * 100);
      if (pi !== lastP) { pct.textContent = pi + '%'; lastP = pi; }
      bar.style.width = (p * 100).toFixed(1) + '%';
      left.textContent = `${U.fmt(t)} / ${U.fmt(total)}`;
      const el = (performance.now() - t0) / 1000;
      right.textContent = p > 0.03 ? `faltam ~${Math.max(0, Math.ceil(el / p - el))} s` : '';
    };
    Engine.onHold = held => {
      try {
        if (held && rec.state === 'recording') rec.pause();
        else if (!held && rec.state === 'paused' && !this._hidden) rec.resume();
      } catch (e) { /* ignora */ }
    };
    Engine.onEnd = () => this.finish();
    rec.start(1000);
    Engine.play();
  },

  waitReady() {
    return new Promise(res => {
      const t0 = performance.now();
      const chk = () => {
        if (this.cancelled) { res(); return; }
        Engine.sync(0);
        Engine.draw();
        const el = performance.now() - t0;
        if ((!Engine.isStalled() && el > 300) || el > 6000) res();
        else setTimeout(chk, 60);
      };
      chk();
    });
  },

  onVisibility() {
    if (!this.busy || !this.rec || Desktop.on) return; // no desktop a exportação segue com a janela minimizada
    try {
      if (document.hidden && Engine.playing) {
        this._hidden = true;
        Engine.pause();
        if (this.rec.state === 'recording') this.rec.pause();
      } else if (!document.hidden && this._hidden) {
        this._hidden = false;
        if (this.rec.state === 'paused') this.rec.resume();
        Engine.play();
        U.toast('Exportação retomada', 'info');
      }
    } catch (e) { /* ignora */ }
  },

  finish() {
    Engine.onEnd = null;
    Engine.onHold = null;
    Engine.onExportFrame = null;
    setTimeout(() => {
      if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    }, 120);
  },

  cancel() {
    this.cancelled = true;
    Engine.onEnd = null;
    Engine.pause();
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    else this.cleanup();
    if (this.modal) this.modal.close();
    U.toast('Exportação cancelada', 'info');
  },

  cleanup() {
    Engine.exportTarget = null;
    Engine.onEnd = null;
    Engine.onHold = null;
    Engine.onExportFrame = null;
    Engine.applyVolume();
    if (this.stream) this.stream.getTracks().forEach(t => t.stop()); // apenas a trilha do canvas
    this.stream = null;
    this.rec = null;
    this.busy = false;
    this._hidden = false;
    Engine.dirty = true;
  },

  onStop() {
    const chunks = this.chunks || [];
    this.chunks = [];
    if (this.cancelled) { this.cleanup(); return; }
    const blob = new Blob(chunks, { type: this.fmt.mime.split(';')[0] });
    this.cleanup();
    Engine.seek(0);
    if (!blob.size) {
      if (this.modal) this.modal.close();
      U.toast('A exportação não gerou dados. Tente novamente ou use o outro formato.', 'error', 6000);
      return;
    }
    this.showDone(blob);
  },

  download(url, fname) {
    const a = h('a', { href: url, download: fname, style: 'display:none' });
    document.body.append(a);
    a.click();
    setTimeout(() => a.remove(), 100);
  },

  showDone(blob) {
    const url = URL.createObjectURL(blob);
    this.lastUrl = url;
    const fname = `${this.name}.${this.fmt.ext}`;
    this.download(url, fname);
    this.lastBlob = blob;
    this.modal.closable = true;
    this.modal.set([
      h('div', { class: 'modal-icon success' }, Icons.el('check', 28)),
      h('h3', {}, 'Seu vídeo está pronto!'),
      h('p', { class: 'sub' }, `${fname} · ${U.fmtSize(blob.size)} · ${this.W}×${this.H}. ${Desktop.on ? 'Escolha onde salvar na janela que abriu.' : 'O download começou automaticamente (pasta Downloads).'}`),
      h('video', { class: 'export-video', src: url, controls: true, playsinline: true }),
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn btn-outline', onclick: () => this.download(url, fname) }, Icons.el('download', 18), 'Baixar novamente'),
        h('button', { class: 'btn btn-primary', onclick: () => this.modal.close() }, 'Concluir')),
    ]);
  },
};
