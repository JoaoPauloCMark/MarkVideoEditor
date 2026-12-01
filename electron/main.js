'use strict';
/*
 * MarkEdit — app de desktop (Electron).
 * - Abre o editor numa janela própria (sem barra de navegador), com aceleração de GPU.
 * - Serve os arquivos de mídia direto do disco pelo endereço media:// (com suporte a Range),
 *   então vídeos grandes não são copiados para dentro do app.
 * - Exportação: abre a janela "Salvar como".
 */
const { app, BrowserWindow, protocol, session, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { Readable } = require('stream');

const ROOT = path.join(__dirname, '..');
const SMOKE = process.argv.find(a => a.startsWith('--smoke-test='));

// Somente tipos de mídia podem ser lidos pelo endereço media://
const MIME = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska',
  '.ogv': 'video/ogg', '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg',
  '.opus': 'audio/ogg', '.flac': 'audio/flac', '.weba': 'audio/webm',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp',
  '.bmp': 'image/bmp', '.svg': 'image/svg+xml', '.avif': 'image/avif',
};

protocol.registerSchemesAsPrivileged([{
  scheme: 'media',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true },
}]);

// Desempenho: GPU ligada, sem pausar a página em segundo plano (a exportação continua minimizada)
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('enable-gpu-rasterization');

function serveMedia(request) {
  let file;
  try { file = decodeURIComponent(new URL(request.url).pathname.replace(/^\/+/, '')); } catch (e) { return new Response('bad request', { status: 400 }); }
  const type = MIME[path.extname(file).toLowerCase()];
  if (!type) return new Response('forbidden', { status: 403 });
  let stat;
  try { stat = fs.statSync(file); } catch (e) { return new Response('not found', { status: 404 }); }
  if (!stat.isFile()) return new Response('not found', { status: 404 });
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-cache' };
  const range = request.headers.get('range');
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = 0, end = stat.size - 1;
    if (m) {
      if (m[1]) { start = parseInt(m[1], 10); if (m[2]) end = parseInt(m[2], 10); }
      else if (m[2]) start = Math.max(0, stat.size - parseInt(m[2], 10));
    }
    end = Math.min(end, stat.size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
    headers['Content-Length'] = String(end - start + 1);
    return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: 206, headers });
  }
  headers['Content-Length'] = String(stat.size);
  return new Response(Readable.toWeb(fs.createReadStream(file)), { status: 200, headers });
}

/* ---------- Tamanho e posição da janela ---------- */
const STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE(), 'utf8')); } catch (e) { return { width: 1440, height: 900, max: true }; }
}
function saveState(win) {
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(STATE_FILE(), JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, max: win.isMaximized() }));
  } catch (e) { /* ignora */ }
}

function createWindow() {
  const st = SMOKE ? { x: -3000, y: -3000, width: 1600, height: 900, max: false } : loadState();
  const win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1440, height: st.height || 900,
    minWidth: 1024, minHeight: 640,
    title: 'MarkEdit',
    icon: path.join(ROOT, 'build', 'icon.png'),
    backgroundColor: '#e9edf3',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(ROOT, 'index.html'));
  win.once('ready-to-show', () => {
    if (st.max) win.maximize();
    if (SMOKE) win.showInactive(); else win.show();
  });
  win.on('close', () => saveState(win));

  // Nada de navegar para fora do app; links externos abrem no navegador padrão
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => { if (url !== win.webContents.getURL()) e.preventDefault(); });
  // F12 abre as ferramentas de diagnóstico; Ctrl+R recarrega
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') win.webContents.toggleDevTools();
    else if (input.control && input.key.toLowerCase() === 'r') win.webContents.reload();
  });
  if (SMOKE) runSmokeTest(win, SMOKE.split('=')[1]);
  return win;
}

