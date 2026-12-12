/* OM Study — пробный экзамен */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  const TASK_TYPES = ['open', 'case', 'numeric', 'multi_numeric', 'interactive', 'table_fill', 'match'];
  const AUTO_ONLY = ['single', 'multi'];
  const PASS = 4;

  function weightFor(q, sim) {
    if (q.type === 'single') return 1;
    if (q.type === 'multi') return 2;
    if (sim) return 5;
    if (q.type === 'match' || q.type === 'table_fill') return 2;
    if (q.type === 'numeric') return 3;
    return 5;
  }

  function sample(pool, n) {
    const states = OM.progress.states();
    const items = pool.slice();
    const out = [];
    while (out.length < n && items.length) {
      const ws = items.map((q) => 1 / (1 + ((states[q.id] && states[q.id].n) || 0)));
      let r = Math.random() * U.sum(ws), i = 0;
      for (; i < items.length; i++) { r -= ws[i]; if (r <= 0) break; }
      out.push(items.splice(Math.min(i, items.length - 1), 1)[0]);
    }
    return out;
  }

  function createExam(variant, cfg) {
    const sim = variant === 'sim';
    const base = D().questions.filter((q) => (cfg.includeUnverified ? true : q._scored));
    let chosen = [];
    const short = [];
    if (sim) {
      const spec = D().examCfg.simulation;
      const singles = base.filter((q) => q.type === 'single');
      const multis = base.filter((q) => q.type === 'multi');
      const tasks = base.filter((q) => TASK_TYPES.includes(q.type));
      const s = sample(singles, spec.single.count), m = sample(multis, spec.multi.count), t = sample(tasks, spec.tasks.count);
      if (s.length < spec.single.count) short.push('закрытых с одним ответом: ' + s.length + ' из ' + spec.single.count);
      if (m.length < spec.multi.count) short.push('с множественным выбором: ' + m.length + ' из ' + spec.multi.count);
      if (t.length < spec.tasks.count) short.push('задач и открытых вопросов: ' + t.length + ' из ' + spec.tasks.count);
      chosen = s.concat(m, t);
    } else {
      const pool = OM.pool.filter({ lecture: '', difficulty: cfg.difficulty, origin: cfg.origin, type: cfg.types, excludeUnverified: !cfg.includeUnverified })
        .filter((q) => !cfg.topics.length || q._topics.some((t) => cfg.topics.includes(t)))
        .filter((q) => cfg.openCalc || AUTO_ONLY.includes(q.type));
      chosen = sample(pool, cfg.count);
      chosen = U.shuffle(chosen);
      if (chosen.length < cfg.count) short.push('по условиям найдено ' + chosen.length + ' из ' + cfg.count + ' заданий');
    }
    if (!chosen.length) return null;
    const now = Date.now();
    const id = U.uid('ex');
    const points = {}, optionOrders = {};
    chosen.forEach((q) => { points[q.id] = weightFor(q, sim); optionOrders[q.id] = OM.qui.makeOptionOrder(q, id + ':' + q.id); });
    const durationMs = cfg.minutes * 60000;
    return {
      id, variant, title: sim ? 'Симуляция экзамена ВШЭ (приблизительная)' : 'Настраиваемый экзамен', startedAt: now, durationMs, endsAt: now + durationMs,
      qids: chosen.map((q) => q.id), points, optionOrders, answers: {}, flags: {}, visited: {}, idx: 0, approx: sim, config: cfg, shortfall: short,
    };
  }

  /* ---------- подсчёт результатов ---------- */
  function scoreExam(ex, answers, selfMap) {
    const results = {};
    let raw = 0, max = 0, pending = 0;
    ex.qids.forEach((qid) => {
      const q = D().qById[qid];
      const w = ex.points[qid] || 1;
      max += w;
      if (!q) return;
      const a = JSON.parse(JSON.stringify(answers[qid] || {}));
      const self = selfMap && selfMap[qid];
      if (typeof self === 'number') a.self = self;
      const empty = OM.grading.emptyOf(q, a);
      let gr;
      if (empty && !(typeof a.self === 'number')) gr = { score: 0, result: 'wrong', detail: null, needsSelf: false };
      else gr = OM.grading.grade(q, a);
      const answered = !empty;
      const needsSelf = answered && gr.needsSelf;
      if (needsSelf) pending++;
      results[qid] = { score: gr.score, result: gr.result, answered, needsSelf, self: typeof self === 'number' ? self : undefined, weight: w };
      raw += gr.score * w;
    });
    return { results, raw, max, pending };
  }

  function finalizeExam(ex, timedOut) {
    const answers = ex.answers;
    const sc = scoreExam(ex, answers, {});
    const finishedAt = Date.now();
    const rec = {
      id: ex.id, variant: ex.variant, title: ex.title, startedAt: ex.startedAt, finishedAt, durationMs: ex.durationMs, usedMs: Math.min(finishedAt - ex.startedAt, ex.durationMs),
      qids: ex.qids, points: ex.points, optionOrders: ex.optionOrders, answers, flags: ex.flags, results: sc.results, rawPoints: sc.raw, maxPoints: sc.max,
      grade10: sc.max ? (10 * sc.raw) / sc.max : 0, preliminary: sc.pending > 0, pending: sc.pending, approx: ex.approx, timedOut: !!timedOut, config: ex.config, selfMap: {},
    };
    rec.passed = rec.grade10 >= PASS;
    // попытки по отвеченным заданиям (кроме ожидающих самооценки — они фиксируются после оценки)
    ex.qids.forEach((qid) => {
      const q = D().qById[qid];
      const r = sc.results[qid];
      if (!q || !r || !r.answered || r.needsSelf) return;
      OM.progress.record(q, { mode: 'exam', score: r.score, answer: answers[qid], timeMs: 0, session: ex.id });
    });
    OM.store.get('exams').push(rec);
    OM.store.commit('exams');
    OM.store.set('activeExam', null);
    return rec;
  }

  function recomputeRecord(rec) {
    const sc = scoreExam(rec, rec.answers, rec.selfMap || {});
    rec.results = sc.results; rec.rawPoints = sc.raw; rec.maxPoints = sc.max; rec.grade10 = sc.max ? (10 * sc.raw) / sc.max : 0; rec.pending = sc.pending; rec.preliminary = sc.pending > 0; rec.passed = rec.grade10 >= PASS;
  }

  /* ---------- страница выбора ---------- */
  const custom = { count: 15, minutes: 40, topics: [], difficulty: [1, 2, 3], origin: ['exam', 'new'], types: [], openCalc: true, includeUnverified: false };

  function examHome(host) {
    function render() {
      U.clear(host);
      const cfgSim = D().examCfg.simulation;
      host.appendChild(OM.ui.pageHeader('Пробный экзамен', 'Таймер, случайный подбор, без подсказок и без правильных ответов до завершения.'));
      const act = OM.store.get('activeExam');
      if (act) {
        const left = act.endsAt - Date.now();
        host.appendChild(h('div', { class: 'card resume' },
          h('div', null, h('strong', null, 'Есть незавершённый экзамен: '), act.title, h('span', { class: 'muted' }, ' — ' + (left > 0 ? 'осталось ' + U.fmtClock(left) : 'время истекло'))),
          h('div', { class: 'btn-row' }, OM.ui.btn(left > 0 ? 'Продолжить' : 'Показать результаты', () => { location.hash = '#/exam/run'; }, 'primary'),
            OM.ui.btn('Отказаться', () => U.confirmDialog('Отказаться от экзамена?', 'Результаты этой попытки не будут сохранены.', 'Отказаться', true).then((ok) => { if (ok) { OM.store.set('activeExam', null); render(); } }), 'ghost'))));
      }
      const ver = h('section', { class: 'card' }, h('h2', null, 'Вариант 1. Симуляция экзамена ВШЭ'),
        h('p', null, 'Структура по критериям курса (Лекция 1, слайд 21): ' + cfgSim.single.count + ' закрытых вопросов с одним ответом по ' + cfgSim.single.points + ' баллу, ' + cfgSim.multi.count + ' с множественным выбором по ' + cfgSim.multi.points + ' балла и ' + cfgSim.tasks.count + ' задач и открытых вопросов по ' + cfgSim.tasks.points + ' баллов — всего 50 первичных баллов. Оценка = баллы / 50 × 10, без округления; минимум для положительной оценки — 4 балла.'),
        h('div', { class: 'warn-box compact' }, '⚠ Приблизительная симуляция: продолжительность и точный набор заданий на настоящем экзамене в материалах не указаны, поэтому время задаётся вами (по умолчанию ' + cfgSim.defaultMinutes + ' мин). В экзамен попадают только проверенные задания.'));
      const minSim = h('input', { class: 'inp num sm', type: 'number', min: 5, max: 300, value: OM.store.settings().examMinutes || cfgSim.defaultMinutes, 'aria-label': 'Продолжительность, мин' });
      ver.appendChild(h('div', { class: 'form-grid' }, OM.ui.field('Продолжительность, мин', minSim)));
      ver.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('Начать симуляцию', () => {
        const mins = Math.max(5, Math.min(300, parseInt(minSim.value, 10) || cfgSim.defaultMinutes));
        OM.store.setSetting('examMinutes', mins);
        begin('sim', { minutes: mins, includeUnverified: false });
      }, 'primary')));
      host.appendChild(ver);

      // настраиваемый
      const cf = h('section', { class: 'card' }, h('h2', null, 'Вариант 2. Настраиваемый экзамен'));
      const grid = h('div', { class: 'form-grid' });
      grid.appendChild(OM.ui.field('Количество заданий', h('input', { class: 'inp num sm', type: 'number', min: 1, max: 100, value: custom.count, onchange: (e) => { custom.count = Math.max(1, Math.min(100, parseInt(e.target.value, 10) || 15)); } })));
      grid.appendChild(OM.ui.field('Продолжительность, мин', h('input', { class: 'inp num sm', type: 'number', min: 1, max: 300, value: custom.minutes, onchange: (e) => { custom.minutes = Math.max(1, Math.min(300, parseInt(e.target.value, 10) || 40)); } })));
      grid.appendChild(OM.ui.field('Сложность', OM.ui.checkGroup('Сложность', [{ value: '1', label: 'Базовый' }, { value: '2', label: 'Средний' }, { value: '3', label: 'Высокий' }], custom.difficulty.map(String), (v) => { custom.difficulty = v.map(Number); })));
      grid.appendChild(OM.ui.field('Происхождение', OM.ui.checkGroup('Происхождение', [{ value: 'exam', label: 'Из экзамена' }, { value: 'new', label: 'Новые задания' }], custom.origin, (v) => { custom.origin = v; })));
      grid.appendChild(OM.ui.field('Типы заданий', OM.ui.checkGroup('Типы', Object.keys(D().TYPE_LABEL).map((k) => ({ value: k, label: D().TYPE_LABEL[k] })), custom.types, (v) => { custom.types = v; }), 'Пусто — любые'));
      const tg = OM.ui.checkGroup('Темы', D().topics.lectures.flatMap((l) => l.topics.map((t) => ({ value: t.id, label: t.title }))), custom.topics, (v) => { custom.topics = v; });
      grid.appendChild(OM.ui.field('Темы', tg, 'Пусто — все темы'));
      cf.appendChild(grid);
      const mk = (label, key) => { const i = h('input', { type: 'checkbox' }); i.checked = custom[key]; i.addEventListener('change', () => { custom[key] = i.checked; }); return h('label', { class: 'chk' }, i, h('span', null, label)); };
      cf.appendChild(h('div', { class: 'fld' }, mk('Включать открытые, расчётные и интерактивные вопросы', 'openCalc'), mk('Включать непроверенные задания (не влияют на готовность)', 'includeUnverified')));
      cf.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('Начать экзамен', () => begin('custom', Object.assign({}, custom)), 'primary')));
      host.appendChild(cf);

      // история
      const exams = OM.store.get('exams').slice().reverse();
      const hist = h('section', { class: 'card' }, h('h2', null, 'История попыток'));
      if (!exams.length) hist.appendChild(h('p', { class: 'muted' }, 'Вы ещё не проходили пробные экзамены.'));
      else hist.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, ['Дата', 'Вариант', 'Заданий', 'Баллы', 'Оценка (10)', 'Статус', ''].map((x) => h('th', null, x)))),
        h('tbody', null, exams.map((e) => h('tr', null,
          h('td', null, U.fmtDateTime(e.finishedAt)), h('td', null, e.variant === 'sim' ? 'Симуляция' : 'Настраиваемый'), h('td', null, e.qids.length),
          h('td', null, U.fmtNum(e.rawPoints, 1) + ' / ' + e.maxPoints), h('td', null, h('strong', null, U.fmtNum(e.grade10, 2))),
          h('td', null, (e.preliminary ? 'предварительно · ' : '') + (e.passed ? 'зачтено (≥ 4)' : 'ниже 4')),
          h('td', null, h('a', { class: 'btn sm', href: '#/exam/review/' + e.id }, 'Разбор'))))))));
      host.appendChild(hist);
    }
    function begin(variant, cfg) {
      const go = () => {
        const ex = createExam(variant, cfg);
        if (!ex) { U.toast('Не найдено заданий по выбранным условиям', 'error'); return; }
        OM.store.set('activeExam', ex);
        location.hash = '#/exam/run';
      };
      if (OM.store.get('activeExam')) U.confirmDialog('Начать новый экзамен?', 'Текущий незавершённый экзамен будет потерян.', 'Начать новый', true).then((ok) => { if (ok) go(); });
      else go();
    }
    render();
  }

  /* ---------- прохождение ---------- */
  function examRun(host) {
    const ex = OM.store.get('activeExam');
    if (!ex) { location.hash = '#/exam'; return; }
    U.clear(host);
    const save = () => OM.store.set('activeExam', ex);
    let finished = false;

    const timerEl = h('div', { class: 'timer', role: 'timer', 'aria-label': 'Оставшееся время' });
    const head = h('div', { class: 'exam-head' });
    const nav = h('div', { class: 'qnav exam-nav', role: 'navigation', 'aria-label': 'Навигация по заданиям' });
    const body = h('div', { class: 'exam-body' });
    const foot = h('div', { class: 'session-foot' });
    host.appendChild(h('div', { class: 'exam-wrap' }, head, nav, body, foot));

    function answeredCount() { return ex.qids.filter((id) => ex.answers[id] && !OM.grading.emptyOf(D().qById[id], ex.answers[id])).length; }

    function tick() {
      const left = ex.endsAt - Date.now();
      timerEl.textContent = U.fmtClock(left);
      timerEl.classList.toggle('warn', left < 5 * 60000);
      if (left <= 0 && !finished) finish(true);
    }

    function renderHead() {
      U.clear(head);
      head.appendChild(h('div', null, h('strong', null, ex.title), h('div', { class: 'muted small' }, 'Отвечено ' + answeredCount() + ' из ' + ex.qids.length + ' · отмечено ' + Object.keys(ex.flags).filter((k) => ex.flags[k]).length)));
      head.appendChild(h('div', { class: 'exam-clock' }, OM.util.icon('clock'), timerEl));
      head.appendChild(OM.ui.btn('Завершить экзамен', () => askFinish(), 'primary'));
    }
    function renderNav() {
      U.clear(nav);
      ex.qids.forEach((id, i) => {
        const q = D().qById[id];
        const ans = q && ex.answers[id] && !OM.grading.emptyOf(q, ex.answers[id]);
        const cls = 'qdot' + (i === ex.idx ? ' cur' : '') + (ans ? ' done' : ' empty') + (ex.flags[id] ? ' flag' : '');
        nav.appendChild(h('button', { type: 'button', class: cls, 'aria-label': 'Задание ' + (i + 1) + ', ' + (ans ? 'есть ответ' : 'без ответа') + (ex.flags[id] ? ', отмечено' : ''), onclick: () => { go(i); } }, String(i + 1) + (ex.flags[id] ? '⚑' : '')));
      });
    }
    function go(i) { ex.idx = i; save(); renderQuestion(); }
    function renderQuestion() {
      renderHead(); renderNav();
      U.clear(body); U.clear(foot);
      const qid = ex.qids[ex.idx];
      const q = D().qById[qid];
      ex.visited[qid] = true;
      if (!q) { body.appendChild(h('div', { class: 'warn-box' }, 'Задание удалено из банка.')); }
      else {
        const wrap = h('div', { class: 'exam-qwrap' });
        wrap.appendChild(h('div', { class: 'exam-qhead' }, h('strong', null, 'Задание ' + (ex.idx + 1)), h('span', { class: 'badge' }, 'Баллов: ' + ex.points[qid]), h('span', { class: 'badge' }, D().TYPE_LABEL[q.type])));
        const card = OM.qui.createCard(q, { exam: true, mode: 'exam', optionOrder: ex.optionOrders[qid], initial: { answer: ex.answers[qid] || {} }, onChange: (a) => { ex.answers[qid] = a; save(); renderNav(); renderHead(); } });
        ex.answers[qid] = card.getAnswer();
        wrap.appendChild(card.el);
        body.appendChild(wrap);
        const flagBtn = h('button', { type: 'button', class: 'btn ghost', 'aria-pressed': ex.flags[qid] ? 'true' : 'false', onclick: () => { ex.flags[qid] = !ex.flags[qid]; save(); renderQuestion(); } }, ex.flags[qid] ? '⚑ Снять отметку' : '⚐ Отметить для возврата');
        const clearBtn = h('button', { type: 'button', class: 'btn ghost', onclick: () => { ex.answers[qid] = {}; save(); renderQuestion(); } }, 'Очистить ответ');
        foot.appendChild(h('div', { class: 'btn-row' }, flagBtn, clearBtn));
      }
      foot.appendChild(h('div', { class: 'btn-row' },
        OM.ui.btn('← Назад', () => { if (ex.idx > 0) go(ex.idx - 1); }, ''),
        OM.ui.btn('Далее →', () => { if (ex.idx < ex.qids.length - 1) go(ex.idx + 1); else askFinish(); }, 'primary')));
      save();
    }
    function askFinish() {
      const un = ex.qids.length - answeredCount();
      const fl = Object.keys(ex.flags).filter((k) => ex.flags[k]).length;
      const body2 = h('div', null, h('p', null, un ? 'Без ответа: ' + un + ' из ' + ex.qids.length + '.' : 'Вы ответили на все задания.'), fl ? h('p', null, 'Отмечено для возврата: ' + fl + '.') : null, h('p', { class: 'muted' }, 'После завершения изменить ответы нельзя.'));
      U.modal({ title: 'Завершить экзамен?', body: body2, actions: [{ label: 'Вернуться', value: false }, { label: 'Завершить', kind: 'primary', value: true }] }).then((ok) => { if (ok) finish(false); });
    }
    function finish(timedOut) {
      if (finished) return;
      finished = true;
      clearInterval(iv);
      const rec = finalizeExam(ex, timedOut);
      if (timedOut) U.toast('Время истекло — экзамен завершён автоматически', 'error');
      location.hash = '#/exam/review/' + rec.id;
    }
    const iv = setInterval(tick, 1000);
    OM.router.onLeave(() => clearInterval(iv));
    tick();
    if (finished) return;
    renderQuestion();
  }

  /* ---------- разбор ---------- */
  function examReview(host, id) {
    const rec = OM.store.get('exams').find((e) => e.id === id);
    U.clear(host);
    if (!rec) { host.appendChild(OM.ui.empty('Попытка не найдена', null, [OM.ui.link('К экзаменам', '#/exam', 'primary')])); return; }
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Разбор экзамена', rec.title + ' · ' + U.fmtDateTime(rec.finishedAt), [OM.ui.link('К экзаменам', '#/exam')]));
      const answered = rec.qids.filter((q) => rec.results[q] && rec.results[q].answered).length;
      const sum = h('section', { class: 'card summary' },
        h('div', { class: 'grade-line' }, h('div', { class: 'grade-big' }, U.fmtNum(rec.grade10, 2), h('span', { class: 'muted' }, ' / 10')),
          h('div', null, rec.preliminary ? h('span', { class: 'badge verif-needs_check' }, 'Предварительный результат: оцените открытые вопросы ниже (' + rec.pending + ')') : h('span', { class: 'badge verif-lecture' }, 'Итоговый результат'),
            h('div', null, rec.passed ? '✔ Не ниже порога положительной оценки (4)' : '✘ Ниже порога положительной оценки (4)'))),
        h('div', { class: 'stat-grid' },
          OM.ui.statCard('Баллы', U.fmtNum(rec.rawPoints, 1) + ' / ' + rec.maxPoints, ''), OM.ui.statCard('Отвечено', answered + ' из ' + rec.qids.length, ''),
          OM.ui.statCard('Время', U.fmtDur(rec.usedMs), rec.timedOut ? 'завершено по таймеру' : 'лимит ' + U.fmtDur(rec.durationMs))),
        rec.approx ? h('div', { class: 'muted small' }, 'Приблизительная симуляция: структура и баллы — по критериям курса (Лекция 1, слайд 21); продолжительность не подтверждена материалами.') : null,
        h('div', { class: 'muted small' }, 'Самооценка открытых вопросов менее объективна, чем автоматическая проверка. Оценка не гарантирует результата на настоящем экзамене.'));
      host.appendChild(sum);

      // по темам
      const byTopic = {};
      rec.qids.forEach((qid) => { const q = D().qById[qid]; const r = rec.results[qid]; if (!q || !r) return; const t = q.topic; const o = byTopic[t] || (byTopic[t] = { got: 0, max: 0 }); o.got += r.score * r.weight; o.max += r.weight; });
      host.appendChild(OM.ui.card('Результат по темам', h('div', { class: 'topic-res' }, Object.keys(byTopic).map((t) => { const pct = 100 * byTopic[t].got / byTopic[t].max; return h('div', { class: 'tt-row' }, h('span', null, D().topicTitle(t)), OM.ui.progressBar(pct, pct >= 75 ? 'green' : pct >= 45 ? 'yellow' : 'red', D().topicTitle(t)), h('span', { class: 'muted' }, U.fmtNum(pct, 0) + '%')); }))));

      rec.qids.forEach((qid, i) => {
        const q = D().qById[qid];
        const r = rec.results[qid];
        if (!q) return;
        const answer = JSON.parse(JSON.stringify(rec.answers[qid] || {}));
        if (rec.selfMap && typeof rec.selfMap[qid] === 'number') answer.self = rec.selfMap[qid];
        const empty = OM.grading.emptyOf(q, answer);
        const gr = empty && typeof answer.self !== 'number' ? { score: 0, result: 'wrong', detail: null, needsSelf: false } : OM.grading.grade(q, answer);
        const card = h('article', { class: 'qcard review' },
          h('div', { class: 'exam-qhead' }, h('strong', null, 'Задание ' + (i + 1)), h('span', { class: 'badge' }, U.fmtNum(r.score * r.weight, 2) + ' / ' + r.weight + ' б.'), rec.flags && rec.flags[qid] ? h('span', { class: 'badge' }, '⚑ отмечено') : null),
          OM.qui.badges(q), h('div', { class: 'qtext' }, U.rich(q.text)), q.attachments && q.attachments.length ? OM.qui.attachments(q) : null);
        if (empty && typeof answer.self !== 'number') card.appendChild(h('div', { class: 'result-banner wrong' }, h('strong', null, 'Нет ответа')));
        const fctx = { optionOrder: rec.optionOrders[qid] };
        if ((q.type === 'open' || q.type === 'case' || (q.type === 'interactive' && q.rubric)) && !empty) {
          fctx.onSelf = (lv) => {
            rec.selfMap = rec.selfMap || {}; rec.selfMap[qid] = lv;
            recomputeRecord(rec);
            const g2 = OM.grading.grade(q, Object.assign({}, answer, { self: lv }));
            const exAttempt = OM.store.get('attempts').find((a) => a.session === rec.id && a.qid === qid);
            if (exAttempt) OM.progress.updateAttemptSelf(exAttempt.id, g2.score, lv);
            else OM.progress.record(q, { mode: 'exam', score: g2.score, answer: rec.answers[qid], session: rec.id, self: lv });
            OM.store.commit('exams');
            render();
          };
        }
        card.appendChild(OM.qui.renderFeedback(q, answer, gr, fctx));
        host.appendChild(card);
      });
      host.appendChild(h('div', { class: 'btn-row' }, OM.ui.link('К экзаменам', '#/exam'), OM.ui.link('Работа над ошибками', '#/errors', 'primary')));
    }
    render();
  }

  OM.pages = OM.pages || {};
  OM.pages.exam = (host, route) => {
    if (route[0] === 'run') return examRun(host);
    if (route[0] === 'review') return examReview(host, route[1]);
    return examHome(host);
  };
})(window);
