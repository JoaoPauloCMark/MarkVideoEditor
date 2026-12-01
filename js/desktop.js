'use strict';
/*
 * Integração com o app de desktop (Electron, pasta electron/).
 * No desktop os arquivos são lidos direto do disco pelo endereço media:// — nada é copiado
 * para o armazenamento interno, o que deixa o app leve mesmo com vídeos grandes.
 * No navegador, Desktop.on é false e tudo funciona como antes.
 */
const Desktop = {
  api: window.markedit || null,
  get on() { return !!this.api; },
  pathOf(file) {
    if (!this.api || !file) return null;
    try { return this.api.pathForFile(file) || null; } catch (e) { return null; }
  },
  url(path) { return 'media://local/' + encodeURIComponent(path); },
  isMediaUrl(u) { return typeof u === 'string' && u.startsWith('media:'); },
};
