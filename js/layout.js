'use strict';
/* Painéis redimensionáveis: arraste as divisórias; os tamanhos ficam salvos */

const Layout = {
  KEY: 'markedit-layout',
  s: null,

  defaults() {
    return { left: 280, right: 310, tl: Math.round(window.innerHeight * 0.42), collapsed: false };
  },

  init() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(this.KEY) || '{}'); } catch (e) { saved = {}; }
    this.s = Object.assign(this.defaults(), saved);
    this.apply();
    for (const sp of $$('.splitter')) this.bind(sp);
    $('#layoutBtn').addEventListener('click', () => {
      this.s = this.defaults();
      this.apply();
      this.save();
      U.toast('Tamanho dos painéis restaurado', 'success', 1600);
    });
    window.addEventListener('resize', U.rafThrottle(() => this.apply()));
  },

  limits() {
    const W = window.innerWidth, H = window.innerHeight;
    return {
      left: [200, Math.max(200, Math.min(600, W * 0.4))],
      right: [250, Math.max(250, Math.min(600, W * 0.4))],
      tl: [230, Math.max(230, H - 44 - 190)],
    };
  },

  apply() {
    const L = this.limits(), s = this.s, r = document.documentElement.style;
    s.left = Math.round(U.clamp(s.left, ...L.left));
    s.right = Math.round(U.clamp(s.right, ...L.right));
    s.tl = Math.round(U.clamp(s.tl, ...L.tl));
    r.setProperty('--left-w', s.left + 'px');
    r.setProperty('--right-w', s.right + 'px');
    r.setProperty('--tl-h', s.tl + 'px');
    $('#workspace').classList.toggle('panel-collapsed', !!s.collapsed);
  },

  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.s)); } catch (e) { /* ignora */ }
  },

  bind(sp) {
    const which = sp.dataset.split;
    sp.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      try { sp.setPointerCapture(e.pointerId); } catch (err) { /* ignora */ }
      sp.classList.add('dragging');
      document.body.classList.add('resizing', which === 'timeline' ? 'resizing-h' : 'resizing-v');
      const x0 = e.clientX, y0 = e.clientY, start = Object.assign({}, this.s);
      const mv = ev => {
        if (which === 'left') this.s.left = start.left + (ev.clientX - x0);
        else if (which === 'right') this.s.right = start.right - (ev.clientX - x0);
        else this.s.tl = start.tl - (ev.clientY - y0);
        this.apply();
      };
      const up = () => {
        sp.removeEventListener('pointermove', mv);
        sp.removeEventListener('pointerup', up);
        sp.removeEventListener('pointercancel', up);
        sp.classList.remove('dragging');
        document.body.classList.remove('resizing', 'resizing-h', 'resizing-v');
        this.save();
      };
      sp.addEventListener('pointermove', mv);
      sp.addEventListener('pointerup', up);
      sp.addEventListener('pointercancel', up);
    });
    sp.addEventListener('dblclick', () => {
      const d = this.defaults();
      if (which === 'left') this.s.left = d.left;
      else if (which === 'right') this.s.right = d.right;
      else this.s.tl = d.tl;
      this.apply();
      this.save();
    });
  },

  /** Recolhe/mostra o painel esquerdo (clicar de novo no item ativo da barra lateral) */
  toggleLeft(force) {
    this.s.collapsed = force != null ? !!force : !this.s.collapsed;
    this.apply();
    this.save();
  },
};
