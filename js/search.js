/* OM Study — глобальный поиск */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
  let index = null;

  function blockText(b) {
    return [b.text, b.term, b.name, b.formula, b.title, (b.items || []).join(' '), (b.headers || []).join(' '), (b.rows || []).map((r) => r.join(' ')).join(' '), (b.vars || []).map((v) => v.s + ' ' + v.m).join(' '), b.caption].filter(Boolean).join(' ');
  }

  function build() {
    const docs = [];
    D().questions.forEach((q) => docs.push({ type: 'Задание', id: q.id, title: q.text.slice(0, 140), text: q.text + ' ' + q.options.map((o) => o.text).join(' ') + ' ' + q.tags.join(' ') + ' ' + (q.solution ? (Array.isArray(q.solution) ? q.solution.join(' ') : q.solution) : ''), href: '#/bank?id=' + encodeURIComponent(q.id), meta: D().topicTitle(q.topic) }));
    D().theory.forEach((s) => {
      docs.push({ type: 'Тема', id: s.id, title: s.title, text: s.title, href: '#/theory/' + s.id, meta: D().lectureShort(s.lecture), boost: 3 });
      (s.cheat || []).concat(s.full || []).forEach((b, i) => { const t = blockText(b); if (t) docs.push({ type: 'Теория', id: s.id + ':' + i, title: s.title, text: t, href: '#/theory/' + s.id + '?level=' + ((s.cheat || []).includes(b) ? 'cheat' : 'full') + '&hl=' + encodeURIComponent(firstWords(t)), meta: D().lectureShort(s.lecture), snippet: true }); });
    });
    D().glossary.forEach((t) => docs.push({ type: 'Термин', id: t.id, title: t.ru + (t.en ? ' · ' + t.en : ''), text: t.ru + ' ' + (t.en || '') + ' ' + t.def + ' ' + (t.aliases || []).join(' '), href: '#/theory/glossary?term=' + encodeURIComponent(t.id), meta: t.lecture ? D().lectureShort(t.lecture) : '', boost: 2, snippetField: t.def }));
    D().formulas.forEach((f) => docs.push({ type: 'Формула', id: f.id, title: f.name, text: f.name + ' ' + f.formula + ' ' + (f.notes || '') + ' ' + (f.vars || []).map((v) => v.s + ' ' + v.m).join(' '), href: '#/theory/formulas?f=' + encodeURIComponent(f.id), meta: f.formula, boost: 2 }));
    D().topics.lectures.forEach((L) => {
      docs.push({ type: 'Лекция', id: L.id, title: L.title, text: L.title, href: '#/theory', meta: '', boost: 3 });
      L.topics.forEach((t) => (t.subtopics || []).forEach((s) => docs.push({ type: 'Подтема', id: s.id, title: s.title, text: s.title + ' ' + t.title, href: D().theoryByTopic[t.id] ? '#/theory/' + D().theoryByTopic[t.id].id + '?sub=' + encodeURIComponent(s.id) : '#/theory', meta: t.title, boost: 2 })));
    });
    D().cards.forEach((c) => docs.push({ type: 'Карточка', id: c.id, title: c.front, text: c.front + ' ' + c.back, href: '#/cards?topic=' + encodeURIComponent(c.topic), meta: D().topicTitle(c.topic) }));
    docs.forEach((d) => { d._n = norm(d.text); d._t = norm(d.title); });
    return docs;
  }
  function firstWords(t) { return String(t).replace(/[*`]/g, '').split(/\s+/).slice(0, 3).join(' '); }

  function noteDocs() {
    return OM.store.get('notes').map((n) => ({ type: 'Заметка', id: n.id, title: n.title || 'Без названия', text: n.title + ' ' + n.text, href: '#/notes?id=' + encodeURIComponent(n.id), meta: U.fmtDate(n.updated), _n: norm(n.title + ' ' + n.text), _t: norm(n.title) }));
  }

  function snippet(text, tokens) {
    const t = String(text).replace(/[*`]/g, '');
    const low = norm(t);
    let pos = -1;
    for (const w of tokens) { pos = low.indexOf(w); if (pos >= 0) break; }
    if (pos < 0) return t.slice(0, 140);
    const s = Math.max(0, pos - 40);
    return (s > 0 ? '…' : '') + t.slice(s, s + 150) + (s + 150 < t.length ? '…' : '');
  }

  function search(query) {
    if (!index) index = build();
    const tokens = norm(query).split(/\s+/).filter((x) => x.length >= 2 || /\d/.test(x));
    if (!tokens.length) return [];
    const all = index.concat(noteDocs());
    const res = [];
    all.forEach((d) => {
      if (!tokens.every((w) => d._n.includes(w))) return;
      let score = 1 + (d.boost || 0);
      tokens.forEach((w) => { if (d._t.includes(w)) score += 3; if (d._t === w) score += 4; if (d._t.startsWith(w)) score += 1; });
      res.push({ d, score });
    });
    res.sort((a, b) => b.score - a.score);
    return res.map((r) => Object.assign({}, r.d, { score: r.score, snip: snippet(r.d.snippetField || (r.d.snippet || r.d.type === 'Задание' || r.d.type === 'Заметка' ? r.d.text : ''), tokens), tokens }));
  }

  function resultItem(r) {
    return h('a', { class: 'sr-item', href: r.href }, h('span', { class: 'sr-type' }, r.type), h('span', { class: 'sr-body' }, h('strong', null, r.title.length > 140 ? r.title.slice(0, 137) + '…' : r.title), r.snip && r.snip !== r.title ? h('span', { class: 'muted small' }, r.snip) : null), r.meta ? h('span', { class: 'muted small sr-meta' }, r.meta) : null);
  }

  function searchPage(host, _route, query) {
    const q = (query && query.q) || '';
    U.clear(host);
    host.appendChild(OM.ui.pageHeader('Поиск', 'По заданиям, терминам, темам, лекциям, формулам, карточкам и вашим заметкам.'));
    const input = h('input', { class: 'inp', type: 'search', value: q, placeholder: 'Введите запрос…', 'aria-label': 'Запрос', autofocus: true });
    const out = h('div');
    host.appendChild(h('div', { class: 'card' }, input));
    host.appendChild(out);
    function draw() {
      U.clear(out);
      const val = input.value.trim();
      if (val.length < 2) { out.appendChild(h('p', { class: 'muted' }, 'Введите не менее двух символов.')); return; }
      const res = search(val);
      if (!res.length) { out.appendChild(OM.ui.empty('Ничего не найдено', 'Попробуйте другое слово или его часть.')); return; }
      const groups = {};
      res.forEach((r) => { (groups[r.type] = groups[r.type] || []).push(r); });
      out.appendChild(h('p', { class: 'muted' }, 'Найдено: ' + res.length));
      ['Тема', 'Лекция', 'Подтема', 'Термин', 'Формула', 'Теория', 'Задание', 'Карточка', 'Заметка'].forEach((t) => {
        if (!groups[t]) return;
        out.appendChild(h('section', { class: 'card' }, h('h2', null, t + ' (' + groups[t].length + ')'), h('div', { class: 'sr-list' }, groups[t].slice(0, 12).map(resultItem)),
          groups[t].length > 12 ? h('p', { class: 'muted small' }, 'Показаны первые 12. Уточните запрос.') : null));
      });
    }
    input.addEventListener('input', U.debounce(() => { history.replaceState(null, '', '#/search?q=' + encodeURIComponent(input.value)); draw(); }, 200));
    draw();
    input.focus();
  }

  /* выпадающие подсказки в шапке */
  function attachHeader(input, panel) {
    const close = () => { panel.hidden = true; U.clear(panel); };
    input.addEventListener('input', U.debounce(() => {
      const v = input.value.trim();
      if (v.length < 2) { close(); return; }
      const res = search(v).slice(0, 7);
      U.clear(panel);
      if (!res.length) panel.appendChild(h('div', { class: 'muted pad' }, 'Ничего не найдено'));
      res.forEach((r) => { const a = resultItem(r); a.addEventListener('click', close); panel.appendChild(a); });
      panel.appendChild(h('a', { class: 'sr-all', href: '#/search?q=' + encodeURIComponent(v), onclick: close }, 'Все результаты →'));
      panel.hidden = false;
    }, 150));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && input.value.trim().length >= 2) { location.hash = '#/search?q=' + encodeURIComponent(input.value.trim()); close(); input.blur(); }
      if (e.key === 'Escape') close();
    });
    document.addEventListener('click', (e) => { if (!panel.contains(e.target) && e.target !== input) close(); });
  }

  OM.search = { search, attachHeader, reset() { index = null; } };
  OM.pages = OM.pages || {};
  OM.pages.search = searchPage;
})(window);
