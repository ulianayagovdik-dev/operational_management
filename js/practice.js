/* OM Study — песочница интерактивных упражнений (практикум) */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;

  const TABS = [['pareto', 'Диаграмма Парето'], ['bottleneck', 'Мощность и узкое место'], ['takt', 'Такт и цикл'], ['vsm', 'КПСЦ / VSM'], ['ishikawa', 'Диаграмма Исикавы'], ['a3', 'Метод А3']];

  const PRESETS = {
    bottleneck: { title: 'Шиномонтаж: четыре поста (изменяйте время операций)', timeUnit: 'мин', operations: [{ name: 'Снятие колёс', time: 12, workers: 1 }, { name: 'Шиномонтаж', time: 15, workers: 1 }, { name: 'Балансировка', time: 10, workers: 1 }, { name: 'Установка колёс', time: 8, workers: 1 }], demandPerPeriod: 40, periodHours: 9, improve: { operation: 'Балансировка', newTime: 5 } },
    takt: { title: 'Сборочная линия: такт и время цикла', shiftMinutes: 480, breakMinutes: 60, shifts: 1, demand: 84, cycleTime: 6, timeUnit: 'мин' },
    vsm: { title: 'Оформление заказа (учебный пример)', unit: 'мин', steps: [{ name: 'Приём заказа', time: 5, kind: 'work', class: 'VA' }, { name: 'Ожидание в очереди', time: 30, kind: 'wait', class: 'NVA' }, { name: 'Проверка данных', time: 10, kind: 'work', class: 'SVA' }, { name: 'Ожидание подтверждения', time: 45, kind: 'wait', class: 'NVA' }, { name: 'Комплектация', time: 15, kind: 'work', class: 'VA' }, { name: 'Ожидание отправки', time: 60, kind: 'wait', class: 'NVA' }, { name: 'Отправка клиенту', time: 8, kind: 'work', class: 'VA' }] },
  };

  /* ----- Парето ----- */
  function paretoSandbox() {
    const causes = [{ name: 'Отсутствие получателя', count: 1400 }, { name: 'Пробки', count: 1250 }, { name: 'Некорректный адрес', count: 600 }, { name: 'Ошибки сортировки', count: 500 }, { name: 'Погода', count: 400 }, { name: 'Нехватка курьеров', count: 350 }, { name: 'Поломка транспорта', count: 250 }, { name: 'Прочие', count: 250 }];
    let threshold = 80;
    const root = h('div', { class: 'widget' });
    const tableHost = h('div'), outHost = h('div');
    root.appendChild(h('div', { class: 'muted' }, 'Введите причины и количество случаев — таблица, накопленный итог, диаграмма и вывод строятся автоматически. «Прочие» всегда ставятся последними.'));
    root.appendChild(tableHost); root.appendChild(outHost);
    function drawTable() {
      U.clear(tableHost);
      const body = h('tbody');
      causes.forEach((c, i) => body.appendChild(h('tr', null,
        h('td', null, h('input', { class: 'inp', type: 'text', value: c.name, 'aria-label': 'Причина ' + (i + 1), oninput: (e) => { c.name = e.target.value; drawOut(); } })),
        h('td', null, h('input', { class: 'inp num sm', type: 'text', inputmode: 'numeric', value: c.count, 'aria-label': 'Количество, причина ' + (i + 1), oninput: (e) => { const v = U.parseNum(e.target.value); c.count = isFinite(v) && v >= 0 ? v : 0; drawOut(); } })),
        h('td', null, OM.ui.btn('✕', () => { causes.splice(i, 1); drawTable(); drawOut(); }, 'ghost sm')))));
      tableHost.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Причина'), h('th', null, 'Количество случаев'), h('th', null, ''))), body)));
      tableHost.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('+ Добавить причину', () => { causes.push({ name: 'Новая причина', count: 100 }); drawTable(); drawOut(); }, 'sm'),
        h('label', { class: 'fld inline' }, h('span', null, 'Порог, %'), h('input', { class: 'inp num sm', type: 'text', value: threshold, 'aria-label': 'Порог', oninput: (e) => { const v = U.parseNum(e.target.value); if (v > 0 && v <= 100) { threshold = v; drawOut(); } } }))));
    }
    function drawOut() {
      U.clear(outHost);
      const valid = causes.filter((c) => c.count > 0 && c.name.trim());
      if (valid.length < 2) { outHost.appendChild(h('div', { class: 'warn-box compact' }, 'Добавьте не менее двух причин с положительным количеством.')); return; }
      const calc = OM._paretoCalc({ causes: valid, threshold });
      outHost.appendChild(h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, ['№', 'Причина', 'Кол-во', 'Доля, %', 'Накопленный, %'].map((x) => h('th', null, x)))),
        h('tbody', null, calc.rows.map((r) => h('tr', { class: r.cum - r.share < threshold ? 'vital' : '' }, h('td', null, r.rank), h('td', null, r.name), h('td', { class: 'num' }, U.fmtNum(r.count, 0)), h('td', { class: 'num' }, U.fmtNum(r.share, 1)), h('td', { class: 'num' }, U.fmtNum(r.cum, 1))))))));
      outHost.appendChild(OM._paretoChart(calc.rows, threshold, ''));
      outHost.appendChild(h('div', { class: calc.conforms ? 'good' : 'bad-t' }, (calc.conforms ? '✔ ' : '✘ ') + 'Порог ' + threshold + '% достигается на ' + calc.k + '-й причине из ' + valid.length + ' (' + U.fmtNum((100 * calc.k) / valid.length, 0) + '% причин). ' + (calc.conforms ? 'Распределение близко к принципу Парето 80/20.' : 'Принцип Парето 80/20 выражен слабо: причины «размыты».')));
    }
    drawTable(); drawOut();
    return root;
  }

  /* ----- Исикава ----- */
  const SCHEMES = {
    '6M': [{ id: 'meas', name: 'Измерение (measurements)' }, { id: 'meth', name: 'Технология (methods)' }, { id: 'mach', name: 'Оборудование (machines)' }, { id: 'mat', name: 'Материалы (materials)' }, { id: 'men', name: 'Персонал (men)' }, { id: 'env', name: 'Среда (environment)' }],
    '4M': [{ id: 'men', name: 'Персонал (men)' }, { id: 'mach', name: 'Оборудование (machines)' }, { id: 'mat', name: 'Материалы (materials)' }, { id: 'meth', name: 'Технология (methods)' }],
  };
  function ishikawaBuilder() {
    const st = { problem: 'Недостаточная загрузка мощностей завода', scheme: '6M', causes: [{ text: 'Частые переналадки', cat: 'meth' }, { text: 'Простои оборудования', cat: 'mach' }, { text: 'Нехватка персонала в смену', cat: 'men' }] };
    const root = h('div', { class: 'widget' });
    const out = h('div');
    function draw() {
      U.clear(root);
      const cats = SCHEMES[st.scheme];
      root.appendChild(h('div', { class: 'muted' }, 'Сформулируйте проблему (голова «рыбы»), выберите схему категорий и распределите причины. Это конструктор для самостоятельной практики; проверка распределения — в заданиях банка.'));
      root.appendChild(h('div', { class: 'form-grid' },
        OM.ui.field('Проблема', h('input', { class: 'inp', type: 'text', value: st.problem, maxlength: 120, oninput: (e) => { st.problem = e.target.value; drawOut(); } })),
        OM.ui.field('Схема категорий', OM.ui.select([{ value: '6M', label: '6M (как на семинаре 3)' }, { value: '4M', label: '4M (классическая)' }], st.scheme, (v) => { st.scheme = v; st.causes.forEach((c) => { if (!SCHEMES[v].some((k) => k.id === c.cat)) c.cat = SCHEMES[v][0].id; }); draw(); }))));
      const list = h('div', { class: 'match-list' });
      st.causes.forEach((c, i) => list.appendChild(h('div', { class: 'match-row' },
        h('input', { class: 'inp', type: 'text', value: c.text, maxlength: 100, 'aria-label': 'Причина ' + (i + 1), oninput: (e) => { c.text = e.target.value; drawOut(); } }),
        OM.ui.select(cats.map((k) => ({ value: k.id, label: k.name })), c.cat, (v) => { c.cat = v; drawOut(); }, 'Категория причины ' + (i + 1)),
        OM.ui.btn('✕', () => { st.causes.splice(i, 1); draw(); }, 'ghost sm'))));
      root.appendChild(list);
      root.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('+ Добавить причину', () => { st.causes.push({ text: 'Новая причина', cat: cats[0].id }); draw(); }, 'sm')));
      root.appendChild(out);
      drawOut();
    }
    function drawOut() {
      U.clear(out);
      const cats = SCHEMES[st.scheme];
      const by = {};
      cats.forEach((k) => { by[k.id] = []; });
      st.causes.forEach((c) => { if (c.text.trim() && by[c.cat]) by[c.cat].push(c.text.trim()); });
      out.appendChild(h('div', { class: 'fish-wrap' }, OM._fishboneSvg(st.problem, cats, by)));
      out.appendChild(h('p', { class: 'muted small' }, 'Подсказка: для каждой причины задайте вопрос «почему?» (метод «5 почему»), чтобы дойти до коренной причины, а не остановиться на симптоме.'));
    }
    draw();
    return root;
  }

  /* ----- А3 ----- */
  function a3Helper() {
    const root = h('div');
    const w4 = [['What? Что?', 'Что случилось / произошло?'], ['When? Когда?', 'Когда это случилось?'], ['Where? Где?', 'Где появилась проблема?'], ['Who? Кто?', 'Кто выявил проблему?'], ['How? Как?', 'Как проблема была выявлена?'], ['How much / often? Сколько?', 'Как часто? Сколько случаев зафиксировано?']];
    const vals = {};
    const prev = h('div', { class: 'tb example' });
    const draw = () => {
      U.clear(prev); prev.appendChild(h('div', { class: 'ex-title' }, 'Ваша формулировка проблемы'));
      const t = w4.map((x) => vals[x[0]]).filter(Boolean).join(' ');
      prev.appendChild(h('p', null, t || 'Заполните поля выше — текст соберётся автоматически.'));
      if (t) prev.appendChild(h('p', { class: 'muted small' }, 'Проверьте по правилам: проблема описывает факт (а не причину и не решение), содержит измеримые данные и не заключает в себе решение (лекция 2, слайды 8 и 36).'));
    };
    root.appendChild(h('section', { class: 'card' }, h('h2', null, 'Шаг 1. Описание проблемы по методу 4W 2H'),
      h('div', { class: 'match-list' }, w4.map((x) => h('label', { class: 'fld' }, h('span', { class: 'fld-label' }, x[0] + ' — ' + x[1]), h('input', { class: 'inp', type: 'text', maxlength: 200, oninput: (e) => { vals[x[0]] = e.target.value.trim(); draw(); } })))), prev,
      h('p', { class: 'muted small' }, 'Метод 4W 2H — по слайду 37 лекции 2. Самопроверка, без автоматической оценки.')));
    draw();
    const smart = [['S', 'Specific (конкретная)', 'Каких результатов необходимо достичь? Каковы качественные показатели?'], ['M', 'Measurable (измеримая)', 'Каковы количественные показатели? Можно ли измерить проблему?'], ['A', 'Achievable (достижимая)', 'Какие действия и ресурсы нужны для достижения цели?'], ['R', 'Relevant (соответствующая)', 'Важна ли цель для общего успеха?'], ['T', 'Time bounded (ограниченная во времени)', 'К какому моменту времени цель должна быть достигнута?']];
    const goal = h('textarea', { class: 'inp ta', rows: 3, maxlength: 500, placeholder: 'Например: снизить долю брака с 8% до 3% к 1 июня', 'aria-label': 'Формулировка цели' });
    const res = h('div', { class: 'muted' }, 'Отметьте выполненные критерии: 0 из 5');
    const boxes = smart.map((s) => { const i = h('input', { type: 'checkbox', 'aria-label': s[1] }); i.addEventListener('change', () => { const n = boxes.filter((b) => b.checked).length; res.textContent = 'Выполнено критериев: ' + n + ' из 5' + (n === 5 ? ' — цель сформулирована по SMART.' : '. Доработайте формулировку.'); }); return i; });
    root.appendChild(h('section', { class: 'card' }, h('h2', null, 'Шаг 3. SMART-цель'), goal,
      h('div', { class: 'match-list' }, smart.map((s, i) => h('label', { class: 'chk' }, boxes[i], h('span', null, h('strong', null, s[0] + ' — ' + s[1] + '. '), s[2])))), res,
      h('p', { class: 'muted small' }, 'Критерии — по слайду 49 лекции 2: «Одна цель — один результат», без дублирования.')));
    const pdca = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, 'Фаза PDCA'), h('th', null, 'Шаги А3'))),
      h('tbody', null, [['Plan (планирование)', 'Шаги 1–4: описание проблемы, диагностика, цель, анализ причин'], ['Do (выполнение)', 'Шаги 5–6: контрмеры, план действий'], ['Check (проверка)', 'Шаг 7: пилот и проверка результата'], ['Act (корректировка)', 'Шаг 8: выводы, стандартизация и масштабирование']].map((r) => h('tr', null, h('td', null, r[0]), h('td', null, r[1]))))));
    root.appendChild(h('section', { class: 'card' }, h('h2', null, 'Соотнесение А3 и PDCA'), pdca,
      h('p', { class: 'muted small' }, 'Соответствие дано по схеме на слайдах 21–22 лекции 2; в разных источниках границы фаз трактуются чуть по-разному — тренируйтесь в заданиях банка.')));
    return root;
  }

  function practicePage(host, route) {
    const tab = route[0] || 'pareto';
    U.clear(host);
    host.appendChild(OM.ui.pageHeader('Практикум', 'Интерактивные упражнения: меняйте исходные данные и сразу видьте результат. Задания с проверкой — в обучении и банке заданий.'));
    host.appendChild(h('nav', { class: 'tabs', 'aria-label': 'Упражнения' }, TABS.map((t) => h('a', { class: 'tab' + (tab === t[0] ? ' active' : ''), href: '#/practice/' + t[0] }, t[1]))));
    const body = h('div');
    host.appendChild(body);
    if (tab === 'pareto') body.appendChild(paretoSandbox());
    else if (tab === 'ishikawa') body.appendChild(ishikawaBuilder());
    else if (tab === 'a3') body.appendChild(a3Helper());
    else if (PRESETS[tab]) body.appendChild(OM.interactive.sandboxMount(tab, PRESETS[tab]).el);
    const qs = OM.data.questions.filter((q) => q.type === 'interactive' && q.interactive.widget === tab);
    const matchQs = tab === 'ishikawa' ? OM.data.questions.filter((q) => q.type === 'match' && q.display === 'fishbone') : [];
    const all = qs.concat(matchQs);
    if (all.length) body.appendChild(OM.ui.card('Задания с проверкой по этой теме', h('div', { class: 'btn-row' }, OM.ui.btn('Решить ' + all.length + ' ' + U.plural(all.length, 'задание', 'задания', 'заданий'), () => OM.sessions.start(host, { mode: 'learn', title: 'Практикум: ' + (TABS.find((t) => t[0] === tab) || [])[1], qids: all.map((q) => q.id) }, { onExit: () => { location.hash = '#/practice/' + tab; } }), 'primary'))));
  }

  OM.pages = OM.pages || {};
  OM.pages.practice = practicePage;
})(window);
