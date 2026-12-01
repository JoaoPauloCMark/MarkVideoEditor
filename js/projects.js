'use strict';
/* Tela inicial (como a do CapCut): criar projeto e abrir, renomear, duplicar, salvar cópia ou excluir rascunhos */

const Home = {
  open: false,
  query: '',
  sort: 'updated',

  init() {
    this.el = $('#home');
    this.grid = $('#homeGrid');
    $('#homeCreate').addEventListener('click', () => App.createProject());
    $('#homeImport').addEventListener('click', () => $('#homeFile').click());
    $('#homeFile').addEventListener('change', e => {
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (f) this.importFile(f);
    });
    $('#homeSearch').addEventListener('input', e => { this.query = e.target.value.trim().toLowerCase(); this.render(); });
    const so = $('#homeSort');
    try { so.value = localStorage.getItem('markedit-sort') || 'updated'; } catch (e) { /* ignora */ }
    this.sort = so.value;
    so.addEventListener('change', () => {
      this.sort = so.value;
      try { localStorage.setItem('markedit-sort', so.value); } catch (e) { /* ignora */ }
      this.render();
    });
    $('#homeTheme').addEventListener('click', () => App.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
  },

  async show() {
    document.body.classList.add('at-home');
    this.open = true;
    document.title = 'MarkEdit · Editor de Vídeo';
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    await this.refresh();
  },
  hide() {
    document.body.classList.remove('at-home');
    this.open = false;
  },
  async refresh() {
    this.list = await Persist.listProjects();
    this.render();
  },

  render() {
    const all = this.list || [];
    let items = all.filter(r => !this.query || (r.name || '').toLowerCase().includes(this.query));
    const by = {
      updated: (a, b) => b.updated - a.updated,
      created: (a, b) => b.created - a.created,
      name: (a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { numeric: true }),
    }[this.sort] || ((a, b) => b.updated - a.updated);
    items = items.sort(by);
    $('#homeCount').textContent = all.length ? String(all.length) : '';
    if (!all.length) {
      this.grid.replaceChildren(h('div', { class: 'home-empty' },
        Icons.el('film', 36),
        h('strong', {}, 'Nenhum projeto ainda'),
        h('span', {}, 'Clique em "Criar projeto" ou arraste vídeos e fotos para esta janela. Tudo o que você editar fica salvo aqui como rascunho.')));
      return;
    }
    if (!items.length) {
      this.grid.replaceChildren(h('div', { class: 'home-empty' }, Icons.el('search', 30), h('span', {}, `Nenhum projeto com "${this.query}"`)));
      return;
    }
    this.grid.replaceChildren(...items.map(r => this.card(r)));
  },

  card(r) {
    const [aw, ah] = U.aspect(r.aspect);
    const thumb = r.thumb
      ? h('img', { src: r.thumb, alt: '', draggable: 'false', class: aw / ah < 1 ? 'portrait' : '' })
      : h('div', { class: 'proj-ph' }, Icons.el('film', 26));
    const menuBtn = h('button', { class: 'proj-more', title: 'Mais opções', 'aria-label': 'Mais opções' }, Icons.el('moreH', 16));
    const el = h('div', { class: 'proj-card', 'data-id': r.id, tabindex: '0', title: `Abrir "${r.name}"` },
      h('div', { class: 'proj-thumb' }, thumb,
        h('span', { class: 'proj-dur' }, U.fmtShort(r.duration || 0)),
        h('span', { class: 'proj-aspect' }, r.aspect || '16:9'),
        menuBtn),
      h('div', { class: 'proj-name' }, r.name || 'Sem título'),
      h('div', { class: 'proj-meta' }, 'Editado ' + this.ago(r.updated)));
    el.addEventListener('click', e => { if (!menuBtn.contains(e.target)) App.openProject(r.id); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter') App.openProject(r.id); });
    menuBtn.addEventListener('click', e => { e.stopPropagation(); const b = menuBtn.getBoundingClientRect(); this.menu(r, b.left, b.bottom + 4); });
    el.addEventListener('contextmenu', e => { e.preventDefault(); this.menu(r, e.clientX, e.clientY); });
    return el;
  },
  menu(r, x, y) {
    Popover.openAt(x, y, null, [
      { label: 'Abrir', icon: 'folderOpen', onClick: () => App.openProject(r.id) },
      { label: 'Renomear', icon: 'edit', onClick: () => this.rename(r) },
      { label: 'Duplicar', icon: 'copy', onClick: () => this.duplicate(r) },
      { label: 'Salvar cópia em arquivo…', icon: 'save', onClick: () => this.saveCopy(r.id) },
      { label: 'Excluir', icon: 'trash', danger: true, onClick: () => this.remove(r) },
    ]);
  },

  ago(ts) {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return 'agora';
    if (s < 3600) return `há ${Math.floor(s / 60)} min`;
    if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
    if (s < 172800) return 'ontem';
    return 'em ' + new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
  },

  rename(r) {
    const input = h('input', { class: 'text-field', value: r.name || '', maxlength: '60', autofocus: true, spellcheck: 'false' });
    const ok = async () => {
      const v = input.value.trim();
      m.close();
      if (!v || v === r.name) return;
      await Persist.renameProject(r.id, v);
      await this.refresh();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
    const m = Modal.open([
      h('h3', {}, 'Renomear projeto'),
      input,
      h('div', { class: 'modal-actions' },
        h('button', { class: 'btn btn-outline', onclick: () => m.close() }, 'Cancelar'),
        h('button', { class: 'btn btn-primary', onclick: ok }, 'Salvar')),
    ], { width: 420 });
    setTimeout(() => input.select(), 40);
  },
  async duplicate(r) {
    await Persist.duplicateProject(r.id);
    await this.refresh();
    U.toast(`"${r.name}" duplicado`, 'success');
  },
  async remove(r) {
    const ok = await Modal.confirm({
      title: `Excluir "${r.name}"?`,
      message: 'O rascunho e as mídias que só ele usa serão apagados do app. Os arquivos originais no seu computador não são afetados. Isso não pode ser desfeito.',
      ok: 'Excluir', danger: true, icon: 'trash',
    });
    if (!ok) return;
    await Persist.deleteProject(r.id);
    await this.refresh();
    U.toast('Projeto excluído', 'success');
  },

  /** Salva o projeto e as mídias num arquivo .markedit, na pasta que a pessoa escolher */
  async saveCopy(id) {
    if (Persist.currentId === id) await Persist.flush();
    const close = U.toast('Preparando a cópia…', 'loading', 0);
    let pack = null;
    try { pack = await Persist.packProject(id); } catch (e) { console.warn(e); }
    close();
    if (!pack) { U.toast('Não foi possível criar a cópia. Abra o projeto e edite algo para ele ser salvo.', 'error', 5000); return; }
    const fname = (pack.name || 'projeto').replace(/[\\/:*?"<>|]+/g, '-') + '.markedit';
    if (window.showSaveFilePicker) {
      try {
        const handle = await window.showSaveFilePicker({ suggestedName: fname, types: [{ description: 'Projeto do MarkEdit', accept: { 'application/octet-stream': ['.markedit'] } }] });
        const w = await handle.createWritable();
        await w.write(pack.blob);
        await w.close();
        U.toast(`Cópia salva: ${handle.name} (${U.fmtSize(pack.blob.size)})`, 'success', 4000);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        console.warn('showSaveFilePicker', e);
      }
    }
    const url = URL.createObjectURL(pack.blob);
    const a = h('a', { href: url, download: fname });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    U.toast(`Cópia salva na pasta Downloads: ${fname}`, 'success', 4000);
  },
  async importFile(file) {
    const close = U.toast(`Abrindo "${file.name}"…`, 'loading', 0);
    try {
      const rec = await Persist.unpackProject(file);
      close();
      await this.refresh();
      U.toast(`"${rec.name}" adicionado aos seus projetos`, 'success');
    } catch (e) {
      close();
      console.warn(e);
      U.toast('Esse arquivo não é uma cópia de projeto do MarkEdit (.markedit)', 'error', 5000);
    }
  },
};
