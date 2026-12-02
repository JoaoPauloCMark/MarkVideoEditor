'use strict';
/*
 * Rascunhos: cada projeto é salvo automaticamente neste computador, na pasta de dados do app
 * (IndexedDB do perfil do MarkEdit, em %LOCALAPPDATA%\MarkEdit\Perfil). As mídias importadas ficam
 * guardadas uma vez só e podem ser usadas por vários projetos (por exemplo, um projeto duplicado).
 */

const Persist = {
  db: null,
  timer: null,
  enabled: false,     // salvar automaticamente o projeto aberto?
  currentId: null,    // projeto aberto no editor
  _created: 0,
  _exists: false,
  _thumb: null,
  _thumbKey: '',
  _pending: false,

  async open() {
    if (this.db) return this.db;
    if (!window.indexedDB) return null;
    this.db = await new Promise(res => {
      let req;
      try { req = indexedDB.open('markedit-db', 2); } catch (e) { res(null); return; }
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects');
      };
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
      req.onblocked = () => res(null);
    });
    if (this.db) await this.migrateLegacy();
    return this.db;
  },
  _req(store, mode, fn) {
    return new Promise((res, rej) => {
      if (!this.db) { res(null); return; }
      try {
        const tx = this.db.transaction(store, mode);
        const r = fn(tx.objectStore(store));
        tx.oncomplete = () => res(r && 'result' in r ? r.result : null);
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error);
      } catch (e) { rej(e); }
    });
  },

  /* ---------- Arquivos de mídia ---------- */
  putFile(id, blob) {
    return this._req('files', 'readwrite', os => os.put(blob, id)).catch(e => {
      console.warn('putFile', e);
      U.toast('Sem espaço para guardar este arquivo. Ele não será restaurado quando você abrir o projeto de novo.', 'error', 5000);
    });
  },
  getFile(id) { return this._req('files', 'readonly', os => os.get(id)).catch(() => null); },
  delFile(id) { return this._req('files', 'readwrite', os => os.delete(id)).catch(() => null); },
  /** Mídias usadas por algum projeto salvo (fora o indicado) */
  async usedMedia(exceptProjectId) {
    const used = new Set();
    for (const rec of await this.listProjects()) {
      if (rec.id === exceptProjectId) continue;
      try { for (const m of JSON.parse(rec.data).media || []) used.add(m.id); } catch (e) { /* registro inválido */ }
    }
    return used;
  },
  /** A mídia saiu do projeto aberto: apaga o arquivo se nenhum outro projeto usar */
  async releaseFile(id) {
    const used = await this.usedMedia(this.currentId);
    if (!used.has(id)) await this.delFile(id);
  },

  /* ---------- Projetos ---------- */
  async listProjects() {
    const all = await this._req('projects', 'readonly', os => os.getAll()).catch(() => null);
    return all || [];
  },
  getProject(id) { return this._req('projects', 'readonly', os => os.get(id)).catch(() => null); },
  putProject(rec) { return this._req('projects', 'readwrite', os => os.put(rec, rec.id)); },
  async deleteProject(id) {
    const rec = await this.getProject(id);
    await this._req('projects', 'readwrite', os => os.delete(id)).catch(() => null);
    if (!rec) return;
    const used = await this.usedMedia(id);
    let mids = [];
    try { mids = (JSON.parse(rec.data).media || []).map(m => m.id); } catch (e) { /* ignora */ }
    for (const mid of mids) if (!used.has(mid)) await this.delFile(mid);
  },
  async duplicateProject(id) {
    const rec = await this.getProject(id);
    if (!rec) return null;
    const now = Date.now();
    const copy = Object.assign({}, rec, { id: U.uid('p'), name: rec.name + ' (cópia)', created: now, updated: now });
    try {
      const d = JSON.parse(copy.data);
      d.project.name = copy.name;
      copy.data = JSON.stringify(d);
    } catch (e) { /* mantém */ }
    await this.putProject(copy);
    return copy;
  },
  async renameProject(id, name) {
    const rec = await this.getProject(id);
    if (!rec) return;
    rec.name = name;
    try {
      const d = JSON.parse(rec.data);
      d.project.name = name;
      rec.data = JSON.stringify(d);
    } catch (e) { /* mantém */ }
    await this.putProject(rec);
  },
  async nextName() {
    const names = new Set((await this.listProjects()).map(r => r.name));
    let n = names.size + 1;
    while (names.has('Projeto ' + n)) n++;
    return 'Projeto ' + n;
  },
  /** Versão anterior guardava um projeto só: vira o primeiro rascunho */
  async migrateLegacy() {
    let raw = null;
    try { raw = await this._req('kv', 'readonly', os => os.get('project')); } catch (e) { raw = null; }
    if (!raw) return;
    try {
      const d = JSON.parse(raw);
      if ((d.media && d.media.length) || (d.text && d.text.length) || (d.effects && d.effects.length)) {
        const now = Date.now();
        const name = (d.project && d.project.name) || 'Meu vídeo';
        await this.putProject({ id: U.uid('p'), name, created: now, updated: now, duration: 0, aspect: (d.project && d.project.aspect) || '16:9', thumb: null, data: raw });
      }
    } catch (e) { console.warn('migração', e); }
    await this._req('kv', 'readwrite', os => os.delete('project')).catch(() => null);
  },

  /* ---------- Projeto aberto ---------- */
  /** Começa a salvar um projeto novo (ainda sem registro) ou um que acabou de ser aberto */
  begin(id, rec) {
    clearTimeout(this.timer);
    this.currentId = id;
    this._created = rec ? rec.created : Date.now();
    this._exists = !!rec;
    this._thumb = rec ? rec.thumb : null;
    this._thumbKey = '';
    this._pending = false;
    this.enabled = true;
    this.status('saved');
  },
  /** Para de salvar (antes de fechar o projeto) */
  end() {
    clearTimeout(this.timer);
    this.enabled = false;
    this.currentId = null;
    this._pending = false;
  },

  saveSoon() {
    if (!this.enabled || !this.currentId) return;
    this._pending = true;
    this.status('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 700);
  },
  /** Salva já o que estiver pendente (ao voltar para o início, fechar a janela…) */
  async flush() {
    clearTimeout(this.timer);
    if (this._pending) await this.save();
  },
  /** Miniatura do projeto: primeiro quadro do primeiro clipe (como a capa no CapCut) */
  makeThumb() {
    const s = Store.root;
    const first = Store.atRoot(() => Store.layout()[0]);
    let m = first ? (first.media.type === 'compound' ? Store.posterMedia(first.clip) : first.media) : null;
    if (!m || !Store.rt(m.id).thumbCanvas) m = s.media.find(x => x.type !== 'audio' && Store.rt(x.id).thumbCanvas) || null;
    if (!m) return this._thumb;
    const key = m.id + ':' + (first ? first.clip.in : 0);
    if (key === this._thumbKey && this._thumb) return this._thumb;
    const src = Store.rt(m.id).thumbCanvas;
    const w = 320, hh = Math.max(1, Math.round((w * src.height) / src.width));
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = hh;
    cv.getContext('2d').drawImage(src, 0, 0, w, hh);
    try { this._thumb = cv.toDataURL('image/jpeg', 0.72); this._thumbKey = key; } catch (e) { /* ignora */ }
    return this._thumb;
  },
  data() {
    const s = Store.root;   // o projeto inteiro, mesmo com um clipe composto aberto
    return JSON.stringify({ v: 3, project: s.project, media: s.media, video: s.video, overlay: s.overlay, text: s.text, audio: s.audio, effects: s.effects });
  },
  async save() {
    const id = this.currentId;
    if (!id || !this.db) return;
    this._pending = false;
    const s = Store.root;
    // um projeto novo e ainda vazio não vira rascunho
    if (!this._exists && !s.media.length && Store.atRoot(() => Store.isEmpty())) { this.status('saved'); return; }
    const rec = {
      id, name: s.project.name || 'Sem título', created: this._created || Date.now(), updated: Date.now(),
      duration: Store.atRoot(() => Store.duration()), aspect: s.project.aspect, thumb: this.makeThumb(), data: this.data(),
    };
    try {
      await this.putProject(rec);
      if (this.currentId === id) { this._exists = true; this.status('saved'); }
    } catch (e) {
      console.warn('save', e);
      this.status('error');
    }
  },
  status(st) {
    const el = $('#saveStatus');
    if (!el) return;
    el.className = 'save-status ' + st;
    const map = {
      saving: ['loader', 'Salvando…'],
      saved: ['check', 'Salvo nos rascunhos'],
      error: ['alert', 'Não foi possível salvar'],
      off: ['info', 'Salvamento automático indisponível'],
    };
    const [ic, txt] = map[st] || map.saved;
    el.replaceChildren(Icons.el(ic, 14), h('span', {}, txt));
    if (st === 'saving') el.firstChild.classList.add('spin');
  },

  /** Carrega um rascunho no editor (o editor já deve estar vazio) */
  async load(rec) {
    let data = null;
    try { data = JSON.parse(rec.data); } catch (e) { data = null; }
    if (!data) { U.toast('Este rascunho está danificado e não pôde ser aberto', 'error'); return false; }
    const close = U.toast(`Abrindo "${rec.name}"…`, 'loading', 0);
    const s = Store.root;
    Object.assign(s.project, data.project || {});
    const missing = [];
    for (const m of data.media || []) {
      // desktop: reabre direto do disco; senão: cópia guardada pelo app
      const src = m.path && Desktop.on ? { url: Desktop.url(m.path), size: m.size } : await this.getFile(m.id);
      if (!src) { missing.push(m.name); continue; }
      try {
        const meta = await Media.load(m.id, src, m.type, m.name);
        if (m.path) meta.path = m.path;
        if (m.sourceId) meta.sourceId = m.sourceId;
        s.media.push(meta);
      } catch (e) {
        console.warn('abrir mídia', m.name, e);
        missing.push(m.name);
      }
    }
    if (missing.length) {
      U.toast(`${missing.length} arquivo(s) não encontrado(s) — foram movidos ou apagados: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}`, 'error', 7000);
    }
    const has = id => s.media.some(m => m.id === id);
    // os clipes compostos guardam a própria linha do tempo (normalizada junto)
    Object.assign(s, Store.normalizeScope({ video: data.video, overlay: data.overlay, text: data.text, audio: data.audio, effects: data.effects }, has));
    Store.migrateLayers();
    Store.pruneComps(s);
    close();
    for (const m of s.media) Media.genFrames(m);
    return true;
  },

  /* ---------- Cópia em arquivo (.markedit): o projeto e as mídias num arquivo só ---------- */
  async packProject(id) {
    const rec = await this.getProject(id);
    if (!rec) return null;
    const data = JSON.parse(rec.data);
    const files = [], blobs = [];
    for (const m of data.media || []) {
      let b = await this.getFile(m.id);
      if (!b && m.path && Desktop.on) b = await fetch(Desktop.url(m.path)).then(r => r.blob()).catch(() => null);
      if (!b) continue;
      files.push({ id: m.id, size: b.size, type: b.type || '' });
      blobs.push(b);
    }
    const header = new TextEncoder().encode(JSON.stringify({
      format: 'markedit', v: 1, name: rec.name, created: rec.created, duration: rec.duration, aspect: rec.aspect, thumb: rec.thumb, data: rec.data, files,
    }));
    const len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, header.length, true);
    return { name: rec.name, blob: new Blob([new TextEncoder().encode('MKED'), len, header, ...blobs], { type: 'application/octet-stream' }) };
  },
  /** Abre um arquivo .markedit como um rascunho novo (as mídias ganham ids novos) */
  async unpackProject(file) {
    const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    if (new TextDecoder().decode(head.slice(0, 4)) !== 'MKED') throw new Error('não é um arquivo do MarkEdit');
    const n = new DataView(head.buffer).getUint32(4, true);
    const hd = JSON.parse(new TextDecoder().decode(await file.slice(8, 8 + n).arrayBuffer()));
    let data = hd.data;
    let off = 8 + n;
    for (const f of hd.files || []) {
      const nid = U.uid('m');
      await this.putFile(nid, file.slice(off, off + f.size, f.type));
      off += f.size;
      data = data.split(`"${f.id}"`).join(`"${nid}"`);
    }
    const now = Date.now();
    const rec = { id: U.uid('p'), name: hd.name || 'Projeto importado', created: now, updated: now, duration: hd.duration || 0, aspect: hd.aspect || '16:9', thumb: hd.thumb || null, data };
    await this.putProject(rec);
    return rec;
  },
};
