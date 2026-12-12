/* OM Study — графики и страница «Статистика» */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h, svgEl } = U;

  /* ---------- графики (SVG) ---------- */
  function lineChart(points, opts) {
    // points: [{x: label, y: number, ts}] ; opts: {max, unit, height, label, fmtY}
    opts = opts || {};
    const W = 640, H = opts.height || 220, L = 40, R = 12, T = 14, B = 34;
    const pw = W - L - R, ph = H - T - B;
    const max = opts.max || Math.max(1, Math.ceil(Math.max.apply(null, points.map((p) => p.y))));
    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart line-chart', role: 'img', 'aria-label': opts.label || 'График' });
    for (let i = 0; i <= 4; i++) {
      const y = T + ph - (ph * i) / 4;
      svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }));
      svg.appendChild(svgEl('text', { x: L - 6, y: y + 4, class: 'axis', 'text-anchor': 'end' }, (opts.fmtY || ((v) => U.fmtNum(v, 1)))((max * i) / 4)));
    }
    if (!points.length) return svg;
    const n = points.length;
    const xAt = (i) => (n === 1 ? L + pw / 2 : L + (pw * i) / (n - 1));
    const yAt = (v) => T + ph - (ph * Math.min(v, max)) / max;
    let d = '';
    points.forEach((p, i) => { d += (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(p.y).toFixed(1); });
    svg.appendChild(svgEl('path', { d, class: 'cumline', fill: 'none' }));
    points.forEach((p, i) => {
      const c = svgEl('circle', { cx: xAt(i), cy: yAt(p.y), r: 3.5, class: 'cumdot' });
      c.appendChild(svgEl('title', null, p.x + ': ' + (opts.fmtY || ((v) => U.fmtNum(v, 1)))(p.y) + (p.note ? ' · ' + p.note : '')));
      svg.appendChild(c);
      if (n <= 12 || i % Math.ceil(n / 8) === 0 || i === n - 1) svg.appendChild(svgEl('text', { x: xAt(i), y: H - 10, class: 'axis small', 'text-anchor': 'middle' }, p.x));
    });
    return svg;
  }
  function barChart(points, opts) {
    opts = opts || {};
    const W = 640, H = opts.height || 180, L = 36, R = 12, T = 10, B = 30;
    const pw = W - L - R, ph = H - T - B;
    const max = Math.max(1, Math.max.apply(null, points.map((p) => p.y)));
    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart bar-chart', role: 'img', 'aria-label': opts.label || 'График' });
    svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: T + ph, y2: T + ph, class: 'axisline' }));
    svg.appendChild(svgEl('text', { x: L - 6, y: T + 8, class: 'axis', 'text-anchor': 'end' }, String(Math.round(max))));
    const bw = pw / Math.max(points.length, 1);
    points.forEach((p, i) => {
      const hh = (ph * p.y) / max;
      const r = svgEl('rect', { x: L + i * bw + bw * 0.15, y: T + ph - hh, width: bw * 0.7, height: hh, class: 'bar' });
      r.appendChild(svgEl('title', null, p.x + ': ' + p.y));
      svg.appendChild(r);
      if (points.length <= 14 || i % Math.ceil(points.length / 8) === 0) svg.appendChild(svgEl('text', { x: L + i * bw + bw / 2, y: H - 10, class: 'axis small', 'text-anchor': 'middle' }, p.x));
    });
    return svg;
  }
  function gauge(value) {
    // полукруговой индикатор готовности
    const R = 70, cx = 90, cy = 90;
    const svg = svgEl('svg', { viewBox: '0 0 180 110', class: 'gauge', role: 'img', 'aria-label': 'Ориентировочная готовность: ' + value + '%' });
    const arc = (pct) => { const a = Math.PI * (1 - pct / 100); return (cx + R * Math.cos(a)).toFixed(1) + ' ' + (cy - R * Math.sin(a)).toFixed(1); };
    svg.appendChild(svgEl('path', { d: 'M ' + (cx - R) + ' ' + cy + ' A ' + R + ' ' + R + ' 0 0 1 ' + (cx + R) + ' ' + cy, class: 'g-track', fill: 'none' }));
    if (value > 0) svg.appendChild(svgEl('path', { d: 'M ' + (cx - R) + ' ' + cy + ' A ' + R + ' ' + R + ' 0 ' + (value > 100 ? 1 : 0) + ' 1 ' + arc(Math.min(100, value)), class: 'g-fill ' + (value >= 75 ? 'green' : value >= 45 ? 'yellow' : 'red'), fill: 'none' }));
    svg.appendChild(svgEl('text', { x: cx, y: cy - 10, class: 'g-val', 'text-anchor': 'middle' }, value + '%'));
    return svg;
  }
  OM.charts = { lineChart, barChart, gauge };

  /* ---------- Статистика ---------- */
  const modeLabel = { learn: 'Обучение', exam: 'Экзамен', errors: 'Ошибки', adaptive: 'Адаптивная', favorites: 'Избранное', preexam: 'Перед экзаменом' };
  const histFilter = { mode: '', result: '' };
  let histPage = 0;

  function statsPage(host) {
    U.clear(host);
    host.appendChild(OM.ui.pageHeader('Статистика', 'Показатели считаются по проверенным заданиям. Попытки и уникальные задания учитываются раздельно.'));
    const ov = OM.analytics.overall();
    if (!OM.store.get('attempts').length) {
      host.appendChild(OM.ui.empty('Пока нет данных', 'Решите несколько заданий — здесь появятся динамика, точность и прогресс по темам.', [OM.ui.link('Начать обучение', '#/learn', 'primary')]));
      return;
    }
    host.appendChild(h('div', { class: 'stat-grid' },
      OM.ui.statCard('Попыток (ответов)', String(ov.attempts), 'всего проверенных ответов'),
      OM.ui.statCard('Уникальных заданий', ov.unique + ' / ' + ov.bankScored, 'решено хотя бы раз'),
      OM.ui.statCard('Освоено', String(ov.mastered), 'устойчиво верные ответы'),
      OM.ui.statCard('Верно / частично / неверно', ov.correct + ' / ' + ov.partial + ' / ' + ov.wrong, ov.accuracy !== null ? ov.accuracy + '% верных ответов' : ''),
      OM.ui.statCard('Среднее время решения', U.fmtDur(ov.avgTimeMs), 'общее время ' + U.fmtDur(ov.totalTimeMs)),
      OM.ui.statCard('На повторение', String(ov.review), 'ошибки и просроченные'),
      OM.ui.statCard('Пробных экзаменов', String(ov.exams), ov.avgExam !== null ? 'средняя оценка ' + U.fmtNum(ov.avgExam, 2) : '')));
    if (ov.bankUnverified) host.appendChild(h('p', { class: 'muted small' }, 'Не учтено в показателях: ' + ov.bankUnverified + ' заданий со статусом «Требует проверки».'));

    const tl = OM.analytics.timeline(30);
    const charts = h('div', { class: 'two-col' });
    charts.appendChild(OM.ui.card('Точность по дням, %', tl.length ? lineChart(tl.map((o) => ({ x: new Date(o.ts).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), y: Math.round(o.acc * 100), note: o.n + ' ответов' })), { max: 100, label: 'Точность по дням', fmtY: (v) => Math.round(v) + '%' }) : h('p', { class: 'muted' }, 'Нет данных')));
    charts.appendChild(OM.ui.card('Активность: ответов в день', tl.length ? barChart(tl.map((o) => ({ x: new Date(o.ts).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), y: o.n })), { label: 'Ответов в день' }) : h('p', { class: 'muted' }, 'Нет данных')));
    host.appendChild(charts);
    const ex = OM.analytics.examSeries();
    if (ex.length) host.appendChild(OM.ui.card('Оценки пробных экзаменов (из 10)', lineChart(ex.map((e, i) => ({ x: U.fmtDate(e.ts).slice(0, 5), y: e.grade, note: e.preliminary ? 'предварительно' : '' })), { max: 10, label: 'Оценки экзаменов' })));

    // темы
    const lec = OM.analytics.byLecture();
    const box = h('section', { class: 'card' }, h('h2', null, 'Освоение по лекциям, темам и подтемам'));
    box.appendChild(h('p', { class: 'muted small' }, 'Пороги: ≥ ' + OM.analytics.GREEN + '% — высокий уровень, ' + OM.analytics.YELLOW + '–' + (OM.analytics.GREEN - 1) + '% — нужно закрепление, < ' + OM.analytics.YELLOW + '% — недостаточно. Серый — тема ещё не изучалась.'));
    const tbl = (rows, level) => h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl stat-tbl' },
      h('thead', null, h('tr', null, ['', 'Освоение', 'Заданий', 'Пройдено', 'Точность', 'Ошибок', 'Повторить'].map((x) => h('th', null, x)))),
      h('tbody', null, rows.map((r) => h('tr', { class: 'lvl' + level }, h('td', null, r.title), h('td', null, h('div', { class: 'cell-flex' }, OM.ui.progressBar(r.mastery, r.status.key, 'Освоение: ' + r.title), h('span', null, r.mastery + '%'), OM.ui.statusBadge(r.status))),
        h('td', null, r.available), h('td', null, r.attempted), h('td', null, r.accuracy === null ? '—' : r.accuracy + '%'), h('td', null, r.errors), h('td', null, r.review))))));
    lec.forEach((L) => {
      const det = h('details', { class: 'tt-lecture' }, h('summary', null, h('span', { class: 'tt-title' }, OM.data.lectureTitle(L.id)), h('span', { class: 'tt-meta' }, L.mastery + '%'), OM.ui.statusBadge(L.status)));
      L.topics.forEach((T) => {
        det.appendChild(h('details', { class: 'tt-topic-d' }, h('summary', null, h('strong', null, T.title), ' ', h('span', { class: 'tt-meta' }, T.mastery + '%'), OM.ui.statusBadge(T.status)), tbl(T.subs.length ? T.subs : [T], 3)));
      });
      box.appendChild(det);
    });
    host.appendChild(box);

    // история попыток
    const hist = h('section', { class: 'card' }, h('h2', null, 'История попыток'));
    const modes = [{ value: '', label: 'Все режимы' }].concat(Object.keys(modeLabel).map((k) => ({ value: k, label: modeLabel[k] })));
    const results = [{ value: '', label: 'Любой результат' }, { value: 'correct', label: 'Верно' }, { value: 'partial', label: 'Частично' }, { value: 'wrong', label: 'Неверно' }];
    const listHost = h('div');
    const draw = () => {
      U.clear(listHost);
      let att = OM.store.get('attempts').slice().reverse();
      if (histFilter.mode) att = att.filter((a) => a.mode === histFilter.mode);
      if (histFilter.result) att = att.filter((a) => (a.result === 'skipped' ? 'wrong' : a.result) === histFilter.result);
      const per = 20;
      const pages = Math.max(1, Math.ceil(att.length / per));
      if (histPage >= pages) histPage = pages - 1;
      listHost.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, ['Дата', 'Задание', 'Режим', 'Балл', 'Результат', 'Время', ''].map((x) => h('th', null, x)))),
        h('tbody', null, att.slice(histPage * per, histPage * per + per).map((a) => {
          const q = OM.data.qById[a.qid];
          return h('tr', null, h('td', null, U.fmtDateTime(a.ts)), h('td', null, a.qid + (q ? '' : ' (удалено)')), h('td', null, modeLabel[a.mode] || a.mode), h('td', null, Math.round(a.score * 100) + '%'),
            h('td', null, { correct: '✔ верно', partial: '◐ частично', wrong: '✘ неверно', skipped: '✘ пропуск' }[a.result] || a.result), h('td', null, a.timeMs ? U.fmtDur(a.timeMs) : '—'),
            h('td', null, q ? OM.ui.btn('Просмотр', () => showAttempt(a, q), 'sm') : null));
        })))));
      if (pages > 1) listHost.appendChild(h('div', { class: 'pager' }, OM.ui.btn('←', () => { histPage = Math.max(0, histPage - 1); draw(); }, ''), h('span', { class: 'muted' }, (histPage + 1) + ' / ' + pages), OM.ui.btn('→', () => { histPage = Math.min(pages - 1, histPage + 1); draw(); }, '')));
    };
    hist.appendChild(h('div', { class: 'form-grid' }, OM.ui.field('Режим', OM.ui.select(modes, histFilter.mode, (v) => { histFilter.mode = v; histPage = 0; draw(); }, 'Режим')), OM.ui.field('Результат', OM.ui.select(results, histFilter.result, (v) => { histFilter.result = v; histPage = 0; draw(); }, 'Результат'))));
    hist.appendChild(listHost);
    host.appendChild(hist);
    draw();
  }

  function showAttempt(a, q) {
    const ans = a.answer || {};
    const withSelf = Object.assign({}, ans);
    if (typeof a.self === 'number') withSelf.self = a.self;
    const gr = OM.grading.grade(q, withSelf);
    const body = h('div', { class: 'attempt-view' }, OM.qui.badges(q), h('div', { class: 'qtext' }, U.rich(q.text)), q.attachments && q.attachments.length ? OM.qui.attachments(q) : null,
      h('div', { class: 'muted small' }, U.fmtDateTime(a.ts) + ' · балл ' + Math.round(a.score * 100) + '%' + (a.hint ? ' · использована подсказка' : '')),
      OM.qui.renderFeedback(q, ans, Object.assign({}, gr, { score: a.score, result: a.result === 'skipped' ? 'wrong' : a.result, needsSelf: false }), { optionOrder: null }));
    U.modal({ title: 'Попытка · ' + q.id, body, actions: [{ label: 'Закрыть', value: true }] });
  }

  OM.pages = OM.pages || {};
  OM.pages.stats = statsPage;
})(window);