/** Autoteste: carrega o app, verifica GPU/efeitos e o acesso a arquivos pelo media://, salva captura e sai */
function runSmokeTest(win, outDir) {
  const mediaArg = process.argv.find(a => a.startsWith('--smoke-media='));
  const mediaPath = mediaArg ? mediaArg.slice('--smoke-media='.length) : '';
  fs.mkdirSync(outDir, { recursive: true });
  const log = m => fs.appendFileSync(path.join(outDir, 'log.txt'), `${new Date().toISOString()} ${m}\n`);
  log('iniciando');
  win.webContents.on('console-message', (e, level, message) => { if (level >= 2) log('console: ' + message); });
  win.webContents.on('render-process-gone', (e, d) => log('renderer caiu: ' + JSON.stringify(d)));
  win.webContents.once('did-finish-load', async () => {
    log('página carregada');
    const result = { ok: false };
    try {
      await new Promise(r => setTimeout(r, 1500));
      result.page = await win.webContents.executeJavaScript(`({
        app: typeof App === 'object', desktop: Desktop.on, fx: FX.init(), chroma: Chroma.init(),
        mediaRecorder: typeof MediaRecorder === 'function', mp4: Exporter.formats().map(f => f.id),
        gpu: (() => { const gl = document.createElement('canvas').getContext('webgl'); const d = gl && gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/d'; })()
      })`);
      log('verificações da página ok');
      if (mediaPath) {
        result.media = await win.webContents.executeJavaScript(`(async () => {
          const url = Desktop.url(${JSON.stringify(mediaPath)});
          const r = await fetch(url, { headers: { Range: 'bytes=0-99' } });
          const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.src = url;
          await new Promise((res, rej) => { v.onloadeddata = res; v.onerror = () => rej(new Error('erro ao carregar vídeo')); setTimeout(res, 8000); });
          v.currentTime = Math.min(1, v.duration / 2);
          await new Promise(res => { v.onseeked = res; setTimeout(res, 4000); });
          const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 36);
          let readable = true; try { x.getImageData(0, 0, 1, 1); } catch (e) { readable = false; }
          return { rangeStatus: r.status, rangeBytes: (await r.arrayBuffer()).byteLength, duration: v.duration, width: v.videoWidth, seeked: v.currentTime, canvasReadable: readable };
        })()`);
        log('media:// ok');
        // importa de verdade pelo caminho do arquivo (como faz a restauração do projeto)
        result.import = await win.webContents.executeJavaScript(`(async () => {
          const meta = await Media.load('smoke', { url: Desktop.url(${JSON.stringify(mediaPath)}), size: 0 }, 'video', 'teste.mp4');
          Store.state.media.push(meta); Store.addVideoClip(meta); Engine.seek(1);
          await new Promise(r => setTimeout(r, 1500));
          return { type: meta.type, w: meta.width, h: meta.height, thumb: !!Store.rt('smoke').thumbUrl };
        })()`);
      }
      log('capturando');
      const img = await win.webContents.capturePage();
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'electron.png'), img.toPNG());
      result.ok = true;
    } catch (e) {
      result.error = String(e && e.stack || e);
    }
    fs.writeFileSync(path.join(outDir, 'electron-smoke.json'), JSON.stringify(result, null, 2));
    app.exit(0);
  });
}

if (!SMOKE && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const w = BrowserWindow.getAllWindows()[0];
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(() => {
    protocol.handle('media', serveMedia);
    // Exportação/baixar: pergunta onde salvar (vídeos vão para a pasta Vídeos por padrão)
    session.defaultSession.on('will-download', (e, item) => {
      const isVideo = /^video\//.test(item.getMimeType() || '');
      item.setSaveDialogOptions({
        title: isVideo ? 'Salvar vídeo exportado' : 'Salvar arquivo',
        defaultPath: path.join(app.getPath(isVideo ? 'videos' : 'downloads'), item.getFilename()),
      });
    });
    session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => cb(permission === 'fullscreen' || permission === 'clipboard-sanitized-write'));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
