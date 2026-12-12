/* OM Study — карточки для запоминания */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  const cfg = { topic: '', mode: 'mix', limit: 20 };

  function cardState(id) { return OM.store.get('cards')[id] || null; }
  function setState(id, state) {
    const all = OM.store.get('cards');
    const c = all[id] || { state: 'unknown', seen: 0, know: 0, unsure: 0, unknown: 0, last: 0 };
    c.state = state; c.seen++; c[state]++; c.last = Date.now();
    all[id] = c;
    OM.store.commit('cards');
  }
  function weight(card) {
    const st = cardState(card.id);
    if (!st) return 2;
    if (st.state === 'unknown') return 4;
    if (st.state === 'unsure') return 2.5;
    const age = (Date.now() - st.last) / U.DAY;
    return 0.3 + Math.min(1, age / 14);
  }
  function pickDeck(list, n) {
    const items = list.slice();
    const out = [];
    while (out.length < n && items.length) {
      const ws = items.map(weight);
      let r = Math.random() * U.sum(ws), i = 0;
      for (; i < items.length; i++) { r -= ws[i]; if (r <= 0) break; }
      out.push(items.splice(Math.min(i, items.length - 1), 1)[0]);
    }
    return out;
  }

  function counts(list) {
    let know = 0, unsure = 0, unknown = 0, fresh = 0;
    list.forEach((c) => { const s = cardState(c.id); if (!s) fresh++; else if (s.state === 'know') know++; else if (s.state === 'unsure') unsure++; else unknown++; });
    return { know, unsure, unknown, fresh };
  }

  function cardsPage(host, _route, query) {
    if (query && query.topic) cfg.topic = query.topic;
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Карточки', 'Термины, формулы и классификации. Сложные карточки показываются чаще.'));
      const all = D().cards;
      if (!all.length) { host.appendChild(OM.ui.empty('Карточек пока нет', 'Добавьте их в data/flashcards.json.')); return; }
      const list = all.filter((c) => !cfg.topic || c.topic === cfg.topic);
      const cnt = counts(list);
      const topics = [{ value: '', label: 'Все темы' }].concat(Array.from(new Set(all.map((c) => c.topic))).map((t) => ({ value: t, label: D().topicTitle(t) })));
      const box = h('section', { class: 'card' },
        h('div', { class: 'form-grid' },
          OM.ui.field('Тема', OM.ui.select(topics, cfg.topic, (v) => { cfg.topic = v; render(); }, 'Тема карточек')),
          OM.ui.field('Что показывать', OM.ui.select([{ value: 'mix', label: 'Все карточки (сложные чаще)' }, { value: 'hard', label: 'Только «Не знаю» и «Не уверен»' }, { value: 'new', label: 'Только новые' }], cfg.mode, (v) => { cfg.mode = v; render(); })),
          OM.ui.field('Карточек в сессии', h('input', { class: 'inp num sm', type: 'number', min: 3, max: 100, value: cfg.limit, onchange: (e) => { cfg.limit = Math.max(3, Math.min(100, parseInt(e.target.value, 10) || 20)); } }))),
        h('div', { class: 'stat-grid' }, OM.ui.statCard('Знаю', String(cnt.know), '', 'good'), OM.ui.statCard('Не уверен', String(cnt.unsure), '', 'mid'), OM.ui.statCard('Не знаю', String(cnt.unknown), '', 'bad'), OM.ui.statCard('Новые', String(cnt.fresh), '')),
        h('div', { class: 'btn-row' }, OM.ui.btn('Начать', () => {
          let src = list;
          if (cfg.mode === 'hard') src = list.filter((c) => { const s = cardState(c.id); return s && s.state !== 'know'; });
          if (cfg.mode === 'new') src = list.filter((c) => !cardState(c.id));
          if (!src.length) { U.toast('Нет карточек по выбранным условиям', 'error'); return; }
          study(host, pickDeck(src, cfg.limit), render);
        }, 'primary')));
      host.appendChild(box);
    }
    render();
  }

  function study(host, deck, back) {
    let i = 0, flipped = false;
    const tally = { know: 0, unsure: 0, unknown: 0 };
    function render() {
      U.clear(host);
      if (i >= deck.length) {
        host.appendChild(OM.ui.pageHeader('Сессия завершена'));
        host.appendChild(h('div', { class: 'card summary' }, h('div', { class: 'stat-grid' }, OM.ui.statCard('Знаю', String(tally.know), '', 'good'), OM.ui.statCard('Не уверен', String(tally.unsure), '', 'mid'), OM.ui.statCard('Не знаю', String(tally.unknown), '', 'bad')),
          h('div', { class: 'btn-row' }, OM.ui.btn('К карточкам', back, 'primary'), OM.ui.link('На главную', '#/'))));
        return;
      }
      const c = deck[i];
      host.appendChild(OM.ui.pageHeader('Карточки', (i + 1) + ' из ' + deck.length + ' · ' + D().topicTitle(c.topic)));
      host.appendChild(OM.ui.progressBar((100 * i) / deck.length, '', 'Прогресс сессии'));
      const face = h('button', { type: 'button', class: 'flashcard' + (flipped ? ' flipped' : ''), 'aria-label': flipped ? 'Ответ. Нажмите, чтобы вернуть вопрос' : 'Вопрос. Нажмите, чтобы показать ответ', onclick: () => { flipped = !flipped; render(); } },
        h('div', { class: 'fc-side' }, flipped ? 'Ответ' : 'Вопрос / термин'),
        h('div', { class: 'fc-body' }, flipped ? U.rich(c.back) : U.rich(c.front)),
        h('div', { class: 'fc-hint muted' }, flipped ? (c.lecture ? D().lectureShort(c.lecture) + (c.slide ? ', слайд ' + c.slide : '') : '') : 'Нажмите или Пробел — перевернуть'));
      host.appendChild(face);
      const mark = (st) => { setState(c.id, st); tally[st]++; i++; flipped = false; render(); };
      const row = h('div', { class: 'btn-row center' },
        h('button', { type: 'button', class: 'btn bad', onclick: () => mark('unknown'), disabled: !flipped }, '✘ Не знаю (3)'),
        h('button', { type: 'button', class: 'btn mid', onclick: () => mark('unsure'), disabled: !flipped }, '◐ Не уверен (2)'),
        h('button', { type: 'button', class: 'btn good', onclick: () => mark('know'), disabled: !flipped }, '✔ Знаю (1)'));
      host.appendChild(row);
      host.appendChild(h('div', { class: 'btn-row center' }, OM.ui.btn('Завершить', back, 'ghost sm'), OM.ui.link('Теория по теме', '#/theory/' + (D().theoryByTopic[c.topic] ? D().theoryByTopic[c.topic].id : ''), 'ghost sm')));
      face.focus();
    }
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement && document.activeElement.tagName)) return;
      if (i >= deck.length) return;
      if (e.key === ' ' || e.key === 'Enter') { if (document.activeElement && document.activeElement.classList.contains('flashcard')) return; }
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        const btns = host.querySelectorAll('.btn-row.center .btn');
        const map = { 3: 0, 2: 1, 1: 2 };
        const b = btns[map[e.key]];
        if (b && !b.disabled) b.click();
      }
    };
    document.addEventListener('keydown', onKey);
    OM.router.onLeave(() => document.removeEventListener('keydown', onKey));
    render();
  }

  OM.pages = OM.pages || {};
  OM.pages.cards = cardsPage;
  OM.cardsApi = { cardState, counts };
})(window);
