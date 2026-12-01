'use strict';
// Ponte mínima e segura entre a janela e o sistema: só expõe o caminho de arquivos escolhidos/arrastados pelo usuário.
const { contextBridge, webUtils } = require('electron');

contextBridge.exposeInMainWorld('markedit', {
  desktop: true,
  platform: process.platform,
  pathForFile(file) {
    try { return webUtils.getPathForFile(file) || ''; } catch (e) { return ''; }
  },
});
