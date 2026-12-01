'use strict';
/* Importação de mídia: metadados, miniaturas, quadros da linha do tempo e forma de onda */

const Media = {
  typeOf(file) {
    const t = file.type || '';
    if (t.startsWith('video/')) return 'video';
    if (t.startsWith('image/')) return 'image';
    if (t.startsWith('audio/')) return 'audio';
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (['mp4', 'webm', 'mov', 'm4v', 'mkv', 'ogv', 'avi'].includes(ext)) return 'video';
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif'].includes(ext)) return 'image';
    if (['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'weba'].includes(ext)) return 'audio';
    return null;
  },

  /**
   * Importa arquivos para a biblioteca.
   * opts.timeline: também adiciona à linha do tempo (opts.index / opts.time)
   */
  async importFiles(fileList, opts = {}) {
    const files = [...fileList];
    if (!files.length) return [];
    const autoAdd = opts.timeline || Store.isEmpty();
    const close = U.toast(files.length > 1 ? `Importando ${files.length} arquivos…` : `Importando "${files[0].name}"…`, 'loading', 0);
    const added = [];
    let index = opts.index;
    for (const f of files) {
      const type = this.typeOf(f);
      if (!type) { U.toast(`"${f.name}" não é um arquivo de vídeo, imagem ou áudio`, 'error', 4000); continue; }
      const id = U.uid('m');
      try {
        const meta = await this.load(id, f, type, f.name);
        const path = Desktop.pathOf(f);
        if (path) meta.path = path; // desktop: o arquivo é lido direto do disco, sem cópia
        Store.state.media.push(meta);
        added.push(meta);
        if (!path) Persist.putFile(id, f);
        Store.changed('media');
        this.genFrames(meta);
        if (autoAdd) {
          if (meta.type === 'audio') Store.addAudioClip(meta, opts.time != null ? opts.time : 0);
          else if (opts.overlay) Store.addOverlay(meta, opts.time || 0, opts.layer);
          else {
            Store.addVideoClip(meta, index);
            if (index != null) index++;
          }
        }
      } catch (err) {
        console.warn(err);
        U.toast(`Não foi possível abrir "${f.name}". O formato não é suportado pelo navegador.`, 'error', 5000);
      }
    }
    close();
    if (added.length) {
      const n = added.length;
      U.toast(autoAdd ? `${n} ${n > 1 ? 'itens adicionados' : 'item adicionado'} à linha do tempo` : `${n} ${n > 1 ? 'arquivos importados' : 'arquivo importado'} — arraste para a linha do tempo`, 'success');
      if (autoAdd) Timeline.zoomFit();
    }
    return added;
  },

  /** Carrega um arquivo e prepara os dados de execução. Retorna os metadados. */
  async load(id, src, type, name) {
    const isBlob = src instanceof Blob;
    const blob = src;
    const url = isBlob ? URL.createObjectURL(src) : src.url;
    const rt = Store.rt(id);
    rt.url = url;
    const meta = { id, name: name || 'arquivo', type, duration: 0, width: 0, height: 0, size: src.size || 0 };
    try {
      if (type === 'image') {
        const img = new Image();
        if (Desktop.isMediaUrl(url)) img.crossOrigin = 'anonymous';
        img.src = url;
        await img.decode();
        meta.width = img.naturalWidth || 1280;
        meta.height = img.naturalHeight || 720;
        rt.img = img;
        rt.thumbCanvas = this.thumbCanvas(img, meta.width, meta.height, 320);
        rt.thumbUrl = await this.canvasUrl(rt.thumbCanvas);
        rt.frames = [{ t: 0, url: rt.thumbUrl }];
      } else if (type === 'video') {
        const v = await this.loadEl('video', url);
        if (!v.videoWidth) {
          // arquivo só de áudio (ex.: .mp4 com apenas som)
          meta.type = 'audio';
          meta.duration = v.duration;
          v.removeAttribute('src'); v.load();
          this.genPeaks(id, blob);
        } else {
          meta.duration = v.duration;
          meta.width = v.videoWidth;
          meta.height = v.videoHeight;
          await this.seekTo(v, Math.min(meta.duration * 0.1, 1));
          rt.thumbCanvas = this.thumbCanvas(v, meta.width, meta.height, 320);
          rt.thumbUrl = await this.canvasUrl(rt.thumbCanvas);
          rt.frames = [{ t: v.currentTime, url: rt.thumbUrl }];
          rt._probe = v;
        }
      } else {
        const a = await this.loadEl('audio', url);
        meta.duration = a.duration;
        a.removeAttribute('src'); a.load();
        this.genPeaks(id, blob);
      }
    } catch (e) {
      if (isBlob) URL.revokeObjectURL(url);
      delete Store.runtime[id];
      throw e;
    }
    if (meta.type !== 'image' && !(meta.duration > 0)) throw new Error('duração inválida');
    return meta;
  },

  loadEl(kind, url) {
    return new Promise((res, rej) => {
      const el = document.createElement(kind);
      el.preload = 'auto';
      el.muted = true;
      el.playsInline = true;
      if (Desktop.isMediaUrl(url)) el.crossOrigin = 'anonymous';
      const to = setTimeout(() => rej(new Error('tempo esgotado')), 25000);
      el.onloadedmetadata = async () => {
        if (!isFinite(el.duration)) {
          // WebM gravado pelo navegador às vezes não informa a duração
          await new Promise(r => {
            const done = () => { el.removeEventListener('durationchange', chk); r(); };
            const chk = () => { if (isFinite(el.duration)) done(); };
            el.addEventListener('durationchange', chk);
            el.currentTime = 1e7;
            setTimeout(done, 4000);
          });
          el.currentTime = 0;
        }
        if (kind === 'video' && el.videoWidth > 0 && el.readyState < 2) {
          await new Promise(r => { el.addEventListener('loadeddata', r, { once: true }); setTimeout(r, 5000); });
        }
        clearTimeout(to);
        res(el);
      };
      el.onerror = () => { clearTimeout(to); rej(el.error || new Error('erro ao carregar')); };
      el.src = url;
    });
  },

  seekTo(v, t) {
    return new Promise(r => {
      let to;
      const done = () => { v.removeEventListener('seeked', done); clearTimeout(to); r(); };
      to = setTimeout(done, 4000);
      v.addEventListener('seeked', done);
      v.currentTime = Math.max(0, t);
    });
  },

  thumbCanvas(src, w, hgt, maxW = 240) {
    const s = Math.min(1, maxW / (w || 1), (maxW * 0.75) / (hgt || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * s));
    c.height = Math.max(1, Math.round(hgt * s));
    const x = c.getContext('2d');
    try { x.drawImage(src, 0, 0, c.width, c.height); } catch (e) { /* ignora */ }
    return c;
  },

  canvasUrl(c) {
    return new Promise(r => {
      try {
        c.toBlob(b => r(b ? URL.createObjectURL(b) : c.toDataURL('image/jpeg', 0.8)), 'image/jpeg', 0.82);
      } catch (e) { r(''); }
    });
  },

  /** Gera os quadros usados na faixa de vídeo da linha do tempo (em segundo plano). */
  async genFrames(meta) {
    if (meta.type !== 'video') return;
    const rt = Store.rt(meta.id);
    const v = rt._probe;
    if (!v || rt._framing) return;
    rt._framing = true;
    const d = meta.duration;
    const n = U.clamp(Math.ceil(d / 1.5), 4, 48);
    const frames = [];
    for (let i = 0; i < n; i++) {
      if (!Store.runtime[meta.id]) return; // mídia removida
      const t = ((i + 0.5) * d) / n;
      await this.seekTo(v, t);
      const c = this.thumbCanvas(v, meta.width, meta.height, 160);
      frames.push({ t, url: await this.canvasUrl(c) });
      if (i % 6 === 5) { rt.frames = frames.slice(); Store.changed('frames'); }
    }
    rt.frames = frames;
    rt._probe = null;
    rt._framing = false;
    v.removeAttribute('src');
    v.load();
    Store.changed('frames');
  },

  /** Áudio já extraído deste vídeo (ou extrai agora) */
  async audioFor(m) {
    const done = Store.state.media.find(x => x.sourceId === m.id && x.type === 'audio');
    return done || this.extractAudioFile(m);
  },

  /** Extrai a trilha de som de um vídeo para um arquivo WAV na biblioteca */
  async extractAudioFile(m) {
    if (!m || m.type !== 'video') return null;
    const close = U.toast(`Extraindo o áudio de "${m.name}"…`, 'loading', 0);
    try {
      const blob = await (await Persist.getFile(m.id) || fetch(Store.rt(m.id).url).then(r => r.blob()));
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const ac = new OAC(2, 44100, 44100);
      let audio;
      try { audio = await ac.decodeAudioData(await blob.arrayBuffer()); } catch (e) { throw new Error('sem-audio'); }
      if (!audio || !audio.length) throw new Error('sem-audio');
      const wav = this.encodeWav(audio);
      const name = m.name.replace(/\.[^.]+$/, '') + ' (áudio).wav';
      const file = new File([wav], name, { type: 'audio/wav' });
      const id = U.uid('m');
      const meta = await this.load(id, file, 'audio', name);
      meta.sourceId = m.id;
      Store.state.media.push(meta);
      Persist.putFile(id, file);
      Store.changed('media');
      close();
      U.toast(`"${name}" está na biblioteca (painel Áudio)`, 'success', 3500);
      return meta;
    } catch (e) {
      close();
      console.warn('extrair áudio', e);
      U.toast(e.message === 'sem-audio' ? 'Este vídeo não tem som para extrair' : 'Não foi possível extrair o áudio deste vídeo', 'error', 4500);
      return null;
    }
  },

  /** PCM 16 bits, até 2 canais */
  encodeWav(audio) {
    const ch = Math.min(2, audio.numberOfChannels), sr = audio.sampleRate, n = audio.length;
    const buf = new ArrayBuffer(44 + n * ch * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * ch * 2, true);
    const data = [];
    for (let c = 0; c < ch; c++) data.push(audio.getChannelData(c));
    let o = 44;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < ch; c++) {
        const s = Math.max(-1, Math.min(1, data[c][i]));
        v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        o += 2;
      }
    }
    return new Blob([buf], { type: 'audio/wav' });
  },

  /** Salva o arquivo de uma mídia na pasta Downloads */
  async download(m) {
    const blob = await Persist.getFile(m.id) || await fetch(Store.rt(m.id).url).then(r => r.blob()).catch(() => null);
    if (!blob) { U.toast('Arquivo indisponível', 'error'); return; }
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: m.name, style: 'display:none' });
    document.body.append(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2000);
    U.toast(`Baixando "${m.name}"`, 'success');
  },

  /** Calcula a forma de onda (50 picos por segundo). */
  async genPeaks(id, blob) {
    try {
      const buf = blob instanceof Blob ? await blob.arrayBuffer() : await (await fetch(blob.url)).arrayBuffer();
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC) return;
      const ac = new OAC(1, 44100, 44100);
      const audio = await ac.decodeAudioData(buf);
      const chans = [];
      for (let i = 0; i < Math.min(2, audio.numberOfChannels); i++) chans.push(audio.getChannelData(i));
      const per = Math.max(1, Math.floor(audio.sampleRate / 50));
      const len = chans[0].length;
      const n = Math.ceil(len / per);
      const peaks = new Float32Array(n);
      let max = 0;
      for (let i = 0; i < n; i++) {
        let mx = 0;
        const s = i * per, e = Math.min(len, s + per);
        for (const ch of chans) {
          for (let j = s; j < e; j += 3) {
            const v = ch[j] < 0 ? -ch[j] : ch[j];
            if (v > mx) mx = v;
          }
        }
        peaks[i] = mx;
        if (mx > max) max = mx;
      }
      if (max > 0) for (let i = 0; i < n; i++) peaks[i] /= max;
      // energia (RMS) a 100 quadros/s — usada na detecção de batidas
      const hop = Math.max(1, Math.floor(audio.sampleRate / Beats.RATE));
      const ne = Math.ceil(len / hop);
      const energy = new Float32Array(ne);
      for (let i = 0; i < ne; i++) {
        let s = 0, cnt = 0;
        const a = i * hop, b = Math.min(len, a + hop);
        for (const ch of chans) for (let j = a; j < b; j += 2) { s += ch[j] * ch[j]; cnt++; }
        energy[i] = cnt ? Math.sqrt(s / cnt) : 0;
      }
      if (!Store.runtime[id]) return;
      Store.rt(id).peaks = peaks;
      Store.rt(id).energy = energy;
      Store.rt(id).beats = null;
      Store.changed('frames');
    } catch (e) {
      console.warn('forma de onda indisponível', e);
    }
  },
};
