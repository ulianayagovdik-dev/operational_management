/* OM Study — интерактивные упражнения: Парето, мощность и узкое место, такт, КПСЦ, Исикава, А3 */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h, svgEl } = U;

  const unitToMin = { 'сек': 1 / 60, 'с': 1 / 60, 'мин': 1, 'ч': 60, 'час': 60 };
  const toMin = (v, unit) => v * (unitToMin[unit] || 1);
  const fromMin = (v, unit) => v / (unitToMin[unit] || 1);

  function numField(value, onInput, opts) {
    opts = opts || {};
    const inp = h('input', { type: 'text', inputmode: 'decimal', class: 'inp num sm', value: String(value === undefined ? '' : value), 'aria-label': opts.label || 'значение', autocomplete: 'off' });
    inp.addEventListener('input', () => onInput(inp.value));
    return inp;
  }
  const fmt = (n, d) => U.fmtNum(n, d === undefined ? 2 : d);

  /* =============== ПАРЕТО =============== */
  function paretoSort(causes) {
    const idx = causes.map((c, i) => ({ c, i }));
    const isOther = (n) => /проч|друг|остальн/i.test(n || '');
    idx.sort((a, b) => (isOther(a.c.name) - isOther(b.c.name)) || (b.c.count - a.c.count) || (a.i - b.i));
    return idx.map((x) => x.i);
  }
  function paretoCalc(config) {
    const causes = config.causes;
    const total = U.sum(causes.map((c) => c.count));
    const order = paretoSort(causes); // порядок индексов по убыванию
    const rankOf = {};
    let cum = 0;
    const rows = order.map((i, pos) => {
      cum += causes[i].count;
      rankOf[i] = pos + 1;
      return { i, rank: pos + 1, name: causes[i].name, count: causes[i].count, share: (100 * causes[i].count) / total, cum: (100 * cum) / total };
    });
    const th = config.threshold || 80;
    const k = (rows.find((r) => r.cum >= th - 1e-9) || rows[rows.length - 1]).rank;
    const topN = Math.max(1, Math.ceil(0.2 * causes.length));
    const cumTop = rows[Math.min(topN, rows.length) - 1].cum;
    const conforms = typeof config.conforms === 'boolean' ? config.conforms : cumTop >= th - 10;
    return { total, rows, k, topN, cumTop, conforms, th, rankOf };
  }
  function displayOrder(q, n) {
    const rng = U.mulberry32(U.hashStr(q.id || 'pareto'));
    return U.shuffle(Array.from({ length: n }, (_, i) => i), rng);
  }

  function paretoChart(rows, th, unit) {
    const W = 640, H = 300, L = 48, R = 44, T = 18, B = 78;
    const pw = W - L - R, ph = H - T - B;
    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart pareto-chart', role: 'img', 'aria-label': 'Диаграмма Парето' });
    const maxC = Math.max.apply(null, rows.map((r) => r.count)) || 1;
    const total = U.sum(rows.map((r) => r.count));
    const bw = pw / rows.length;
    // оси и сетка (правая шкала — накопленный %)
    for (let p = 0; p <= 100; p += 20) {
      const y = T + ph - (ph * p) / 100;
      svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid' }));
      svg.appendChild(svgEl('text', { x: W - R + 6, y: y + 4, class: 'axis' }, p + '%'));
    }
    const yThr = T + ph - (ph * th) / 100;
    rows.forEach((r, i) => {
      const hh = (ph * r.count) / total; // столбец на шкале 0..100% от суммы
      const x = L + i * bw + bw * 0.12;
      svg.appendChild(svgEl('rect', { x, y: T + ph - hh, width: bw * 0.76, height: hh, class: 'bar' + (r.cum - r.share < th ? ' vital' : '') }));
      svg.appendChild(svgEl('text', { x: x + bw * 0.38, y: T + ph - hh - 4, class: 'axis', 'text-anchor': 'middle' }, fmt(r.share, 0) + '%'));
      const lbl = r.name.length > 14 ? r.name.slice(0, 13) + '…' : r.name;
      const t = svgEl('text', { x: x + bw * 0.38, y: T + ph + 12, class: 'axis small', 'text-anchor': 'end', transform: 'rotate(-35 ' + (x + bw * 0.38) + ' ' + (T + ph + 12) + ')' }, lbl);
      t.appendChild(svgEl('title', null, r.name));
      svg.appendChild(t);
    });
    let d = '';
    rows.forEach((r, i) => {
      const x = L + i * bw + bw * 0.5;
      const y = T + ph - (ph * r.cum) / 100;
      d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    });
    svg.appendChild(svgEl('path', { d, class: 'cumline', fill: 'none' }));
    rows.forEach((r, i) => svg.appendChild(svgEl('circle', { cx: L + i * bw + bw * 0.5, cy: T + ph - (ph * r.cum) / 100, r: 3, class: 'cumdot' })));
    svg.appendChild(svgEl('line', { x1: L, x2: W - R, y1: yThr, y2: yThr, class: 'thr' }));
    svg.appendChild(svgEl('text', { x: L + 4, y: yThr - 4, class: 'axis thrlbl' }, 'порог ' + th + '%'));
    svg.appendChild(svgEl('line', { x1: L, x2: L, y1: T, y2: T + ph, class: 'axisline' }));
    svg.appendChild(svgEl('text', { x: 4, y: 12, class: 'axis' }, 'доля от суммы, % (столбцы)'));
    return svg;
  }

  function mountPareto(q, answer, emit) {
    const cfg = q.interactive.config;
    const n = cfg.causes.length;
    const calc = paretoCalc(cfg);
    const order = displayOrder(q, n);
    const w = answer.widget;
    ['rank', 'share', 'cum'].forEach((k) => { w[k] = w[k] || {}; });
    const root = h('div', { class: 'widget pareto' });
    root.appendChild(h('div', { class: 'w-title' }, cfg.title || 'Диаграмма Парето'));
    root.appendChild(h('div', { class: 'muted' }, 'Для каждой причины укажите ранг (1 — самая частая), долю от суммы и накопленный % при сортировке по убыванию. «Прочие» ставьте последними. Всего: ' + fmt(calc.total, 0) + ' ' + (cfg.unit || '') + '.'));
    const inputs = [];
    const body = h('tbody');
    order.forEach((ci) => {
      const c = cfg.causes[ci];
      const mk = (key, ph) => { const i = numField(w[key][ci] || '', (v) => { w[key][ci] = v; emit(); refreshChart(); }, { label: key + ' — ' + c.name }); i.placeholder = ph; inputs.push(i); return i; };
      body.appendChild(h('tr', null, h('td', null, c.name), h('td', { class: 'num' }, fmt(c.count, 0)), h('td', null, mk('rank', '№')), h('td', null, mk('share', '%')), h('td', null, mk('cum', '%'))));
    });
    root.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', null, 'Причина'), h('th', null, 'Кол-во'), h('th', null, 'Ранг'), h('th', null, 'Доля, %'), h('th', null, 'Накопленный, %'))), body)));
    // вывод
    const kInp = numField(w.k || '', (v) => { w.k = v; emit(); }, { label: 'число причин до порога' });
    inputs.push(kInp);
    const sel = h('select', { class: 'inp', 'aria-label': 'Вывод о соответствии принципу Парето', onchange: (e) => { w.conc = e.target.value; emit(); } },
      h('option', { value: '' }, '— выберите вывод —'),
      h('option', { value: 'yes' }, 'Соответствует принципу Парето (80/20)'),
      h('option', { value: 'no' }, 'Не соответствует принципу Парето (80/20)'));
    sel.value = w.conc || '';
    inputs.push(sel);
    root.appendChild(h('div', { class: 'part-row' }, h('label', null, 'Сколько причин нужно, чтобы накопленный итог достиг ' + calc.th + '% (минимальное число)?'), h('div', { class: 'part-input' }, kInp)));
    root.appendChild(h('div', { class: 'part-row' }, h('label', null, 'Вывод о соответствии принципу Парето (норматив — 80% последствий от ~20% причин)'), h('div', { class: 'part-input' }, sel)));
    const chartHost = h('div', { class: 'chart-host' });
    root.appendChild(h('div', { class: 'muted' }, 'Диаграмма строится автоматически по вашим рангам (когда они заполнены корректно).'));
    root.appendChild(chartHost);
    function refreshChart() {
      U.clear(chartHost);
      const ranks = cfg.causes.map((_, i) => parseInt(w.rank[i], 10));
      const ok = ranks.every((r) => r >= 1 && r <= n) && new Set(ranks).size === n;
      if (!ok) return;
      const sorted = cfg.causes.map((c, i) => ({ c, r: ranks[i] })).sort((a, b) => a.r - b.r);
      const total = calc.total;
      let cum = 0;
      const rows = sorted.map((s) => { cum += s.c.count; return { name: s.c.name, count: s.c.count, share: (100 * s.c.count) / total, cum: (100 * cum) / total }; });
      chartHost.appendChild(paretoChart(rows, calc.th, cfg.unit));
    }
    refreshChart();
    return { el: root, lock: (v) => inputs.forEach((i) => { i.disabled = v; }) };
  }

  function gradePareto(q, a) {
    const cfg = q.interactive.config;
    const calc = paretoCalc(cfg);
    const w = (a && a.widget) || {};
    const det = [];
    const n = cfg.causes.length;
    const countsAt = {};
    calc.rows.forEach((r) => { (countsAt[r.count] = countsAt[r.count] || []).push(r); });
    cfg.causes.forEach((c, i) => {
      const tied = countsAt[c.count];
      const allowRank = tied.map((r) => r.rank);
      const rGiven = parseInt(w.rank && w.rank[i], 10);
      det.push({ id: 'rank' + i, label: 'Ранг: ' + c.name, ok: allowRank.includes(rGiven), expected: allowRank.length > 1 ? allowRank.join(' или ') : allowRank[0], given: (w.rank && w.rank[i]) || '' });
      const sGiven = U.parseNum(w.share && w.share[i]);
      const expShare = (100 * c.count) / calc.total;
      det.push({ id: 'share' + i, label: 'Доля, %: ' + c.name, ok: isFinite(sGiven) && Math.abs(sGiven - expShare) <= 0.15, expected: Math.round(expShare * 100) / 100, given: (w.share && w.share[i]) || '', unit: '%' });
      const cGiven = U.parseNum(w.cum && w.cum[i]);
      const allowCum = tied.map((r) => r.cum);
      det.push({ id: 'cum' + i, label: 'Накопленный %: ' + c.name, ok: isFinite(cGiven) && allowCum.some((x) => Math.abs(cGiven - x) <= 0.25), expected: allowCum.length > 1 ? allowCum.map((x) => Math.round(x * 100) / 100).join(' или ') : Math.round(allowCum[0] * 100) / 100, given: (w.cum && w.cum[i]) || '', unit: '%' });
    });
    const kGiven = U.parseNum(w.k);
    det.push({ id: 'k', label: 'Число причин до порога ' + calc.th + '%', ok: kGiven === calc.k, expected: calc.k, given: w.k || '' });
    det.push({ id: 'conc', label: 'Вывод о соответствии принципу Парето', ok: (w.conc === 'yes') === calc.conforms && !!w.conc, expected: calc.conforms ? 'соответствует' : 'не соответствует', given: w.conc === 'yes' ? 'соответствует' : w.conc === 'no' ? 'не соответствует' : '' });
    const score = det.filter((d) => d.ok).length / det.length;
    return { score, detail: det };
  }

  function paretoFeedback(q, answer, grade) {
    const cfg = q.interactive.config;
    const calc = paretoCalc(cfg);
    const box = h('div', { class: 'fb-block' }, h('h4', null, 'Проверка расчётов'));
    box.appendChild(OM.qui.partsTable(grade.detail));
    box.appendChild(h('h4', null, 'Правильная таблица данных для диаграммы'));
    box.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, ['№', 'Причина', 'Кол-во', 'Доля, %', 'Накопленный, %'].map((x) => h('th', null, x)))),
      h('tbody', null, calc.rows.map((r) => h('tr', { class: r.cum - r.share < calc.th ? 'vital' : '' }, h('td', null, r.rank), h('td', null, r.name), h('td', { class: 'num' }, fmt(r.count, 0)), h('td', { class: 'num' }, fmt(r.share, 1)), h('td', { class: 'num' }, fmt(r.cum, 1))))))));
    box.appendChild(paretoChart(calc.rows, calc.th, cfg.unit));
    box.appendChild(h('div', { class: 'muted' }, 'Порог ' + calc.th + '% достигается на ' + calc.k + '-й причине из ' + cfg.causes.length + '. Выделены «жизненно важные» причины до порога.'));
    return box;
  }

  /* =============== БУТЫЛОЧНОЕ ГОРЛЫШКО =============== */
  function mountBottleneck(q, answer, emit, ctx, sandboxCfg) {
    const cfg0 = sandboxCfg || q.interactive.config;
    const unit = cfg0.timeUnit || 'мин';
    let ops = cfg0.operations.map((o) => ({ name: o.name, time: o.time, workers: o.workers || 1 }));
    let demand = cfg0.demandPerPeriod, hours = cfg0.periodHours;
    let revealed = !!sandboxCfg;
    const root = h('div', { class: 'widget bottleneck' });
    root.appendChild(h('div', { class: 'w-title' }, cfg0.title || 'Мощность процесса и узкое место'));
    const introEl = h('div', { class: 'muted' });
    root.appendChild(introEl);
    const tbody = h('tbody');
    const sum = h('div', { class: 'w-summary' });
    const inputs = [];
    function calc() {
      const rows = ops.map((o) => {
        const tm = toMin(parseFloat(String(o.time).replace(',', '.')), unit);
        const wk = parseFloat(String(o.workers).replace(',', '.'));
        const cap = tm > 0 && wk > 0 ? (wk * 60) / tm : NaN;
        return { o, cap };
      });
      const valid = rows.filter((r) => isFinite(r.cap));
      const min = valid.length ? Math.min.apply(null, valid.map((r) => r.cap)) : NaN;
      const max = valid.length ? Math.max.apply(null, valid.map((r) => r.cap)) : 1;
      return { rows, min, max };
    }
    const headRow = h('tr');
    function render() {
      const c = calc();
      U.clear(tbody); U.clear(headRow);
      introEl.textContent = revealed ? 'Меняйте время операций и число исполнителей, чтобы увидеть, как меняется мощность всего процесса. Мощность операции = исполнители × 60 / время (в минутах) [ед./ч].' : 'Исходные данные процесса. Рассчитайте показатели самостоятельно и введите ответы ниже; расчёт и моделирование улучшений станут доступны после проверки.';
      ['Операция', 'Время на ед.', 'Исполн.'].concat(revealed ? ['Мощность, ед./ч', 'Относительная мощность'] : []).forEach((t) => headRow.appendChild(h('th', null, t)));
      c.rows.forEach((r, i) => {
        const bottleneck = revealed && isFinite(r.cap) && Math.abs(r.cap - c.min) < 1e-9;
        const tin = numField(r.o.time, (v) => { r.o.time = v; update(); }, { label: 'Время: ' + r.o.name });
        const win = numField(r.o.workers, (v) => { r.o.workers = v; update(); }, { label: 'Исполнители: ' + r.o.name });
        if (!revealed) { tin.disabled = true; win.disabled = true; }
        inputs.push(tin, win);
        const pct = isFinite(r.cap) ? Math.max(2, (100 * r.cap) / (c.max || 1)) : 0;
        const tr = h('tr', { class: bottleneck ? 'bn' : '' },
          h('td', null, r.o.name, bottleneck ? h('span', { class: 'tag bn-tag' }, 'узкое место') : null),
          h('td', null, h('span', { class: 'cell-flex' }, tin, h('span', { class: 'unit' }, unit))),
          h('td', null, win));
        if (revealed) {
          tr.appendChild(h('td', { class: 'num' }, isFinite(r.cap) ? fmt(r.cap, 2) : '—'));
          tr.appendChild(h('td', { class: 'barcell' }, h('div', { class: 'loadbar' }, h('div', { class: 'loadfill' + (bottleneck ? ' bn' : ''), style: { width: pct + '%' } }))));
        }
        tbody.appendChild(tr);
      });
      renderSummary(c);
    }
    function renderSummary(c) {
      U.clear(sum);
      sum.hidden = !revealed;
      if (!revealed) return;
      if (!isFinite(c.min)) { sum.appendChild(h('div', { class: 'warn-box compact' }, 'Введите положительные числа для времени и исполнителей.')); return; }
      const lines = [h('div', null, h('strong', null, 'Мощность процесса: '), fmt(c.min, 2) + ' ед./ч (мощность самой медленной операции)')];
      if (hours) lines.push(h('div', null, 'За период (' + hours + ' ч): ' + fmt(c.min * hours, 1) + ' ед.'));
      if (demand && hours) {
        const dph = demand / hours;
        const takt = 60 / dph;
        lines.push(h('div', null, 'Спрос: ' + demand + ' ед. за ' + hours + ' ч = ' + fmt(dph, 2) + ' ед./ч; время такта = ' + fmt(takt, 2) + ' мин/ед.'));
        const ok = c.min + 1e-9 >= dph;
        lines.push(h('div', { class: ok ? 'good' : 'bad-t' }, ok ? '✔ Мощность покрывает спрос' : '✘ Мощности не хватает: ' + fmt(dph - c.min, 2) + ' ед./ч (' + fmt((dph - c.min) * hours, 1) + ' ед. за период)'));
      }
      sum.appendChild(h('div', null, lines));
    }
    function update() { if (!revealed) return; const c = calc(); const rowsEls = tbody.querySelectorAll('tr'); c.rows.forEach((r, i) => {
      const bottleneck = isFinite(r.cap) && Math.abs(r.cap - c.min) < 1e-9;
      const tr = rowsEls[i]; tr.className = bottleneck ? 'bn' : '';
      tr.children[3].textContent = isFinite(r.cap) ? fmt(r.cap, 2) : '—';
      const f = tr.querySelector('.loadfill'); f.style.width = (isFinite(r.cap) ? Math.max(2, (100 * r.cap) / (c.max || 1)) : 0) + '%'; f.className = 'loadfill' + (bottleneck ? ' bn' : '');
      const first = tr.children[0]; const tag = first.querySelector('.tag'); if (bottleneck && !tag) first.appendChild(h('span', { class: 'tag bn-tag' }, 'узкое место')); if (!bottleneck && tag) tag.remove();
    }); renderSummary(c); }
    root.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl bn-table' },
      h('thead', null, headRow), tbody)));
    root.appendChild(sum);
    const btns = h('div', { class: 'btn-row' });
    if (cfg0.improve) {
      btns.appendChild(h('button', { type: 'button', class: 'btn sm', onclick: () => {
        const o = ops.find((x) => x.name === cfg0.improve.operation);
        if (o) { o.time = cfg0.improve.newTime; render(); }
      } }, 'Применить улучшение: ' + cfg0.improve.operation + ' → ' + cfg0.improve.newTime + ' ' + unit));
    }
    btns.appendChild(h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { ops = cfg0.operations.map((o) => ({ name: o.name, time: o.time, workers: o.workers || 1 })); render(); } }, 'Сбросить значения'));
    root.appendChild(btns);
    btns.hidden = !revealed;
    render();
    return { el: root, lock: (v) => { if (v && !revealed) { revealed = true; btns.hidden = false; render(); } } };
  }

  /* =============== ТАКТ =============== */
  function mountTakt(q, answer, emit, ctx, sandboxCfg) {
    const cfg = sandboxCfg || q.interactive.config;
    const unit = cfg.timeUnit || 'мин';
    const st = { shift: cfg.shiftMinutes, brk: cfg.breakMinutes || 0, shifts: cfg.shifts || 1, demand: cfg.demand, cycle: cfg.cycleTime };
    let revealed = !!sandboxCfg;
    const root = h('div', { class: 'widget takt' });
    root.appendChild(h('div', { class: 'w-title' }, cfg.title || 'Время такта и время цикла'));
    const introT = h('div', { class: 'muted' });
    root.appendChild(introT);
    const out = h('div', { class: 'w-summary' });
    const grid = h('div', { class: 'grid2' });
    const field = (label, key, suffix) => h('label', { class: 'fld' }, h('span', null, label), h('span', { class: 'cell-flex' }, numField(st[key], (v) => { st[key] = v; calc(); }, { label }), suffix ? h('span', { class: 'unit' }, suffix) : null));
    grid.appendChild(field('Длительность смены', 'shift', 'мин'));
    grid.appendChild(field('Перерывы / простои за смену', 'brk', 'мин'));
    grid.appendChild(field('Число смен', 'shifts', ''));
    grid.appendChild(field('Спрос за период', 'demand', 'ед.'));
    grid.appendChild(field('Время цикла', 'cycle', unit));
    root.appendChild(grid);
    root.appendChild(out);
    function calc() {
      U.clear(out);
      introT.textContent = revealed ? 'Время такта = доступное рабочее время / спрос клиентов. Время цикла сравнивается с тактом: если цикл > такта, процесс не успевает за спросом. Меняйте значения и наблюдайте результат.' : 'Исходные данные. Рассчитайте время такта и остальные показатели самостоятельно и введите ответы ниже; автоматический расчёт появится после проверки.';
      out.hidden = !revealed;
      if (!revealed) return;
      const p = (v) => parseFloat(String(v).replace(',', '.'));
      const avail = (p(st.shift) - p(st.brk)) * p(st.shifts);
      const demand = p(st.demand), cycle = p(st.cycle);
      if (![avail, demand].every(isFinite) || avail <= 0 || demand <= 0) { out.appendChild(h('div', { class: 'warn-box compact' }, 'Введите положительные значения смены, перерывов, числа смен и спроса.')); return; }
      const taktMin = avail / demand;
      const takt = fromMin(taktMin, unit);
      out.appendChild(h('div', null, h('strong', null, 'Доступное время: '), '(' + p(st.shift) + ' − ' + p(st.brk) + ') × ' + p(st.shifts) + ' = ' + fmt(avail, 1) + ' мин'));
      out.appendChild(h('div', null, h('strong', null, 'Время такта: '), fmt(avail, 1) + ' / ' + fmt(demand, 0) + ' = ' + fmt(takt, 2) + ' ' + unit + '/ед.'));
      if (isFinite(cycle) && cycle > 0) {
        const cap = avail / toMin(cycle, unit);
        out.appendChild(h('div', null, h('strong', null, 'Мощность при цикле ' + fmt(cycle, 2) + ' ' + unit + ': '), fmt(cap, 1) + ' ед. за период'));
        const ok = cycle <= takt + 1e-9;
        out.appendChild(h('div', { class: ok ? 'good' : 'bad-t' }, ok ? '✔ Время цикла ≤ такта — процесс успевает за спросом' : '✘ Время цикла > такта — не хватает ' + fmt(demand - cap, 1) + ' ед. за период'));
      }
    }
    calc();
    return { el: root, lock: (v) => { if (v && !revealed) { revealed = true; calc(); } } };
  }

  /* =============== КПСЦ / VSM =============== */
  function mountVsm(q, answer, emit, ctx, sandboxCfg) {
    const cfg = sandboxCfg || q.interactive.config;
    const unit = cfg.unit || 'мин';
    const steps = cfg.steps.map((s) => ({ name: s.name, time: s.time, kind: s.kind || 'work', cls: s.class || (s.kind === 'wait' ? 'NVA' : 'VA'), wip: s.wip }));
    let revealed = !!sandboxCfg;
    const root = h('div', { class: 'widget vsm' });
    root.appendChild(h('div', { class: 'w-title' }, cfg.title || 'Карта потока создания ценности'));
    root.appendChild(h('div', { class: 'muted' }, 'Этапы процесса слева направо (▭ — работа, ▲ — ожидание, ⚙ — наладка). VA — создаёт ценность, SVA — необходимо, но ценности не добавляет, NVA — потери.' + (sandboxCfg ? ' Меняйте время и класс, чтобы увидеть, как меняются показатели.' : ' Показатели рассчитайте самостоятельно; автоматический расчёт и моделирование появятся после проверки.')));
    const flow = h('div', { class: 'vsm-flow', role: 'list' });
    const tl = h('div', { class: 'vsm-timeline', 'aria-label': 'Шкала времени' });
    const sum = h('div', { class: 'w-summary' });
    steps.forEach((s, i) => {
      const clsSel = h('select', { class: 'inp sm', 'aria-label': 'Класс: ' + s.name, onchange: (e) => { s.cls = e.target.value; update(); } }, ['VA', 'SVA', 'NVA'].map((c) => h('option', { value: c }, c)));
      clsSel.value = s.cls;
      const tin = numField(s.time, (v) => { s.time = v; update(); }, { label: 'Время: ' + s.name });
      s._cls = clsSel;
      const box = h('div', { class: 'vsm-step kind-' + s.kind, role: 'listitem' },
        h('div', { class: 'vsm-name' }, (s.kind === 'wait' ? '▲ ' : s.kind === 'setup' ? '⚙ ' : '▭ ') + s.name),
        h('div', { class: 'cell-flex' }, tin, h('span', { class: 'unit' }, unit)),
        clsSel);
      s._box = box;
      flow.appendChild(box);
    });
    function update() {
      const p = (v) => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) && x >= 0 ? x : 0; };
      const lt = U.sum(steps.map((s) => p(s.time)));
      const work = U.sum(steps.filter((s) => s.kind === 'work').map((s) => p(s.time)));
      const idle = lt - work;
      const by = { VA: 0, SVA: 0, NVA: 0 };
      steps.forEach((s) => { by[s.cls] += p(s.time); });
      U.clear(tl);
      U.clear(sum);
      tl.hidden = !revealed; sum.hidden = !revealed; legendEl.hidden = !revealed;
      steps.forEach((s) => { s._box.querySelectorAll('input,select').forEach((e) => { e.disabled = !revealed; }); });
      if (!revealed) return;
      steps.forEach((s) => {
        const w = lt ? Math.max(1.5, (100 * p(s.time)) / lt) : 0;
        tl.appendChild(h('div', { class: 'seg ' + s.cls, style: { width: w + '%' }, title: s.name + ': ' + s.time + ' ' + unit }));
        s._box.className = 'vsm-step kind-' + s.kind + ' cls-' + s.cls;
      });
      const row = (k, v) => h('div', { class: 'kv' }, h('span', null, k), h('strong', null, v));
      sum.appendChild(h('div', { class: 'kv-grid' },
        row('Время протекания процесса', fmt(lt, 1) + ' ' + unit),
        row('Производительное время (операции в работе)', fmt(work, 1) + ' ' + unit),
        row('Время простоя (ожидания и наладки)', fmt(idle, 1) + ' ' + unit),
        row('Эффективность процесса (производительное / протекания)', lt ? fmt((100 * work) / lt, 1) + '%' : '—'),
        row('VA / SVA / NVA', fmt(by.VA, 1) + ' / ' + fmt(by.SVA, 1) + ' / ' + fmt(by.NVA, 1) + ' ' + unit),
        row('Доля VA во времени протекания', lt ? fmt((100 * by.VA) / lt, 1) + '%' : '—')));
    }
    root.appendChild(flow);
    root.appendChild(tl);
    const legendEl = h('div', { class: 'legend' }, h('span', { class: 'lg VA' }, 'VA'), h('span', { class: 'lg SVA' }, 'SVA'), h('span', { class: 'lg NVA' }, 'NVA'));
    root.appendChild(legendEl);
    root.appendChild(sum);
    update();
    return { el: root, lock: (v) => { if (v && !revealed) { revealed = true; update(); } } };
  }

  /* =============== ИСИКАВА (fishbone) =============== */
  function ellip(s, n) { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function fishboneSvg(problem, categories, causesByCat) {
    const n = categories.length;
    const top = categories.filter((_, i) => i % 2 === 0), bot = categories.filter((_, i) => i % 2 === 1);
    const W = 760, H = 380, spineY = H / 2, headX = W - 150;
    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart fishbone', role: 'img', 'aria-label': 'Диаграмма Исикавы' });
    svg.appendChild(svgEl('line', { x1: 20, y1: spineY, x2: headX, y2: spineY, class: 'spine' }));
    const head = svgEl('rect', { x: headX, y: spineY - 36, width: 140, height: 72, rx: 8, class: 'fish-head' });
    svg.appendChild(head);
    const pt = svgEl('text', { x: headX + 70, y: spineY - 8, class: 'fish-ptxt', 'text-anchor': 'middle' });
    String(problem || 'Проблема').split(/(?<=\s)/).reduce((lines, w) => { const last = lines[lines.length - 1]; if ((last + w).length > 17) lines.push(w); else lines[lines.length - 1] = last + w; return lines; }, ['']).slice(0, 4).forEach((ln, i) => {
      pt.appendChild(svgEl('tspan', { x: headX + 70, dy: i === 0 ? 0 : 14 }, ln.trim()));
    });
    svg.appendChild(pt);
    const place = (list, isTop) => {
      const cnt = list.length;
      list.forEach((cat, i) => {
        const x1 = 70 + ((headX - 90) / Math.max(cnt, 1)) * (i + 0.15);
        const x2 = x1 + 70;
        const yEdge = isTop ? 36 : H - 36;
        svg.appendChild(svgEl('line', { x1, y1: yEdge, x2, y2: spineY, class: 'bone' }));
        const lbl = svgEl('text', { x: x1 - 4, y: isTop ? 22 : H - 14, class: 'cat-lbl', 'text-anchor': 'start' }, ellip(cat.name, 26));
        lbl.appendChild(svgEl('title', null, cat.name));
        svg.appendChild(lbl);
        const causes = causesByCat[cat.id] || [];
        causes.slice(0, 5).forEach((c, k) => {
          const frac = (k + 1) / (Math.min(causes.length, 5) + 1);
          const y = isTop ? yEdge + (spineY - yEdge) * frac : yEdge - (yEdge - spineY) * frac;
          const x = x1 + (x2 - x1) * frac;
          const t = svgEl('text', { x: x - 6, y: y - 3, class: 'cause-lbl', 'text-anchor': 'end' }, ellip(c, 24));
          t.appendChild(svgEl('title', null, c));
          svg.appendChild(t);
          svg.appendChild(svgEl('line', { x1: x - 4, y1: y, x2: x, y2: y, class: 'twig' }));
        });
        if (causes.length > 5) svg.appendChild(svgEl('text', { x: x2 - 4, y: isTop ? spineY - 14 : spineY + 24, class: 'cause-lbl', 'text-anchor': 'end' }, '+' + (causes.length - 5)));
      });
    };
    place(top, true); place(bot, false);
    return svg;
  }
  function fishbone(q, map) {
    const by = {};
    (q.categories || []).forEach((c) => { by[c.id] = []; });
    (q.items || []).forEach((it) => { const c = map && map[it.id]; if (c && by[c]) by[c].push(it.text); });
    return h('div', { class: 'fish-wrap' }, fishboneSvg(q.problem, q.categories || [], by));
  }

  /* =============== точка входа =============== */
  const WIDGETS = { pareto: mountPareto, bottleneck: mountBottleneck, takt: mountTakt, vsm: mountVsm };
  const API = {
    fishbone, paretoChart, paretoCalc, fishboneSvg,
    mount(q, answer, emit, ctx) {
      const w = q.interactive && q.interactive.widget;
      const fn = WIDGETS[w];
      if (!fn) return { el: h('div', { class: 'warn-box' }, 'Неизвестный тип интерактива: ' + w), lock() {} };
      return fn(q, answer, emit, ctx);
    },
    ownsParts(q) { return q.interactive && q.interactive.widget === 'pareto'; },
    hasAuto(q) { return true; },
    fullyAuto(q) { return q.interactive && q.interactive.widget === 'pareto' ? !q.rubric : !q.rubric; },
    isEmpty(q, a) {
      if (q.interactive.widget === 'pareto') {
        const w = (a && a.widget) || {};
        const any = ['rank', 'share', 'cum'].some((k) => Object.keys(w[k] || {}).some((i) => String(w[k][i]).trim() !== '')) || w.k || w.conc;
        return !any;
      }
      return !(q.parts || []).some((p) => a.nums && String(a.nums[p.id] || '').trim() !== '') && !((a.text || '').trim());
    },
    grade(q, a) {
      if (q.interactive.widget === 'pareto') return gradePareto(q, a);
      if (q.parts && q.parts.length) {
        const det = q.parts.map((p) => OM.grading.gradePart(p, a.nums ? a.nums[p.id] : undefined));
        return { score: det.filter((d) => d.ok).length / det.length, detail: det };
      }
      return { score: 0, detail: null, needsSelf: true };
    },
    feedback(q, answer, grade) {
      if (q.interactive.widget === 'pareto') return paretoFeedback(q, answer, grade);
      if (Array.isArray(grade.detail)) return h('div', { class: 'fb-block' }, h('h4', null, 'Проверка показателей'), OM.qui.partsTable(grade.detail));
      return null;
    },
    sandboxMount(widget, cfg) {
      const fakeQ = { id: 'sandbox-' + widget, interactive: { widget, config: cfg }, parts: [] };
      return WIDGETS[widget](fakeQ, { widget: {} }, () => {}, {}, cfg);
    },
  };
  OM.interactive = API;
  OM._fishboneSvg = fishboneSvg;
  OM._paretoChart = paretoChart;
  OM._paretoCalc = paretoCalc;
})(window);
