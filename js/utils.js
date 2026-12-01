'use strict';
/* Utilitários gerais */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/** Cria elementos DOM: h('div', {class:'x', onclick: fn}, filhos...) */
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  appendKids(el, kids);
  if (props) {
    for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') {
        if (typeof v === 'string') el.style.cssText = v;
        else Object.assign(el.style, v);
      } else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  return el;
}
function appendKids(el, kids) {
  for (const c of kids) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) appendKids(el, c);
    else el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
}

const U = {
  uid(p = 'id') {
    return p + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  },
  clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
  lerp: (a, b, t) => a + (b - a) * t,
  easeInOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  easeOut: t => 1 - Math.pow(1 - t, 3),
  bounceOut(x) {
    const n1 = 7.5625, d1 = 2.75;
    if (x < 1 / d1) return n1 * x * x;
    if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
    if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
    return n1 * (x -= 2.625 / d1) * x + 0.984375;
  },
  easeOutBack(t) {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  pad: n => String(n).padStart(2, '0'),

  /** 00:04.2 */
  fmt(t) {
    t = Math.max(0, t || 0) + 1e-6;
    const m = Math.floor(t / 60), s = Math.floor(t % 60), d = Math.floor((t * 10) % 10);
    return `${U.pad(m)}:${U.pad(s)}.${d}`;
  },
  /** 0:12 */
  fmtShort(t) {
    t = Math.max(0, Math.round(t || 0));
    return `${Math.floor(t / 60)}:${U.pad(t % 60)}`;
  },
  /** 0,8 s */
  fmtSec(v) {
    return (Math.round(v * 10) / 10).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' s';
  },
  fmtPct: v => Math.round(v * 100) + '%',
  fmtSize(b) {
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB';
    if (b < 1024 * 1024 * 1024) return (b / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB';
    return (b / 1024 / 1024 / 1024).toFixed(2).replace('.', ',') + ' GB';
  },
  clone: o => JSON.parse(JSON.stringify(o)),
  aspect(a) {
    const [w, hh] = String(a || '16:9').split(':').map(Number);
    return [w || 16, hh || 9];
  },
  hexA(hex, a = 1) {
    let x = String(hex || '#000000').replace('#', '');
    if (x.length === 3) x = x.split('').map(c => c + c).join('');
    const n = parseInt(x, 16) || 0;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  },
  debounce(fn, ms) {
    let t;
    return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  },
  rafThrottle(fn) {
    let q = false;
    return () => {
      if (q) return;
      q = true;
      requestAnimationFrame(() => { q = false; fn(); });
    };
  },
  paintRange(r) {
    const min = parseFloat(r.min) || 0, max = parseFloat(r.max), v = parseFloat(r.value);
    const span = (isNaN(max) ? 100 : max) - min || 1;
    r.style.setProperty('--p', U.clamp(((v - min) / span) * 100, 0, 100) + '%');
  },
  hydrateIcons(root = document) {
    for (const el of root.querySelectorAll('[data-icon]')) {
      if (el._iconDone) continue;
      el._iconDone = true;
      el.insertAdjacentHTML('afterbegin', Icons.svg(el.dataset.icon));
    }
  },
  toast(msg, type = 'info', ms = 2800) {
    const icon = { success: 'check', error: 'alert', info: 'info', loading: 'loader' }[type] || 'info';
    const ic = Icons.el(icon, 18);
    if (type === 'loading') ic.classList.add('spin');
    const el = h('div', { class: 'toast ' + type, role: 'status' }, ic, h('span', {}, msg));
    $('#toasts').append(el);
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      el.classList.add('out');
      setTimeout(() => el.remove(), 220);
    };
    if (ms) setTimeout(close, ms);
    return close;
  },
};

/* Janelas modais */
const Modal = {
  open(content, { closable = true, onClose, width } = {}) {
    const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' });
    if (width) box.style.width = `min(${width}px, calc(100vw - 40px))`;
    const back = h('div', { class: 'modal-backdrop' }, box);
    let closed = false;
    const api = {
      box,
      closable,
      set(c) { box.replaceChildren(...[c].flat(Infinity).filter(x => x != null && x !== false)); U.hydrateIcons(box); },
      close() {
        if (closed) return;
        closed = true;
        back.remove();
        document.removeEventListener('keydown', esc, true);
        if (onClose) onClose();
      },
    };
    const esc = e => {
      if (e.key === 'Escape') { e.stopPropagation(); if (api.closable) api.close(); }
    };
    document.addEventListener('keydown', esc, true);
    back.addEventListener('pointerdown', e => { if (e.target === back && api.closable) api.close(); });
    api.set(content);
    document.body.append(back);
    const f = box.querySelector('[autofocus]');
    if (f) setTimeout(() => f.focus(), 30);
    return api;
  },
  confirm({ title, message, ok = 'Confirmar', danger = false, icon = 'alert' }) {
    return new Promise(res => {
      let result = false;
      const m = Modal.open([
        h('div', { class: 'modal-icon' + (danger ? ' danger' : '') }, Icons.el(icon, 28)),
        h('h3', {}, title),
        h('p', { class: 'sub' }, message),
        h('div', { class: 'modal-actions' },
          h('button', { class: 'btn btn-outline', onclick: () => m.close() }, 'Cancelar'),
          h('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), autofocus: true, onclick: () => { result = true; m.close(); } }, ok)),
      ], { onClose: () => res(result), width: 440 });
    });
  },
};

/* Menu suspenso simples */
const Popover = {
  el: null,
  open(anchor, title, items) {
    this.close();
    const el = h('div', { class: 'popover' },
      title ? h('div', { class: 'popover-title' }, title) : null,
      items.map(it => h('button', {
        class: it.active ? 'active' : '',
        onclick: () => { this.close(); it.onClick(); },
      }, h('span', {}, it.label), it.active ? Icons.el('check', 16) : null)));
    document.body.append(el);
    const r = anchor.getBoundingClientRect();
    const top = r.top - el.offsetHeight - 8;
    el.style.left = Math.min(r.left, window.innerWidth - el.offsetWidth - 8) + 'px';
    el.style.top = (top > 8 ? top : r.bottom + 8) + 'px';
    this.el = el;
    setTimeout(() => {
      this._out = e => { if (this.el && !this.el.contains(e.target)) this.close(); };
      document.addEventListener('pointerdown', this._out);
    }, 0);
  },
  /** Menu no ponto do clique (botão direito) */
  openAt(x, y, title, items) {
    this.close();
    const el = h('div', { class: 'popover menu' },
      title ? h('div', { class: 'popover-title' }, title) : null,
      items.map(it => h('button', {
        class: (it.active ? 'active' : '') + (it.danger ? ' danger' : ''),
        onclick: () => { this.close(); it.onClick(); },
      }, h('span', { class: 'pm-left' }, it.icon ? Icons.el(it.icon, 15) : null, h('span', {}, it.label)), it.key ? h('kbd', {}, it.key) : null)));
    document.body.append(el);
    el.style.left = Math.min(x, window.innerWidth - el.offsetWidth - 6) + 'px';
    el.style.top = Math.min(y, window.innerHeight - el.offsetHeight - 6) + 'px';
    this.el = el;
    setTimeout(() => {
      this._out = e => { if (this.el && !this.el.contains(e.target)) this.close(); };
      document.addEventListener('pointerdown', this._out);
    }, 0);
  },
  close() {
    if (this.el) this.el.remove();
    this.el = null;
    if (this._out) document.removeEventListener('pointerdown', this._out);
    this._out = null;
  },
};

// Mantém a "trilha preenchida" dos sliders sincronizada
document.addEventListener('input', e => {
  if (e.target && e.target.type === 'range') U.paintRange(e.target);
}, true);
