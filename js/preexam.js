/* OM Study — режим «Перед экзаменом» */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  function collectBlocks(pred) {
    const out = [];
    D().theory.forEach((s) => (s.cheat || []).concat(s.full || []).forEach((b) => { if (pred(b)) out.push({ s, b }); }));
    return out;
  }

  function preexamPage(host) {
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Перед экзаменом', 'Быстрое повторение: формулы, определения, сравнительные таблицы, типичные ошибки и ваши слабые места.'));
      const act = OM.store.get('activeSession');
      if (act && act.mode === 'preexam') host.appendChild(OM.sessions.resumeBanner(host, render));

      // быстрая подборка вопросов
      const quiz = h('section', { class: 'card' }, h('h2', null, 'Короткая подборка вопросов'),
        h('p', { class: 'muted' }, '10 заданий: слабые темы, ошибки и непроверенные вами материалы (только проверенные задания).'),
        h('div', { class: 'btn-row' }, OM.ui.btn('Начать (10 заданий)', () => {
          const picked = OM.adaptive.pick(10, { includeUnverified: false });
          if (!picked.length) { U.toast('Нет подходящих заданий', 'error'); return; }
          const reasons = {}; picked.forEach((p) => { reasons[p.q.id] = p.reason; });
          OM.sessions.start(host, { mode: 'preexam', title: 'Перед экзаменом: короткая подборка', qids: picked.map((p) => p.q.id), reasons }, { onExit: () => { location.hash = '#/preexam'; render(); } });
        }, 'primary')));
      host.appendChild(quiz);

      // персональные слабые темы
      const weak = OM.analytics.weakTopics(5);
      const wk = h('section', { class: 'card' }, h('h2', null, 'Ваши сложные темы'));
      if (!weak.length) wk.appendChild(h('p', { class: 'muted' }, OM.store.get('attempts').length ? 'Явных пробелов нет.' : 'Пока нет данных о вашей успеваемости — решайте задания, и здесь появятся слабые темы.'));
      weak.forEach((t) => wk.appendChild(h('div', { class: 'weak-row' }, h('div', { class: 'weak-main' }, h('strong', null, t.title), h('div', { class: 'muted small' }, t.reasons.join(' · '))),
        h('div', { class: 'btn-row' }, D().theoryByTopic[t.id] ? OM.ui.link('Шпаргалка', '#/theory/' + D().theoryByTopic[t.id].id, 'sm') : null, OM.ui.link('Задания', '#/learn?topic=' + t.id + '&auto=1', 'sm primary')))));
      host.appendChild(wk);

      // формулы
      const fcard = h('section', { class: 'card' }, h('h2', null, 'Ключевые формулы'));
      D().formulas.forEach((f) => fcard.appendChild(h('div', { class: 'pe-formula' }, h('strong', null, f.name), h('div', { class: 'f-expr' }, f.formula), f.vars && f.vars.length ? h('div', { class: 'muted small' }, f.vars.map((v) => v.s + ' — ' + v.m + (v.u ? ' (' + v.u + ')' : '')).join('; ')) : null)));
      if (!D().formulas.length) fcard.appendChild(h('p', { class: 'muted' }, 'Нет данных.'));
      host.appendChild(fcard);

      // определения
      const defs = collectBlocks((b) => b.t === 'def' && b.pre);
      const dcard = h('section', { class: 'card' }, h('h2', null, 'Основные определения'));
      (defs.length ? defs.slice(0, 40).map((x) => ({ term: x.b.term, text: x.b.text, lecture: x.s.lecture, slide: x.b.slide })) : D().glossary.slice(0, 40).map((t) => ({ term: t.ru + (t.en ? ' · ' + t.en : ''), text: t.def, lecture: t.lecture, slide: t.slide }))).forEach((d) => dcard.appendChild(h('div', { class: 'tb def' }, h('div', { class: 'def-term' }, d.term), U.rich(d.text), d.lecture ? h('span', { class: 'slide-tag' }, D().lectureShort(d.lecture) + (d.slide ? ', сл. ' + d.slide : '')) : null)));
      host.appendChild(h('details', { class: 'card' }, h('summary', null, 'Основные определения'), dcard.querySelectorAll('.tb').length ? Array.from(dcard.querySelectorAll('.tb')) : null));

      // сравнительные таблицы
      const tables = collectBlocks((b) => b.t === 'table' && b.pre);
      const tcard = h('details', { class: 'card' }, h('summary', null, 'Сравнительные таблицы и классификации'));
      (tables.length ? tables : collectBlocks((b) => b.t === 'table').slice(0, 8)).forEach((x) => tcard.appendChild(h('div', null, h('h4', null, x.s.title), OM.theoryRender.renderBlock(x.b, x.s.lecture))));
      host.appendChild(tcard);

      // типичные ошибки
      const warns = collectBlocks((b) => b.t === 'warn');
      const wcard = h('details', { class: 'card' }, h('summary', null, 'Типичные экзаменационные ошибки (' + warns.length + ')'));
      warns.forEach((x) => wcard.appendChild(h('div', null, h('div', { class: 'muted small' }, x.s.title), OM.theoryRender.renderBlock(x.b, x.s.lecture))));
      host.appendChild(wcard);

      // избранные
      const favs = OM.pool.filter({ fav: true });
      host.appendChild(h('section', { class: 'card' }, h('h2', null, 'Избранные задания (' + favs.length + ')'),
        favs.length ? h('div', { class: 'btn-row' }, OM.ui.btn('Тренировать избранное', () => OM.sessions.start(host, { mode: 'preexam', title: 'Перед экзаменом: избранное', qids: U.shuffle(favs).map((q) => q.id) }, { onExit: () => { location.hash = '#/preexam'; render(); } }), 'primary')) : h('p', { class: 'muted' }, 'Добавляйте сложные задания в избранное, чтобы повторить их перед экзаменом.')));

      // карточки
      const hard = D().cards.filter((c) => { const s = OM.cardsApi.cardState(c.id); return s && s.state !== 'know'; });
      host.appendChild(h('section', { class: 'card' }, h('h2', null, 'Карточки для повторения (' + hard.length + ')'),
        h('p', { class: 'muted' }, hard.length ? 'Карточки, отмеченные «Не знаю» или «Не уверен».' : 'Пока нет карточек, требующих повторения.'),
        h('div', { class: 'btn-row' }, OM.ui.link('Открыть карточки', '#/cards', 'primary'))));
    }
    render();
  }

  OM.pages = OM.pages || {};
  OM.pages.preexam = preexamPage;
})(window);
