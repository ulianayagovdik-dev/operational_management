/* OM Study — банк заданий */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  const F = { lecture: '', topic: '', sub: '', difficulty: [], origin: [], type: [], verification: [], solved: 'all', correctness: 'all', fav: false, review: false, search: '' };
  let page = 0;
  const PAGE = 25;

  function resultMark(q) {
    const st = OM.progress.state(q.id);
    if (!st) return h('span', { class: 'rmark none', title: 'не решалось' }, '○ не решалось');
    const m = { correct: ['ok', '✔ верно'], partial: ['mid', '◐ частично'], wrong: ['bad', '✘ неверно'] }[st.lastResult];
    return h('span', { class: 'rmark ' + m[0], title: 'последний ответ' }, m[1] + ' · попыток ' + st.n);
  }

  function bankPage(host, _route, query) {
    if (query) {
      ['lecture', 'topic', 'sub'].forEach((k) => { if (query[k] !== undefined) F[k] = query[k]; });
      if (query.sub && !query.topic) F.topic = (D().subIdx[query.sub] || {}).topic || (D().topicIdx[query.sub] ? query.sub : F.topic);
      if (query.sub && D().topicIdx[query.sub]) { F.topic = query.sub; F.sub = ''; }
      if (query.q !== undefined) F.search = query.q;
    }
    if (query && query.id) { return single(host, query.id); }
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Банк заданий', 'Все задания с фильтрами и поиском. Решения скрыты до проверки ответа.'));
      const lectures = [{ value: '', label: 'Все лекции' }].concat(D().topics.lectures.map((l) => ({ value: l.id, label: D().lectureShort(l.id) })));
      const topics = [{ value: '', label: 'Все темы' }].concat(D().topics.lectures.filter((l) => !F.lecture || l.id === F.lecture).flatMap((l) => l.topics.map((t) => ({ value: t.id, label: t.title }))));
      const subs = [{ value: '', label: 'Все подтемы' }].concat(F.topic && D().topicIdx[F.topic] ? (D().topicIdx[F.topic].subtopics || []).map((s) => ({ value: s.id, label: s.title })) : []);
      const grid = h('div', { class: 'form-grid' });
      const search = h('input', { class: 'inp', type: 'search', placeholder: 'Поиск по формулировкам и ключевым словам…', 'aria-label': 'Поиск по заданиям', value: F.search });
      grid.appendChild(OM.ui.field('Поиск', search));
      grid.appendChild(OM.ui.field('Лекция', OM.ui.select(lectures, F.lecture, (v) => { F.lecture = v; F.topic = ''; F.sub = ''; page = 0; render(); }, 'Лекция')));
      grid.appendChild(OM.ui.field('Тема', OM.ui.select(topics, F.topic, (v) => { F.topic = v; F.sub = ''; page = 0; render(); }, 'Тема')));
      grid.appendChild(OM.ui.field('Подтема', OM.ui.select(subs, F.sub, (v) => { F.sub = v; page = 0; render(); }, 'Подтема')));
      grid.appendChild(OM.ui.field('Сложность', OM.ui.checkGroup('Сложность', [{ value: '1', label: 'Базовый' }, { value: '2', label: 'Средний' }, { value: '3', label: 'Высокий' }], F.difficulty.map(String), (v) => { F.difficulty = v.map(Number); page = 0; redraw(); })));
      grid.appendChild(OM.ui.field('Тип', OM.ui.checkGroup('Тип', Object.keys(D().TYPE_LABEL).map((k) => ({ value: k, label: D().TYPE_LABEL[k] })), F.type, (v) => { F.type = v; page = 0; redraw(); })));
      grid.appendChild(OM.ui.field('Происхождение', OM.ui.checkGroup('Происхождение', [{ value: 'exam', label: 'Из экзамена' }, { value: 'new', label: 'Новое задание' }], F.origin, (v) => { F.origin = v; page = 0; redraw(); })));
      grid.appendChild(OM.ui.field('Статус проверки', OM.ui.checkGroup('Статус проверки', Object.keys(D().VERIF_LABEL).map((k) => ({ value: k, label: D().VERIF_LABEL[k] })), F.verification, (v) => { F.verification = v; page = 0; redraw(); })));
      grid.appendChild(OM.ui.field('Решение', OM.ui.select([{ value: 'all', label: 'Все' }, { value: 'solved', label: 'Решённые' }, { value: 'unsolved', label: 'Нерешённые' }], F.solved, (v) => { F.solved = v; page = 0; redraw(); }, 'Решённые')));
      grid.appendChild(OM.ui.field('Последний ответ', OM.ui.select([{ value: 'all', label: 'Все' }, { value: 'right', label: 'Правильные' }, { value: 'wrong', label: 'Неправильные' }], F.correctness, (v) => { F.correctness = v; page = 0; redraw(); }, 'Правильность')));
      const cb = (label, key) => { const i = h('input', { type: 'checkbox' }); i.checked = F[key]; i.addEventListener('change', () => { F[key] = i.checked; page = 0; redraw(); }); return h('label', { class: 'chk' }, i, h('span', null, label)); };
      grid.appendChild(h('div', { class: 'fld' }, cb('Только избранные', 'fav'), cb('Требуют повторения', 'review')));
      host.appendChild(h('section', { class: 'card' }, grid, h('div', { class: 'btn-row' }, OM.ui.btn('Сбросить фильтры', () => { Object.assign(F, { lecture: '', topic: '', sub: '', difficulty: [], origin: [], type: [], verification: [], solved: 'all', correctness: 'all', fav: false, review: false, search: '' }); page = 0; render(); }, 'ghost'))));
      const resHost = h('div');
      host.appendChild(resHost);
      search.addEventListener('input', U.debounce(() => { F.search = search.value; page = 0; redraw(); }, 200));

      function redraw() {
        U.clear(resHost);
        const list = OM.pool.sort(OM.pool.filter(F));
        const pages = Math.max(1, Math.ceil(list.length / PAGE));
        if (page >= pages) page = pages - 1;
        resHost.appendChild(h('div', { class: 'bank-bar' }, h('strong', null, 'Найдено: ' + list.length + ' из ' + D().questions.length),
          h('div', { class: 'btn-row' }, OM.ui.btn('Тренировать найденное', () => {
            if (!list.length) return;
            OM.sessions.start(host, { mode: 'learn', title: 'Банк заданий (выборка)', qids: U.shuffle(list).slice(0, 30).map((q) => q.id) }, { onExit: () => { location.hash = '#/bank'; render(); } });
          }, list.length ? 'primary' : ''))));
        if (!list.length) { resHost.appendChild(OM.ui.empty('Нет заданий по выбранным фильтрам', 'Измените условия поиска.')); return; }
        list.slice(page * PAGE, page * PAGE + PAGE).forEach((q) => {
          const mk = OM.store.mark(q.id);
          const row = h('article', { class: 'bank-row card', dataset: { qid: q.id } });
          const open = h('div', { class: 'bank-open' });
          row.appendChild(h('div', { class: 'bank-main' }, OM.qui.badges(q), h('div', { class: 'err-text' }, U.richInline(q.text.length > 240 ? q.text.slice(0, 237) + '…' : q.text)),
            h('div', { class: 'muted small' }, q.id + ' · ' + D().topicTitle(q.topic) + (q.subtopic ? ' › ' + D().subTitle(q.subtopic) : '') + ' · ', resultMark(q), mk.fav ? ' · ★' : '', mk.review ? ' · ↻ на повторении' : '')));
          const btn = h('button', { type: 'button', class: 'btn sm primary', 'aria-expanded': 'false' }, 'Решить');
          btn.addEventListener('click', () => {
            if (open.firstChild) { U.clear(open); btn.textContent = 'Решить'; btn.setAttribute('aria-expanded', 'false'); return; }
            const mount = () => {
              U.clear(open);
              const card = OM.qui.createCard(q, { mode: 'learn', session: 'bank', optionOrder: OM.qui.makeOptionOrder(q, U.uid('b')), onRetry: mount });
              open.appendChild(card.el);
            };
            mount();
            btn.textContent = 'Свернуть'; btn.setAttribute('aria-expanded', 'true');
          });
          row.appendChild(h('div', { class: 'btn-row' }, btn));
          row.appendChild(open);
          resHost.appendChild(row);
        });
        if (pages > 1) resHost.appendChild(h('div', { class: 'pager' },
          OM.ui.btn('← Назад', () => { page = Math.max(0, page - 1); redraw(); window.scrollTo(0, 0); }, page === 0 ? 'ghost' : ''), h('span', { class: 'muted' }, 'Страница ' + (page + 1) + ' из ' + pages),
          OM.ui.btn('Вперёд →', () => { page = Math.min(pages - 1, page + 1); redraw(); window.scrollTo(0, 0); }, page === pages - 1 ? 'ghost' : '')));
      }
      redraw();
    }
    render();
  }

  function single(host, id) {
    U.clear(host);
    const q = D().qById[id];
    host.appendChild(OM.ui.pageHeader('Задание ' + id, q ? D().topicTitle(q.topic) : '', [OM.ui.link('← В банк', '#/bank', 'ghost')]));
    if (!q) { host.appendChild(OM.ui.empty('Задание не найдено', 'Возможно, оно было удалено из банка.')); return; }
    const mount = () => {
      const old = host.querySelector('.qcard'); if (old) old.remove();
      host.appendChild(OM.qui.createCard(q, { mode: 'learn', session: 'bank', optionOrder: OM.qui.makeOptionOrder(q, U.uid('b')), onRetry: mount }).el);
    };
    mount();
  }

  OM.pages = OM.pages || {};
  OM.pages.bank = bankPage;
})(window);
