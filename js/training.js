/* OM Study — банк (фильтры), тренировочные сессии, обучение по темам, ошибки, адаптивная тренировка, избранное */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  /* ================= выборка заданий ================= */
  const LECT_ORDER = () => D().topics.lectures.map((l) => l.id);
  function sortBank(arr) {
    const lo = LECT_ORDER();
    const topicOrder = {};
    let i = 0;
    D().topics.lectures.forEach((L) => L.topics.forEach((t) => { topicOrder[t.id] = i++; }));
    return arr.slice().sort((a, b) => (lo.indexOf(a.lecture) - lo.indexOf(b.lecture)) || ((topicOrder[a.topic] || 0) - (topicOrder[b.topic] || 0)) || ((a.slide || 999) - (b.slide || 999)) || a.id.localeCompare(b.id));
  }

  function filterPool(c) {
    c = c || {};
    const states = OM.progress.states();
    const review = c.review ? OM.progress.reviewIds() : null;
    const search = (c.search || '').trim().toLowerCase();
    return D().questions.filter((q) => {
      if (c.lecture && q.lecture !== c.lecture) return false;
      if (c.sub) { if (!(q._subs.includes(c.sub) || q.subtopic === c.sub)) return false; }
      else if (c.topic && !q._topics.includes(c.topic)) return false;
      if (c.difficulty && c.difficulty.length && !c.difficulty.includes(q.difficulty)) return false;
      if (c.origin && c.origin.length && !c.origin.includes(q.origin)) return false;
      if (c.type && c.type.length && !c.type.includes(q.type)) return false;
      if (c.verification && c.verification.length && !c.verification.includes(q.verification)) return false;
      if (c.excludeUnverified && !q._scored) return false;
      const st = states[q.id];
      if (c.solved === 'solved' && !st) return false;
      if (c.solved === 'unsolved' && st) return false;
      if (c.correctness === 'right' && !(st && st.lastResult === 'correct')) return false;
      if (c.correctness === 'wrong' && !(st && st.lastResult && st.lastResult !== 'correct')) return false;
      if (c.fav && !OM.store.mark(q.id).fav) return false;
      if (c.review && !review.has(q.id)) return false;
      if (search) {
        const hay = (q.text + ' ' + q.options.map((o) => o.text).join(' ') + ' ' + q.tags.join(' ') + ' ' + q.id).toLowerCase();
        if (!search.split(/\s+/).every((w) => hay.includes(w))) return false;
      }
      return true;
    });
  }
  OM.pool = { filter: filterPool, sort: sortBank };

  /* ================= движок сессии ================= */
  function newSessionId() { return U.uid('s'); }

  function createSession(opts) {
    // opts: {mode,title,qids,reasons,config}
    return {
      id: newSessionId(), mode: opts.mode, title: opts.title, qids: opts.qids.slice(), reasons: opts.reasons || {},
      idx: 0, view: 'single', states: {}, startedAt: Date.now(), requeued: [], config: opts.config || {}, finished: false,
    };
  }

  function saveSession(s) { OM.store.set('activeSession', s); }

  function runSession(host, sess, hooks) {
    hooks = hooks || {};
    U.clear(host);
    const save = () => saveSession(sess);
    const root = h('div', { class: 'session' });
    host.appendChild(root);
    const head = h('div', { class: 'session-head' });
    const body = h('div', { class: 'session-body' });
    const foot = h('div', { class: 'session-foot' });
    root.appendChild(head); root.appendChild(body); root.appendChild(foot);

    function answered(i) { return !!(sess.states[i] && sess.states[i].checked); }
    function counts() {
      let c = 0, p = 0, w = 0;
      Object.keys(sess.states).forEach((k) => { const s = sess.states[k]; if (s.checked && s.grade) { if (s.grade.result === 'correct') c++; else if (s.grade.result === 'partial') p++; else w++; } });
      return { c, p, w, done: c + p + w };
    }

    function exitToHub() {
      if (hooks.onExit) hooks.onExit(); else location.hash = '#/';
    }

    function renderHead() {
      U.clear(head);
      const cnt = counts();
      head.appendChild(h('div', { class: 'session-title' }, h('strong', null, sess.title), h('span', { class: 'muted' }, ' · ' + (sess.idx + 1) + ' из ' + sess.qids.length)));
      head.appendChild(h('div', { class: 'session-prog' }, OM.ui.progressBar((100 * cnt.done) / sess.qids.length, '', 'Выполнено заданий')));
      const tools = h('div', { class: 'btn-row' },
        OM.ui.btn(sess.view === 'single' ? 'Показать списком' : 'По одному', () => { sess.view = sess.view === 'single' ? 'list' : 'single'; saveSession(sess); render(); }, 'ghost sm'),
        OM.ui.btn('Завершить', () => finish(true), 'sm'));
      head.appendChild(tools);
      // навигатор
      const nav = h('div', { class: 'qnav', role: 'navigation', 'aria-label': 'Навигация по заданиям' });
      sess.qids.forEach((qid, i) => {
        const st = sess.states[i];
        const cls = 'qdot' + (i === sess.idx && sess.view === 'single' ? ' cur' : '') + (st && st.checked ? ' ' + (st.grade ? st.grade.result : 'done') : '');
        nav.appendChild(h('button', { type: 'button', class: cls, 'aria-label': 'Задание ' + (i + 1) + (st && st.checked ? ', выполнено' : ''), onclick: () => { sess.idx = i; saveSession(sess); render(); } }, String(i + 1)));
      });
      head.appendChild(nav);
    }

    function cardFor(i) {
      const q = D().qById[sess.qids[i]];
      if (!q) return h('div', { class: 'warn-box' }, 'Задание ' + sess.qids[i] + ' больше не существует в банке.');
      const st = sess.states[i] || (sess.states[i] = { answer: {}, checked: false });
      if (!st.optionOrder) st.optionOrder = OM.qui.makeOptionOrder(q, sess.id + ':' + i + ':' + q.id);
      const card = OM.qui.createCard(q, {
        mode: sess.mode, session: sess.id, reason: sess.reasons[q.id], optionOrder: st.optionOrder,
        initial: st.checked ? { answer: st.answer, checked: true, grade: st.grade, attemptId: st.attemptId, hint: st.hint } : { answer: st.answer },
        onChange: (a) => { st.answer = a; save(); },
        onChecked: (r) => {
          st.answer = r.answer; st.grade = r.grade; st.checked = true; if (r.attempt && r.attempt.id) st.attemptId = r.attempt.id;
          if (!r.updated && r.grade.result === 'wrong' && !sess.requeued.includes(q.id) && ['learn', 'adaptive', 'errors', 'favorites'].includes(sess.mode)) {
            sess.requeued.push(q.id); sess.qids.push(q.id); sess.reasons[q.id] = 'повтор после ошибки';
            OM.util.toast('Задание вернётся в конец тренировки для повторения', '');
          }
          saveSession(sess); renderHead(); renderFoot();
        },
        onRetry: () => { // новая попытка: сбрасываем состояние карточки
          sess.states[i] = { answer: {}, checked: false }; saveSession(sess); render();
        },
      });
      return card.el;
    }

    function renderFoot() {
      U.clear(foot);
      if (sess.view === 'list') {
        foot.appendChild(OM.ui.btn('Завершить тренировку', () => finish(true), 'primary'));
        return;
      }
      const last = sess.idx === sess.qids.length - 1;
      foot.appendChild(OM.ui.btn('← Назад', () => { if (sess.idx > 0) { sess.idx--; saveSession(sess); render(); window.scrollTo(0, 0); } }, sess.idx === 0 ? 'disabled' : ''));
      const checked = answered(sess.idx);
      foot.appendChild(OM.ui.btn(last ? 'Завершить тренировку' : checked ? 'Далее →' : 'Пропустить →', () => { if (last) finish(true); else { sess.idx++; saveSession(sess); render(); window.scrollTo(0, 0); } }, checked ? 'primary' : ''));
    }

    function render() {
      renderHead();
      U.clear(body);
      if (sess.view === 'single') body.appendChild(cardFor(sess.idx));
      else sess.qids.forEach((_, i) => { body.appendChild(h('div', { class: 'list-item' }, h('div', { class: 'list-n' }, 'Задание ' + (i + 1)), cardFor(i))); });
      renderFoot();
    }

    function finish(confirmIt) {
      const cnt = counts();
      const go = () => {
        sess.finished = true;
        OM.store.set('activeSession', null);
        showSummary();
      };
      if (confirmIt && cnt.done < sess.qids.length) {
        U.confirmDialog('Завершить тренировку?', 'Не все задания выполнены (' + cnt.done + ' из ' + sess.qids.length + '). Результаты решённых заданий уже сохранены.', 'Завершить').then((ok) => { if (ok) go(); });
      } else go();
    }

    function showSummary() {
      U.clear(root);
      const cnt = counts();
      const time = Date.now() - sess.startedAt;
      const wrongIdx = [];
      Object.keys(sess.states).forEach((k) => { const s = sess.states[k]; if (s.checked && s.grade && s.grade.result !== 'correct') wrongIdx.push(sess.qids[k]); });
      const box = h('div', { class: 'card summary' },
        h('h2', null, 'Тренировка завершена'),
        h('div', { class: 'stat-grid' },
          OM.ui.statCard('Верно', String(cnt.c), '', 'good'), OM.ui.statCard('Частично', String(cnt.p), '', 'mid'), OM.ui.statCard('Неверно', String(cnt.w), '', 'bad'),
          OM.ui.statCard('Не решено', String(sess.qids.length - cnt.done), ''), OM.ui.statCard('Время', U.fmtDur(time), '')),
        h('div', { class: 'btn-row' },
          wrongIdx.length ? OM.ui.btn('Повторить ошибки этой тренировки (' + new Set(wrongIdx).size + ')', () => {
            const ids = Array.from(new Set(wrongIdx));
            const s2 = createSession({ mode: sess.mode, title: 'Повтор ошибок', qids: ids });
            saveSession(s2); runSession(host, s2, hooks);
          }, 'primary') : null,
          OM.ui.link('Работа над ошибками', '#/errors'), OM.ui.link('На главную', '#/')));
      root.appendChild(box);
      if (hooks.onFinish) hooks.onFinish(sess);
      window.scrollTo(0, 0);
    }

    render();
  }

  /* ================= публичные запуски ================= */
  function startSession(host, opts, hooks) {
    if (!opts.qids.length) { OM.util.toast('Нет подходящих заданий', 'error'); return false; }
    const s = createSession(opts);
    saveSession(s);
    runSession(host, s, hooks);
    return true;
  }
  function resumeBanner(host, rerender) {
    const s = OM.store.get('activeSession');
    if (!s) return null;
    const done = Object.keys(s.states || {}).filter((k) => s.states[k].checked).length;
    return h('div', { class: 'card resume' },
      h('div', null, h('strong', null, 'Есть незавершённая тренировка: '), s.title, h('span', { class: 'muted' }, ' — выполнено ' + done + ' из ' + s.qids.length + ', ' + U.fmtDateTime(s.startedAt))),
      h('div', { class: 'btn-row' },
        OM.ui.btn('Продолжить', () => runSession(host, s, {}), 'primary'),
        OM.ui.btn('Отказаться', () => { OM.store.set('activeSession', null); rerender(); }, 'ghost')));
  }
  OM.sessions = { start: startSession, run: runSession, create: createSession, resumeBanner };

  /* ================= страница «Обучение по темам» ================= */
  const learnCfg = { lecture: '', topic: '', sub: '', difficulty: [1, 2, 3], origin: ['exam', 'new'], count: null, order: 'random', unsolvedOnly: false, includeUnverified: true, type: [] };

  function topicTree(host, onStart) {
    const tree = h('div', { class: 'topic-tree' });
    const lecs = OM.analytics.byLecture();
    lecs.forEach((L) => {
      if (!L.available && !OM.data.questions.some((q) => q.lecture === L.id)) return;
      const det = h('details', { class: 'tt-lecture' });
      det.appendChild(h('summary', null, h('span', { class: 'tt-title' }, OM.data.lectureTitle(L.id)),
        h('span', { class: 'tt-meta' }, L.attempted + '/' + L.available), OM.ui.statusBadge(L.status)));
      L.topics.forEach((T) => {
        const total = OM.data.questionsOfTopic(T.id).length;
        det.appendChild(h('div', { class: 'tt-topic' },
          h('div', { class: 'tt-row' }, h('strong', null, T.title), h('span', { class: 'tt-meta' }, T.attempted + '/' + T.available + (total > T.available ? ' (+' + (total - T.available) + ' непроверенных)' : '')),
            OM.ui.progressBar(T.mastery, T.status.key, 'Освоение: ' + T.title), OM.ui.statusBadge(T.status),
            OM.ui.btn('Тренировать', () => onStart({ topic: T.id }), 'sm')),
          h('div', { class: 'tt-subs' }, T.subs.map((S) => h('div', { class: 'tt-sub' }, h('span', null, S.title), h('span', { class: 'tt-meta' }, S.attempted + '/' + S.available),
            OM.ui.progressBar(S.mastery, S.status.key, 'Освоение: ' + S.title), OM.ui.btn('▶', () => onStart({ topic: T.id, sub: S.id }), 'ghost sm'))))));
      });
      tree.appendChild(det);
    });
    return tree;
  }

  function learnPage(host, _route, query) {
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Обучение по темам', 'Выберите лекцию, тему или инструмент и решайте задания с мгновенной обратной связью.'));
      const resume = resumeBanner(host, render);
      if (resume) host.appendChild(resume);

      const settings = OM.store.settings();
      learnCfg.includeUnverified = settings.includeUnverified;
      const form = h('section', { class: 'card' }, h('h2', null, 'Параметры тренировки'));
      const lectures = [{ value: '', label: 'Все лекции' }].concat(D().topics.lectures.map((l) => ({ value: l.id, label: l.title })));
      const topicsFor = () => [{ value: '', label: 'Все темы' }].concat(D().topics.lectures.filter((l) => !learnCfg.lecture || l.id === learnCfg.lecture).flatMap((l) => l.topics.map((t) => ({ value: t.id, label: t.title }))));
      const subsFor = () => [{ value: '', label: 'Все подтемы' }].concat(learnCfg.topic ? (D().topicIdx[learnCfg.topic].subtopics || []).map((s) => ({ value: s.id, label: s.title })) : []);
      const grid = h('div', { class: 'form-grid' });
      grid.appendChild(OM.ui.field('Лекция', OM.ui.select(lectures, learnCfg.lecture, (v) => { learnCfg.lecture = v; learnCfg.topic = ''; learnCfg.sub = ''; render(); }, 'Лекция')));
      grid.appendChild(OM.ui.field('Тема', OM.ui.select(topicsFor(), learnCfg.topic, (v) => { learnCfg.topic = v; learnCfg.sub = ''; render(); }, 'Тема')));
      grid.appendChild(OM.ui.field('Подтема', OM.ui.select(subsFor(), learnCfg.sub, (v) => { learnCfg.sub = v; render(); }, 'Подтема')));
      grid.appendChild(OM.ui.field('Сложность', OM.ui.checkGroup('Сложность', [{ value: 1, label: 'Базовый' }, { value: 2, label: 'Средний' }, { value: 3, label: 'Высокий' }].map((x) => ({ value: String(x.value), label: x.label })), learnCfg.difficulty.map(String), (v) => { learnCfg.difficulty = v.map(Number); refreshCount(); })));
      grid.appendChild(OM.ui.field('Происхождение', OM.ui.checkGroup('Происхождение', [{ value: 'exam', label: 'Из экзамена' }, { value: 'new', label: 'Новые задания' }], learnCfg.origin, (v) => { learnCfg.origin = v; refreshCount(); })));
      grid.appendChild(OM.ui.field('Типы заданий', OM.ui.checkGroup('Типы', Object.keys(D().TYPE_LABEL).map((k) => ({ value: k, label: D().TYPE_LABEL[k] })), learnCfg.type, (v) => { learnCfg.type = v; refreshCount(); }), 'Пусто — любые типы'));
      form.appendChild(grid);
      const opt = h('div', { class: 'form-grid' });
      const countInp = h('input', { class: 'inp num sm', type: 'number', min: 1, max: 200, value: learnCfg.count || settings.learnCount, onchange: (e) => { learnCfg.count = Math.max(1, Math.min(200, parseInt(e.target.value, 10) || 10)); } });
      opt.appendChild(OM.ui.field('Количество вопросов', countInp));
      opt.appendChild(OM.ui.field('Порядок', OM.ui.select([{ value: 'random', label: 'Случайный' }, { value: 'seq', label: 'Последовательный' }], learnCfg.order, (v) => { learnCfg.order = v; })));
      const cb = (label, key, after) => { const i = h('input', { type: 'checkbox' }); i.checked = learnCfg[key]; i.addEventListener('change', () => { learnCfg[key] = i.checked; if (key === 'includeUnverified') OM.store.setSetting('includeUnverified', i.checked); if (after) after(); }); return h('label', { class: 'chk' }, i, h('span', null, label)); };
      opt.appendChild(h('div', { class: 'fld' }, cb('Только нерешённые', 'unsolvedOnly', refreshCount), cb('Включать задания «Требует проверки»', 'includeUnverified', refreshCount)));
      form.appendChild(opt);
      const info = h('div', { class: 'muted', role: 'status' });
      const crit = () => ({ lecture: learnCfg.lecture, topic: learnCfg.topic, sub: learnCfg.sub, difficulty: learnCfg.difficulty, origin: learnCfg.origin, type: learnCfg.type, solved: learnCfg.unsolvedOnly ? 'unsolved' : 'all', excludeUnverified: !learnCfg.includeUnverified });
      function refreshCount() { info.textContent = 'Подходящих заданий: ' + filterPool(crit()).length; }
      refreshCount();
      form.appendChild(info);
      const run = () => {
        let pool = filterPool(crit());
        if (!pool.length) { U.toast('Нет заданий по выбранным условиям', 'error'); return; }
        pool = learnCfg.order === 'random' ? U.shuffle(pool) : sortBank(pool);
        const n = Math.min(pool.length, parseInt(countInp.value, 10) || settings.learnCount);
        pool = pool.slice(0, n);
        const title = learnCfg.sub ? D().subTitle(learnCfg.sub) : learnCfg.topic ? D().topicTitle(learnCfg.topic) : learnCfg.lecture ? D().lectureShort(learnCfg.lecture) : 'Все темы';
        startSession(host, { mode: 'learn', title: 'Обучение: ' + title, qids: pool.map((q) => q.id), config: Object.assign({}, learnCfg) }, { onExit: () => { location.hash = '#/learn'; render(); } });
      };
      form.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('Начать тренировку', run, 'primary'), OM.ui.link('Интерактивные упражнения', '#/practice')));
      host.appendChild(form);

      host.appendChild(OM.ui.card('Темы курса', h('div', null, h('p', { class: 'muted' }, 'Зелёный — высокий уровень освоения, жёлтый — нужно закрепление, красный — недостаточно, серый — тема ещё не изучалась. Цвет всегда дублируется текстом.'),
        topicTree(host, (c) => { learnCfg.lecture = D().topicIdx[c.topic].lecture; learnCfg.topic = c.topic; learnCfg.sub = c.sub || ''; render(); window.scrollTo(0, 0); }))));
    }

    if (query && query.topic) { learnCfg.topic = query.topic; learnCfg.lecture = (D().topicIdx[query.topic] || {}).lecture || ''; learnCfg.sub = query.sub || ''; }
    if (query && query.auto) {
      const pool = filterPool({ topic: learnCfg.topic, sub: learnCfg.sub, excludeUnverified: !OM.store.settings().includeUnverified });
      const n = OM.store.settings().learnCount;
      const picked = U.shuffle(pool).slice(0, n);
      const title = learnCfg.sub ? D().subTitle(learnCfg.sub) : D().topicTitle(learnCfg.topic);
      if (picked.length) { startSession(host, { mode: 'learn', title: 'Обучение: ' + title, qids: picked.map((q) => q.id) }, { onExit: () => { location.hash = '#/learn'; } }); return; }
    }
    render();
  }

  /* ================= работа над ошибками ================= */
  const errCfg = { sort: 'topic', onlyPartial: false, onlyWrong: false };
  function errorsPage(host) {
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Работа над ошибками', 'Автоматическая подборка заданий, в которых были ошибки. Задание уходит из очереди после устойчивого освоения (два верных ответа подряд с интервалом) или вручную.'));
      const resume = resumeBanner(host, render);
      if (resume) host.appendChild(resume);
      let queue = OM.progress.errorQueue();
      const hist = OM.progress.errorHistory();
      if (!hist.length) {
        host.appendChild(OM.ui.empty('Ошибок пока нет', 'Решайте задания в режиме обучения или пробного экзамена — неверные и частично верные ответы автоматически попадут сюда.', [OM.ui.link('Начать обучение', '#/learn', 'primary')]));
        return;
      }
      if (errCfg.onlyPartial) queue = queue.filter((x) => x.st.lastResult === 'partial');
      if (errCfg.onlyWrong) queue = queue.filter((x) => x.st.lastResult === 'wrong');
      const lo = LECT_ORDER();
      if (errCfg.sort === 'freq') queue.sort((a, b) => b.errCount - a.errCount);
      else queue.sort((a, b) => (lo.indexOf(a.q.lecture) - lo.indexOf(b.q.lecture)) || a.q.topic.localeCompare(b.q.topic) || b.errCount - a.errCount);

      const ctl = h('div', { class: 'card' },
        h('div', { class: 'form-grid' },
          OM.ui.field('Сортировка', OM.ui.select([{ value: 'topic', label: 'По темам' }, { value: 'freq', label: 'По частоте ошибок' }], errCfg.sort, (v) => { errCfg.sort = v; render(); })),
          OM.ui.field('Фильтр', OM.ui.select([{ value: 'all', label: 'Все ошибки' }, { value: 'wrong', label: 'Только неверные' }, { value: 'partial', label: 'Только частично верные' }], errCfg.onlyWrong ? 'wrong' : errCfg.onlyPartial ? 'partial' : 'all', (v) => { errCfg.onlyWrong = v === 'wrong'; errCfg.onlyPartial = v === 'partial'; render(); }))),
        h('div', { class: 'muted' }, 'В очереди: ' + queue.length + ' · всего заданий с историей ошибок: ' + hist.length + ' (история сохраняется и после исправления).'),
        h('div', { class: 'btn-row' },
          OM.ui.btn('Повторить очередь (' + Math.min(queue.length, 30) + ')', () => startSession(host, { mode: 'errors', title: 'Работа над ошибками', qids: queue.slice(0, 30).map((x) => x.q.id) }, { onExit: () => { location.hash = '#/errors'; render(); } }), queue.length ? 'primary' : 'disabled')));
      host.appendChild(ctl);

      if (!queue.length) host.appendChild(OM.ui.empty('Очередь пуста', 'Все ошибки исправлены и устойчиво освоены. История ошибок ниже.'));
      let lastTopic = null;
      queue.forEach((x) => {
        if (errCfg.sort === 'topic' && x.q.topic !== lastTopic) { lastTopic = x.q.topic; host.appendChild(h('h3', { class: 'group-title' }, D().topicTitle(x.q.topic))); }
        const row = h('div', { class: 'err-row card' },
          h('div', { class: 'err-main' }, OM.qui.badges(x.q), h('div', { class: 'err-text' }, U.richInline(x.q.text.length > 220 ? x.q.text.slice(0, 217) + '…' : x.q.text)),
            h('div', { class: 'muted small' }, 'Неудачных попыток: ' + x.errCount + ' из ' + x.st.n + ' · последний ответ: ' + ({ correct: 'верно', partial: 'частично', wrong: 'неверно' }[x.st.lastResult]) + ' · ' + U.fmtDate(x.st.lastTs))),
          h('div', { class: 'btn-row' },
            OM.ui.btn('Решить', () => startSession(host, { mode: 'errors', title: 'Работа над ошибками', qids: [x.q.id] }, { onExit: () => { location.hash = '#/errors'; render(); } }), 'sm primary'),
            x.q._theoryId ? OM.ui.link('Теория', '#/theory/' + x.q._theoryId, 'sm') : null,
            OM.ui.btn('Исключить из очереди', () => { OM.store.setMark(x.q.id, { excluded: true }); render(); }, 'sm ghost')));
        host.appendChild(row);
      });
      const excluded = hist.filter((x) => OM.store.mark(x.q.id).excluded);
      if (excluded.length) {
        host.appendChild(h('details', { class: 'card' }, h('summary', null, 'Исключено из очереди (' + excluded.length + ')'),
          excluded.map((x) => h('div', { class: 'err-row' }, h('span', null, U.richInline(x.q.text.slice(0, 120))), OM.ui.btn('Вернуть в очередь', () => { OM.store.setMark(x.q.id, { excluded: false }); render(); }, 'sm ghost')))));
      }
    }
    render();
  }

  /* ================= адаптивная тренировка ================= */
  function adaptivePage(host) {
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Адаптивная тренировка', 'Задания подбираются автоматически: слабые темы, ошибки, пора повторить (интервальное повторение) и ещё не решённые задания.'));
      const resume = resumeBanner(host, render);
      if (resume) host.appendChild(resume);
      const settings = OM.store.settings();
      const ov = OM.analytics.overall();
      const exam = settings.examDate;
      const cfg = { n: settings.learnCount, unverified: settings.includeUnverified };
      const left = exam && exam > Date.now() ? U.daysBetween(Date.now(), exam) : null;
      const box = h('section', { class: 'card' },
        h('div', { class: 'stat-grid' },
          OM.ui.statCard('К повторению сейчас', String(Array.from(OM.progress.reviewIds()).length), 'ошибки и просроченные'),
          OM.ui.statCard('Новых заданий', String(OM.data.questions.filter((q) => q._scored && !OM.progress.state(q.id)).length), 'ещё не решались'),
          OM.ui.statCard('До экзамена', left !== null ? left + ' дн.' : 'не указано', left !== null ? 'интервалы сокращаются' : 'дату можно указать в настройках')));
      const nInp = h('input', { class: 'inp num sm', type: 'number', min: 3, max: 50, value: cfg.n });
      box.appendChild(h('div', { class: 'form-grid' }, OM.ui.field('Количество заданий', nInp)));
      box.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('Подобрать и начать', () => {
        const n = Math.max(3, Math.min(50, parseInt(nInp.value, 10) || 10));
        const picked = OM.adaptive.pick(n, { includeUnverified: cfg.unverified });
        if (!picked.length) { U.toast('Нет подходящих заданий', 'error'); return; }
        const reasons = {};
        picked.forEach((p) => { reasons[p.q.id] = p.reason; });
        startSession(host, { mode: 'adaptive', title: 'Адаптивная тренировка', qids: picked.map((p) => p.q.id), reasons }, { onExit: () => { location.hash = '#/adaptive'; render(); } });
      }, 'primary')));
      host.appendChild(box);
      const weak = OM.analytics.weakTopics(5);
      host.appendChild(OM.ui.card('Как работает подбор', h('ul', null,
        h('li', null, 'Приоритет у тем с низким освоением и у заданий, в которых были ошибки.'),
        h('li', null, 'Интервалы повторения: ошибка — сразу и на следующий день; частично верно — через 1 день; верно впервые — через 3 дня; повторно — через 7; устойчиво — через 14. При повторных ошибках интервал сокращается.'),
        h('li', null, 'Всегда добавляются ещё не решённые задания (до 40–80% набора), чтобы расширять охват.'),
        h('li', null, 'Если указана дата экзамена, интервалы сжимаются, а доля новых заданий растёт на последних двух неделях.'),
        h('li', null, 'Задания «Требует проверки» в адаптивный подбор не включаются.'))));
      if (weak.length) host.appendChild(OM.ui.card('Сейчас в приоритете', h('ul', null, weak.map((t) => h('li', null, h('strong', null, t.title), ' — ' + t.reasons.join('; '))))));
    }
    render();
  }

  /* ================= избранное ================= */
  function favoritesPage(host) {
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Избранное', 'Сохранённые важные и сложные задания.'));
      const resume = resumeBanner(host, render);
      if (resume) host.appendChild(resume);
      const favs = filterPool({ fav: true });
      if (!favs.length) { host.appendChild(OM.ui.empty('В избранном пока пусто', 'Нажмите «☆ В избранное» под любым заданием в тренировке или в банке заданий.', [OM.ui.link('Открыть банк заданий', '#/bank', 'primary')])); return; }
      const topicSel = OM.ui.select([{ value: '', label: 'Все темы' }].concat(Array.from(new Set(favs.map((q) => q.topic))).map((t) => ({ value: t, label: D().topicTitle(t) }))), favFilter.topic, (v) => { favFilter.topic = v; render(); }, 'Тема');
      const list = favs.filter((q) => !favFilter.topic || q.topic === favFilter.topic);
      host.appendChild(h('div', { class: 'card' }, h('div', { class: 'form-grid' }, OM.ui.field('Фильтр по теме', topicSel)),
        h('div', { class: 'btn-row' }, OM.ui.btn('Тренировать избранное (' + list.length + ')', () => startSession(host, { mode: 'favorites', title: 'Избранное', qids: U.shuffle(list).map((q) => q.id) }, { onExit: () => { location.hash = '#/favorites'; render(); } }), 'primary'))));
      list.forEach((q) => {
        host.appendChild(h('div', { class: 'err-row card' }, h('div', { class: 'err-main' }, OM.qui.badges(q), h('div', { class: 'err-text' }, U.richInline(q.text.length > 220 ? q.text.slice(0, 217) + '…' : q.text))),
          h('div', { class: 'btn-row' }, OM.ui.btn('Решить', () => startSession(host, { mode: 'favorites', title: 'Избранное', qids: [q.id] }, { onExit: () => { location.hash = '#/favorites'; render(); } }), 'sm primary'),
            OM.ui.btn('Убрать', () => { OM.store.setMark(q.id, { fav: false }); render(); }, 'sm ghost'))));
      });
    }
    render();
  }
  const favFilter = { topic: '' };

  OM.pages = OM.pages || {};
  Object.assign(OM.pages, { learn: learnPage, errors: errorsPage, adaptive: adaptivePage, favorites: favoritesPage });
})(window);
