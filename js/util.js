/* OM Study — общие утилиты (без зависимостей) */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});

  /* ---------- DOM ---------- */
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'html') el.innerHTML = v; // только для доверенных/санитизированных строк
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    appendChildren(el, children);
    return el;
  }
  function appendChildren(el, children) {
    for (const c of children) {
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) appendChildren(el, c);
      else if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    }
  }
  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }
  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* ---------- безопасный мини-markdown ---------- */
  function inline(s) {
    let t = esc(s);
    t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
    t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*(?!\*)/g, '$1<em>$2</em>');
    return t;
  }
  function richHtml(text) {
    if (text === null || text === undefined) return '';
    const lines = String(text).split(/\r?\n/);
    const out = [];
    let list = null;
    const flush = () => {
      if (list) {
        out.push('</' + list + '>');
        list = null;
      }
    };
    for (const line of lines) {
      const ul = /^\s*[-•]\s+(.*)$/.exec(line);
      const ol = /^\s*(\d+)[.)]\s+(.*)$/.exec(line);
      if (ul) {
        if (list !== 'ul') { flush(); out.push('<ul>'); list = 'ul'; }
        out.push('<li>' + inline(ul[1]) + '</li>');
      } else if (ol) {
        if (list !== 'ol') { flush(); out.push('<ol>'); list = 'ol'; }
        out.push('<li>' + inline(ol[2]) + '</li>');
      } else if (!line.trim()) {
        flush();
      } else {
        flush();
        out.push('<p>' + inline(line) + '</p>');
      }
    }
    flush();
    return out.join('');
  }
  function rich(text, cls) {
    return h('div', { class: 'rich' + (cls ? ' ' + cls : ''), html: richHtml(text) });
  }
  function richInline(text) {
    return h('span', { class: 'rich-inline', html: inline(text) });
  }

  /* ---------- безопасный SVG ---------- */
  const SVG_BAD_TAGS = ['script', 'foreignobject', 'iframe', 'object', 'embed', 'style', 'link', 'image', 'a', 'use'];
  function sanitizeSvg(str) {
    try {
      const doc = new DOMParser().parseFromString(String(str), 'image/svg+xml');
      const root = doc.documentElement;
      if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.getElementsByTagName('parsererror').length) return null;
      const walk = (node) => {
        for (const child of Array.from(node.childNodes)) {
          if (child.nodeType === 1) {
            if (SVG_BAD_TAGS.includes(child.localName.toLowerCase())) { node.removeChild(child); continue; }
            for (const a of Array.from(child.attributes)) {
              const n = a.name.toLowerCase();
              if (n.startsWith('on') || /javascript:/i.test(a.value) || n === 'href' || n === 'xlink:href') child.removeAttribute(a.name);
            }
            walk(child);
          } else if (child.nodeType !== 3) node.removeChild(child);
        }
      };
      walk(root);
      for (const a of Array.from(root.attributes)) if (a.name.toLowerCase().startsWith('on')) root.removeAttribute(a.name);
      root.setAttribute('role', 'img');
      root.classList.add('svg-diagram');
      root.removeAttribute('width');
      root.removeAttribute('height');
      return document.importNode(root, true);
    } catch (e) {
      return null;
    }
  }
  function svgBlock(svgStr, caption) {
    const el = sanitizeSvg(svgStr);
    if (!el) return h('div', { class: 'muted' }, '[схему не удалось отобразить]');
    return h('figure', { class: 'figure' }, h('div', { class: 'figure-svg' }, el), caption ? h('figcaption', null, caption) : null);
  }
  function svgEl(tag, attrs, ...children) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) for (const k of Object.keys(attrs)) { if (attrs[k] !== null && attrs[k] !== undefined) el.setAttribute(k, attrs[k]); }
    for (const c of children) {
      if (c === null || c === undefined || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  /* ---------- числа ---------- */
  function parseNum(v) {
    if (v === null || v === undefined) return NaN;
    if (typeof v === 'number') return v;
    let s = String(v).trim().replace(/\u00a0/g, ' ').replace(/\s+/g, '').replace('%', '').replace(',', '.');
    if (!s || !/^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i.test(s)) return NaN;
    return parseFloat(s);
  }
  function fmtNum(n, d) {
    if (n === null || n === undefined || Number.isNaN(n)) return '—';
    const dd = d === undefined ? (Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : 2) : d;
    return Number(n).toLocaleString('ru-RU', { maximumFractionDigits: dd, minimumFractionDigits: 0 });
  }
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const round = (x, d) => { const p = Math.pow(10, d || 0); return Math.round(x * p) / p; };
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const avg = (a) => (a.length ? sum(a) / a.length : 0);

  /* ---------- время ---------- */
  const DAY = 86400000;
  function fmtDate(ts) {
    if (!ts) return '—';
    return new Date(ts).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }
  function fmtDateTime(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' ' + d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  }
  function fmtDur(ms) {
    if (!ms || ms < 0) return '0 с';
    const s = Math.round(ms / 1000);
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    if (hh) return hh + ' ч ' + mm + ' мин';
    if (mm) return mm + ' мин ' + (ss ? ss + ' с' : '');
    return ss + ' с';
  }
  function fmtClock(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    const hh = Math.floor(s / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
    const p = (n) => String(n).padStart(2, '0');
    return (hh ? hh + ':' : '') + p(mm) + ':' + p(ss);
  }
  function startOfDay(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function daysBetween(a, b) {
    return Math.round((startOfDay(b) - startOfDay(a)) / DAY);
  }

  /* ---------- случайность ---------- */
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let hsh = 2166136261;
    for (let i = 0; i < s.length; i++) { hsh ^= s.charCodeAt(i); hsh = Math.imul(hsh, 16777619); }
    return hsh >>> 0;
  }
  function shuffle(arr, rng) {
    const a = arr.slice();
    const r = rng || Math.random;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36);
  }
  function pickN(arr, n, rng) {
    return shuffle(arr, rng).slice(0, n);
  }

  /* ---------- UI-помощники ---------- */
  function toast(msg, kind) {
    let box = document.getElementById('toasts');
    if (!box) { box = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.appendChild(box); }
    const t = h('div', { class: 'toast ' + (kind || '') }, msg);
    box.appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3700);
  }
  function modal(opts) {
    // opts: {title, body(Node), actions:[{label, kind, onClick(close)}] }
    return new Promise((resolve) => {
      const prevFocus = document.activeElement;
      const overlay = h('div', { class: 'modal-overlay' });
      const dlg = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title || 'Диалог' });
      const close = (val) => { overlay.remove(); document.removeEventListener('keydown', onKey); if (prevFocus && prevFocus.focus) prevFocus.focus(); resolve(val); };
      const onKey = (e) => { if (e.key === 'Escape') close(null); };
      document.addEventListener('keydown', onKey);
      dlg.appendChild(h('h3', null, opts.title || ''));
      if (opts.body) dlg.appendChild(typeof opts.body === 'string' ? h('p', null, opts.body) : opts.body);
      const actions = h('div', { class: 'modal-actions' });
      (opts.actions || [{ label: 'Закрыть', value: true }]).forEach((a) => {
        actions.appendChild(h('button', { class: 'btn ' + (a.kind || ''), type: 'button', onclick: () => (a.onClick ? a.onClick(close) : close(a.value)) }, a.label));
      });
      dlg.appendChild(actions);
      overlay.appendChild(dlg);
      overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(null); });
      document.body.appendChild(overlay);
      const first = dlg.querySelector('button.primary, button.danger, button');
      if (first) first.focus();
    });
  }
  function confirmDialog(title, message, okLabel, danger) {
    return modal({
      title,
      body: typeof message === 'string' ? h('p', null, message) : message,
      actions: [
        { label: 'Отмена', value: false },
        { label: okLabel || 'Подтвердить', kind: danger ? 'danger' : 'primary', value: true },
      ],
    }).then((v) => v === true);
  }
  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function debounce(fn, ms) {
    let t;
    return function (...args) { clearTimeout(t); t = setTimeout(() => fn.apply(this, args), ms); };
  }
  function plural(n, one, few, many) {
    const m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }

  /* ---------- иконки (inline SVG, stroke=currentColor) ---------- */
  const ICONS = {
    home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
    book: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13',
    exam: 'M9 4h6l1 2h3v14H5V6h3zM9 12l2 2 4-4',
    refresh: 'M20 12a8 8 0 10-2.3 5.6M20 5v5h-5',
    brain: 'M9 3a3 3 0 00-3 3 3 3 0 00-2 4 3 3 0 002 4 3 3 0 003 4h1V3zM15 3a3 3 0 013 3 3 3 0 012 4 3 3 0 01-2 4 3 3 0 01-3 4h-1V3z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    theory: 'M12 3l9 5-9 5-9-5zM5 12v5l7 4 7-4v-5',
    cards: 'M4 7h12v12H4zM8 7V4h12v12h-4',
    star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
    note: 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
    chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
    gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 00-2-1.2L14.2 3h-4.4l-.4 2.6a7 7 0 00-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 005 12a7 7 0 00.1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 002 1.2l.4 2.6h4.4l.4-2.6a7 7 0 002-1.2l2.3.9 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
    search: 'M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-4.5-4.5',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'M6 6l12 12M18 6L6 18',
    sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
    moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
    check: 'M5 12l5 5 9-10',
    flag: 'M5 21V4h11l-1.5 4L16 12H5',
    clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
  };
  function icon(name, size) {
    const d = ICONS[name] || '';
    const s = size || 18;
    return h('span', { class: 'icon', html: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>' });
  }

  OM.util = {
    h, clear, esc, rich, richHtml, richInline, sanitizeSvg, svgBlock, svgEl,
    parseNum, fmtNum, clamp, round, sum, avg,
    DAY, fmtDate, fmtDateTime, fmtDur, fmtClock, startOfDay, daysBetween,
    mulberry32, hashStr, shuffle, uid, pickN,
    toast, modal, confirmDialog, download, debounce, plural, icon,
  };
})(window);
