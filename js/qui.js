/* OM Study — отображение заданий, ввод ответов и обратная связь */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h, rich } = U;
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  /* ---------- бейджи ---------- */
  function badges(q, extra) {
    const D = OM.data;
    const wrap = h('div', { class: 'badges' });
    wrap.appendChild(h('span', { class: 'badge origin-' + q.origin }, D.ORIGIN_LABEL[q.origin]));
    wrap.appendChild(h('span', { class: 'badge verif-' + q.verification }, (q.verification === 'needs_check' ? '⚠ ' : q.verification === 'lecture' ? '✓ ' : '✓ ') + D.VERIF_LABEL[q.verification]));
    wrap.appendChild(h('span', { class: 'badge' }, D.TYPE_LABEL[q.type] || q.type));
    wrap.appendChild(h('span', { class: 'badge diff-' + q.difficulty }, D.DIFF_LABEL[q.difficulty]));
    if (q.lecture) wrap.appendChild(h('span', { class: 'badge' }, D.lectureShort(q.lecture) + (q.slide ? ' · сл. ' + q.slide : '')));
    if (extra) wrap.appendChild(h('span', { class: 'badge reason' }, extra));
    return wrap;
  }

  function attachments(q) {
    const box = h('div', { class: 'attachments' });
    (q.attachments || []).forEach((a) => {
      if (a.kind === 'table' && a.headers) {
        const tbl = h('table', { class: 'tbl' },
          a.caption ? h('caption', null, a.caption) : null,
          h('thead', null, h('tr', null, a.headers.map((x) => h('th', null, String(x))))),
          h('tbody', null, (a.rows || []).map((r) => h('tr', null, r.map((c) => h('td', null, String(c)))))));
        box.appendChild(h('div', { class: 'tbl-wrap' }, tbl));
      } else if (a.kind === 'svg' && a.svg) {
        box.appendChild(U.svgBlock(a.svg, a.caption));
      } else if (a.kind === 'text' && a.text) {
        box.appendChild(h('div', { class: 'attach-text' }, U.rich(a.text)));
      }
    });
    return box;
  }

  /* ---------- ввод ответа ---------- */
  function orderedOptions(q, order) {
    if (!order) return q.options;
    const map = {};
    q.options.forEach((o) => { map[o.id] = o; });
    return order.map((id) => map[id]).filter(Boolean).concat(q.options.filter((o) => !order.includes(o.id)));
  }
  function makeOptionOrder(q, seedStr) {
    if (!(q.type === 'single' || q.type === 'multi') || q.shuffleOptions === false) return q.options.map((o) => o.id);
    const rng = U.mulberry32(U.hashStr(seedStr || U.uid('s')));
    return U.shuffle(q.options.map((o) => o.id), rng);
  }

  function partsInput(parts, answer, onChange, uidp) {
    const nums = Object.assign({}, answer.nums || {});
    answer.nums = nums;
    const wrap = h('div', { class: 'parts' });
    const inputs = {};
    parts.forEach((p) => {
      const id = uidp + '-' + p.id;
      let input;
      if (p.choices) {
        input = h('select', { id, class: 'inp', onchange: (e) => { nums[p.id] = e.target.value; onChange(); } },
          h('option', { value: '' }, '— выберите —'), p.choices.map((c) => h('option', { value: c }, c)));
        input.value = nums[p.id] || '';
      } else {
        input = h('input', { id, class: 'inp num', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: 'число', value: nums[p.id] || '',
          oninput: (e) => { nums[p.id] = e.target.value; onChange(); } });
      }
      inputs[p.id] = input;
      wrap.appendChild(h('div', { class: 'part-row' }, h('label', { for: id }, p.label || p.id), h('div', { class: 'part-input' }, input, p.unit ? h('span', { class: 'unit' }, p.unit) : null)));
    });
    return { el: wrap, inputs };
  }

  function buildInput(q, ctx, answer) {
    const uidp = U.uid('q');
    const emit = () => { if (ctx.onChange) ctx.onChange(answer); };
    const root = h('div', { class: 'qinput' });
    let lock = () => {};
    const hooks = { el: root, lock: (v) => lock(v), get: () => answer, answer };

    if (q.type === 'single' || q.type === 'multi') {
      answer.sel = answer.sel || [];
      const multi = q.type === 'multi';
      const opts = orderedOptions(q, ctx.optionOrder);
      const fs = h('fieldset', { class: 'options' },
        h('legend', { class: 'sr-only' }, multi ? 'Выберите все верные ответы' : 'Выберите один правильный ответ'),
        h('div', { class: 'instr' }, multi ? 'Выберите все верные ответы' : 'Выберите один правильный ответ'));
      const rows = {};
      opts.forEach((o, i) => {
        const id = uidp + '-' + o.id;
        const input = h('input', { type: multi ? 'checkbox' : 'radio', name: uidp, id, value: o.id });
        input.checked = answer.sel.includes(o.id);
        input.addEventListener('change', () => {
          if (multi) answer.sel = Array.from(fs.querySelectorAll('input:checked')).map((x) => x.value);
          else answer.sel = [o.id];
          emit();
        });
        const row = h('label', { class: 'opt', for: id }, input, h('span', { class: 'opt-letter' }, LETTERS[i]), h('span', { class: 'opt-text' }, U.richInline(o.text)));
        rows[o.id] = { row, input, letter: LETTERS[i] };
        fs.appendChild(row);
      });
      root.appendChild(fs);
      hooks.rows = rows;
      lock = (v) => Object.values(rows).forEach((r) => { r.input.disabled = v; });
    } else if (q.type === 'numeric' || q.type === 'multi_numeric') {
      const p = partsInput(q.parts || [], answer, emit, uidp);
      root.appendChild(h('div', { class: 'instr' }, 'Введите числовые значения (допускается запятая или точка)'));
      root.appendChild(p.el);
      lock = (v) => Object.values(p.inputs).forEach((i) => { i.disabled = v; });
    } else if (q.type === 'table_fill') {
      answer.cells = answer.cells || {};
      const tf = q.tableFill;
      const inputs = [];
      const tbl = h('table', { class: 'tbl fill' },
        h('thead', null, h('tr', null, (tf.headers || []).map((x) => h('th', null, String(x))))),
        h('tbody', null, (tf.rows || []).map((row, ri) => h('tr', null, row.map((c, ci) => {
          if (c && typeof c === 'object' && c.input) {
            const key = ri + '_' + ci;
            const inp = h('input', { class: 'inp num', type: 'text', inputmode: 'decimal', 'aria-label': 'Ячейка ' + (ri + 1) + ', ' + (ci + 1), autocomplete: 'off', value: answer.cells[key] || '',
              oninput: (e) => { answer.cells[key] = e.target.value; emit(); } });
            inputs.push(inp);
            return h('td', { class: 'cell-in', dataset: { key } }, inp, c.unit ? h('span', { class: 'unit' }, c.unit) : null);
          }
          return h('td', null, String(c === null || c === undefined ? '' : c));
        })))));
      root.appendChild(h('div', { class: 'instr' }, 'Заполните пустые ячейки таблицы'));
      root.appendChild(h('div', { class: 'tbl-wrap' }, tbl));
      lock = (v) => inputs.forEach((i) => { i.disabled = v; });
      hooks.table = tbl;
    } else if (q.type === 'match') {
      answer.map = answer.map || {};
      const cats = q.categories || [];
      const selects = [];
      const list = h('div', { class: 'match-list' });
      (q.items || []).forEach((it) => {
        const id = uidp + '-' + it.id;
        const sel = h('select', { id, class: 'inp', onchange: (e) => { answer.map[it.id] = e.target.value; emit(); if (hooks.refreshFish) hooks.refreshFish(); } },
          h('option', { value: '' }, '— выберите —'), cats.map((c) => h('option', { value: c.id }, c.name)));
        sel.value = answer.map[it.id] || '';
        selects.push(sel);
        list.appendChild(h('div', { class: 'match-row', dataset: { item: it.id } }, h('label', { for: id }, U.richInline(it.text)), sel));
      });
      root.appendChild(h('div', { class: 'instr' }, q.display === 'fishbone' ? 'Распределите причины по категориям диаграммы Исикавы' : 'Соотнесите каждый элемент с категорией'));
      if (q.display === 'fishbone' && OM.interactive) {
        const fishHost = h('div', { class: 'fish-host' });
        hooks.refreshFish = () => { U.clear(fishHost); fishHost.appendChild(OM.interactive.fishbone(q, answer.map)); };
        hooks.refreshFish();
        root.appendChild(fishHost);
      }
      root.appendChild(list);
      lock = (v) => selects.forEach((s) => { s.disabled = v; });
    } else if (q.type === 'open' || q.type === 'case' || q.type === 'interactive') {
      if (q.type === 'interactive' && OM.interactive) {
        answer.widget = answer.widget || {};
        const w = OM.interactive.mount(q, answer, emit, ctx);
        root.appendChild(w.el);
        const prevLock = lock;
        lock = (v) => { prevLock(v); if (w.lock) w.lock(v); };
        hooks.widget = w;
      }
      if (q.fields && q.fields.length) {
        answer.fields = answer.fields || {};
        const tas = [];
        q.fields.forEach((f) => {
          const id = uidp + '-' + f.id;
          const ta = h('textarea', { id, class: 'inp ta', rows: 3, maxlength: 10000, placeholder: 'Ваш ответ…', oninput: (e) => { answer.fields[f.id] = e.target.value; emit(); } });
          ta.value = answer.fields[f.id] || '';
          tas.push(ta);
          root.appendChild(h('div', { class: 'field' }, h('label', { for: id }, U.richInline(f.label)), ta));
        });
        lock = ((old) => (v) => { old(v); tas.forEach((t) => { t.disabled = v; }); })(lock);
      } else if (q.type !== 'interactive' || q.rubric) {
        const id = uidp + '-ta';
        const ta = h('textarea', { id, class: 'inp ta', rows: 6, maxlength: 20000, 'aria-label': 'Ваш ответ', placeholder: q.type === 'interactive' ? 'Ваш вывод (по желанию)…' : 'Введите развёрнутый ответ…', oninput: (e) => { answer.text = e.target.value; emit(); } });
        ta.value = answer.text || '';
        root.appendChild(ta);
        lock = ((old) => (v) => { old(v); ta.disabled = v; })(lock);
      }
      const needParts = (q.parts || []).length && !(q.type === 'interactive' && OM.interactive && OM.interactive.ownsParts && OM.interactive.ownsParts(q));
      if (needParts) {
        const p = partsInput(q.parts, answer, emit, uidp);
        root.appendChild(h('div', { class: 'instr' }, 'Контрольные значения расчёта (проверяются автоматически)'));
        root.appendChild(p.el);
        lock = ((old) => (v) => { old(v); Object.values(p.inputs).forEach((i) => { i.disabled = v; }); })(lock);
      }
    }
    return hooks;
  }

  /* ---------- обратная связь ---------- */
  function correctAnswerText(q) {
    const opts = {};
    q.options.forEach((o) => { opts[o.id] = o.text; });
    if (q.type === 'single' || q.type === 'multi') return q.correct.map((c) => opts[c]).join('; ');
    return '';
  }

  function resultBanner(grade, q, extra) {
    const pct = Math.round(grade.score * 100);
    let cls = grade.result, text;
    if (grade.needsSelf) { cls = 'pending'; text = 'Оцените свой ответ по эталону'; }
    else if (grade.result === 'correct') text = '✔ Верно';
    else if (grade.result === 'partial') text = '◐ Частично верно — ' + pct + '%';
    else text = '✘ Неверно';
    return h('div', { class: 'result-banner ' + cls, role: 'status' }, h('strong', null, text), extra ? h('span', { class: 'muted' }, ' ' + extra) : null);
  }

  function stepsBlock(q) {
    if (!q.solution) return null;
    const sol = Array.isArray(q.solution) ? q.solution : null;
    const body = sol ? h('ol', { class: 'steps' }, sol.map((s) => h('li', null, U.richInline(String(s))))) : rich(String(q.solution));
    return h('div', { class: 'fb-block' }, h('h4', null, 'Решение и объяснение'), body);
  }

  function partsTable(detail) {
    if (!detail || !detail.length) return null;
    return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
      h('thead', null, h('tr', null, h('th', null, 'Показатель'), h('th', null, 'Ваш ответ'), h('th', null, 'Правильно'), h('th', null, 'Итог'))),
      h('tbody', null, detail.map((d) => h('tr', { class: d.ok ? 'ok' : 'bad' },
        h('td', null, d.label || d.id),
        h('td', null, (d.given === '' || d.given === undefined ? '—' : String(d.given)) + (d.unit && d.given ? ' ' + d.unit : '')),
        h('td', null, (typeof d.expected === 'number' ? U.fmtNum(d.expected, 4) : String(d.expected)) + (d.unit ? ' ' + d.unit : '')),
        h('td', null, d.ok ? '✔ верно' : d.invalid ? '✘ не число' : '✘ неверно'))))));
  }

  function rubricBlock(q) {
    const r = q.rubric;
    if (!r) return null;
    const box = h('div', { class: 'fb-block rubric' }, h('h4', null, 'Эталонный ответ'));
    if (r.reference) box.appendChild(rich(r.reference));
    if (r.keypoints && r.keypoints.length) box.appendChild(h('div', null, h('h5', null, 'Ключевые тезисы'), h('ul', null, r.keypoints.map((k) => h('li', null, U.richInline(k))))));
    if (r.criteria && r.criteria.length) {
      box.appendChild(h('div', null, h('h5', null, 'Критерии оценивания'),
        h('ul', { class: 'criteria' }, r.criteria.map((c) => h('li', null, h('span', { class: 'pts' }, c.points !== undefined ? c.points + ' б.' : ''), ' ', U.richInline(c.text))))));
    }
    return box;
  }

  function selfAssess(ctx, onPick, current) {
    const wrap = h('div', { class: 'self-assess', role: 'group', 'aria-label': 'Самооценка ответа' },
      h('div', { class: 'muted' }, 'Самооценка менее объективна, чем автоматическая проверка. Сравните свой ответ с эталоном и критериями.'));
    const row = h('div', { class: 'btn-row' });
    OM.grading.SELF_LEVELS.forEach((lv) => {
      row.appendChild(h('button', { type: 'button', class: 'btn' + (current === lv.v ? ' primary' : ''), onclick: () => onPick(lv.v) }, lv.label));
    });
    wrap.appendChild(row);
    return wrap;
  }

  function sourceBlock(q) {
    const D = OM.data;
    const items = [];
    items.push(h('span', null, 'Источник: ', q.source || D.sourceRef(q) || '—'));
    if (q._theoryId) items.push(h('a', { href: '#/theory/' + q._theoryId + (q.subtopic ? '?sub=' + encodeURIComponent(q.subtopic) : ''), class: 'link' }, 'Теория по теме'));
    items.push(h('a', { href: '#/bank?sub=' + encodeURIComponent(q.subtopic || q.topic), class: 'link' }, 'Связанные задания'));
    return h('div', { class: 'fb-source' }, items);
  }

  function renderFeedback(q, answer, grade, ctx) {
    ctx = ctx || {};
    const box = h('div', { class: 'feedback' });
    box.appendChild(resultBanner(grade, q, ctx.bannerExtra));
    if (q.warning) box.appendChild(h('div', { class: 'warn-box' }, h('strong', null, '⚠ Внимание: '), q.warning));
    if (q.verification === 'needs_check') box.appendChild(h('div', { class: 'warn-box' }, 'Ответ к этому заданию не удалось однозначно подтвердить по материалам лекций — оно не влияет на оценку готовности.'));

    if (q.type === 'single' || q.type === 'multi') {
      const sel = new Set(answer.sel || []);
      const order = ctx.optionOrder || q.options.map((o) => o.id);
      const list = h('div', { class: 'opt-review' });
      orderedOptions(q, order).forEach((o, i) => {
        const isC = q.correct.includes(o.id);
        const picked = sel.has(o.id);
        const cls = isC ? (picked ? 'right' : 'missed') : picked ? 'wrongpick' : 'neutral';
        const tag = isC ? (picked ? '✔ верный, вы выбрали' : '● верный, вы пропустили') : picked ? '✘ неверный, вы выбрали' : '';
        list.appendChild(h('div', { class: 'opt-r ' + cls },
          h('div', { class: 'opt-r-head' }, h('span', { class: 'opt-letter' }, LETTERS[i]), h('span', null, U.richInline(o.text)), tag ? h('span', { class: 'opt-tag' }, tag) : null),
          o.why ? h('div', { class: 'opt-why' }, U.richInline(o.why)) : null));
      });
      box.appendChild(h('div', { class: 'fb-block' }, h('h4', null, 'Ваш ответ и правильные варианты'), list));
    } else if (q.type !== 'interactive' && grade.detail && (q.type === 'numeric' || q.type === 'multi_numeric') && Array.isArray(grade.detail)) {
      box.appendChild(h('div', { class: 'fb-block' }, h('h4', null, 'Проверка показателей'), partsTable(grade.detail)));
    } else if (q.type === 'table_fill' && Array.isArray(grade.detail)) {
      box.appendChild(h('div', { class: 'fb-block' }, h('h4', null, 'Проверка ячеек таблицы'), partsTable(grade.detail.map((d) => Object.assign({}, d, { label: 'Ячейка ' + d.id.replace('_', ':') })))));
    } else if (q.type === 'match' && Array.isArray(grade.detail)) {
      const cat = {};
      (q.categories || []).forEach((c) => { cat[c.id] = c.name; });
      const itm = {};
      (q.items || []).forEach((i) => { itm[i.id] = i.text; });
      box.appendChild(h('div', { class: 'fb-block' }, h('h4', null, 'Проверка соотнесения'), h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' },
        h('thead', null, h('tr', null, h('th', null, 'Элемент'), h('th', null, 'Ваш ответ'), h('th', null, 'Правильно'))),
        h('tbody', null, grade.detail.map((d) => h('tr', { class: d.ok ? 'ok' : 'bad' }, h('td', null, itm[d.id]), h('td', null, (d.ok ? '✔ ' : '✘ ') + (cat[d.given] || '—')), h('td', null, cat[d.expected])))))))); 
    }
    if (q.type === 'interactive' && OM.interactive && OM.interactive.feedback) {
      const f = OM.interactive.feedback(q, answer, grade);
      if (f) box.appendChild(f);
    }
    if ((q.type === 'open' || q.type === 'case' || q.type === 'interactive') && Array.isArray(grade.detail) && (q.type !== 'interactive')) {
      box.appendChild(h('div', { class: 'fb-block' }, h('h4', null, 'Контрольные значения'), partsTable(grade.detail)));
    }
    if (q.type === 'open' || q.type === 'case' || (q.type === 'interactive' && q.rubric)) {
      if (answer.text || (answer.fields && Object.keys(answer.fields).length)) {
        const mine = h('div', { class: 'fb-block mine' }, h('h4', null, 'Ваш ответ'));
        if (answer.text) mine.appendChild(h('pre', { class: 'user-text' }, answer.text));
        (q.fields || []).forEach((f) => { if (answer.fields && answer.fields[f.id]) { mine.appendChild(h('div', { class: 'muted' }, f.label)); mine.appendChild(h('pre', { class: 'user-text' }, answer.fields[f.id])); } });
        box.appendChild(mine);
      }
      box.appendChild(rubricBlock(q));
      if (ctx.onSelf) box.appendChild(selfAssess(ctx, ctx.onSelf, answer.self));
      else if (typeof answer.self === 'number') box.appendChild(h('div', { class: 'muted' }, 'Ваша самооценка: ' + (OM.grading.SELF_LEVELS.find((l) => l.v === answer.self) || {}).label));
    }
    const sb = stepsBlock(q);
    if (sb) {
      const det = h('details', { class: 'fb-block', open: q.type === 'single' || q.type === 'multi' ? null : true }, h('summary', null, 'Решение и объяснение'));
      const inner = sb.querySelector('ol, .rich');
      if (q.formulas && q.formulas.length) det.appendChild(h('div', { class: 'formulas' }, h('h5', null, 'Использованные формулы'), h('ul', null, q.formulas.map((f) => h('li', null, h('code', null, f))))));
      det.appendChild(inner);
      if (q.theoryNote) det.appendChild(h('div', { class: 'muted' }, 'Что повторить: ' + q.theoryNote));
      box.appendChild(det);
    } else if (q.formulas && q.formulas.length) {
      box.appendChild(h('div', { class: 'fb-block' }, h('h4', null, 'Использованные формулы'), h('ul', null, q.formulas.map((f) => h('li', null, h('code', null, f))))));
    }
    box.appendChild(sourceBlock(q));
    return box;
  }

  /* ---------- избранное / повторение / заметка ---------- */
  function markBar(q) {
    const fav = h('button', { type: 'button', class: 'btn ghost sm', 'aria-pressed': OM.store.mark(q.id).fav ? 'true' : 'false' });
    const rev = h('button', { type: 'button', class: 'btn ghost sm', 'aria-pressed': OM.store.mark(q.id).review ? 'true' : 'false' });
    const refresh = () => {
      const m = OM.store.mark(q.id);
      fav.setAttribute('aria-pressed', m.fav ? 'true' : 'false'); fav.textContent = m.fav ? '★ В избранном' : '☆ В избранное';
      rev.setAttribute('aria-pressed', m.review ? 'true' : 'false'); rev.textContent = m.review ? '↻ На повторении' : '↻ На повторение';
    };
    fav.addEventListener('click', () => { OM.store.setMark(q.id, { fav: !OM.store.mark(q.id).fav }); refresh(); });
    rev.addEventListener('click', () => { OM.store.setMark(q.id, { review: !OM.store.mark(q.id).review }); refresh(); });
    refresh();
    const note = h('button', { type: 'button', class: 'btn ghost sm', onclick: () => OM.notes && OM.notes.quickNote({ type: 'q', id: q.id }, q.id + ' · заметка') }, '✎ Заметка');
    return h('div', { class: 'markbar' }, fav, rev, note);
  }

  /* ---------- карточка задания ---------- */
  function createCard(q, ctx) {
    ctx = ctx || {};
    const exam = !!ctx.exam;
    const answer = ctx.initial && ctx.initial.answer ? JSON.parse(JSON.stringify(ctx.initial.answer)) : {};
    const t0 = Date.now();
    let hintUsed = !!(ctx.initial && ctx.initial.hint);
    let checked = false;
    let attemptId = null;
    let pendingGrade = null;

    const el = h('article', { class: 'qcard', dataset: { qid: q.id } });
    if (!exam) el.appendChild(badges(q, ctx.reason));
    if (q.warning && !exam) el.appendChild(h('div', { class: 'warn-box compact' }, '⚠ К этому заданию есть предупреждение (неоднозначность или допущения) — подробности появятся после проверки ответа.'));
    el.appendChild(h('div', { class: 'qtext' }, rich(q.text)));
    if (q.attachments && q.attachments.length) el.appendChild(attachments(q));

    const input = buildInput(q, Object.assign({}, ctx, { onChange: (a) => { if (ctx.onChange) ctx.onChange(a); } }), answer);
    el.appendChild(input.el);

    const fbHost = h('div', { class: 'fb-host', 'aria-live': 'polite' });
    const hintHost = h('div', { class: 'hint-host' });
    const actions = h('div', { class: 'qactions' });
    const msg = h('div', { class: 'qmsg', role: 'alert' });

    function finalize(grade, extra) {
      const rec = OM.progress.record(q, { mode: ctx.mode || 'learn', score: grade.score, answer: JSON.parse(JSON.stringify(answer)), timeMs: Date.now() - t0, hint: hintUsed, session: ctx.session, skipped: extra && extra.skipped, self: answer.self });
      attemptId = rec.id;
      if (ctx.onChecked) ctx.onChecked({ attempt: rec, grade, answer });
      return rec;
    }

    function showFeedback(grade, extra) {
      U.clear(fbHost);
      const fctx = { optionOrder: ctx.optionOrder, bannerExtra: extra };
      if (grade.needsSelf) {
        fctx.onSelf = (lv) => {
          answer.self = lv;
          const g2 = OM.grading.grade(q, answer);
          if (!attemptId) finalize(g2); else OM.progress.updateAttemptSelf(attemptId, g2.score, lv);
          pendingGrade = g2;
          showFeedback(g2);
        };
      } else if ((q.type === 'open' || q.type === 'case' || (q.type === 'interactive' && q.rubric)) && attemptId) {
        fctx.onSelf = (lv) => { // изменение самооценки до перехода дальше
          answer.self = lv;
          const g2 = OM.grading.grade(q, answer);
          OM.progress.updateAttemptSelf(attemptId, g2.score, lv);
          if (ctx.onChecked) ctx.onChecked({ attempt: { id: attemptId }, grade: g2, answer, updated: true });
          showFeedback(g2);
        };
      }
      fbHost.appendChild(renderFeedback(q, answer, grade, fctx));
    }

    function check() {
      if (checked) return;
      msg.textContent = '';
      if (OM.grading.emptyOf(q, answer)) {
        if (q.type === 'open' || q.type === 'case') {
          U.confirmDialog('Пустой ответ', 'Вы ничего не ввели. Показать эталонный ответ и оценить себя?', 'Показать эталон').then((ok) => { if (ok) doCheck(true); });
          return;
        }
        msg.textContent = 'Сначала введите или выберите ответ — либо нажмите «Не знаю».';
        return;
      }
      doCheck(false);
    }
    function doCheck(emptyOpen) {
      const grade = OM.grading.grade(q, answer);
      checked = true;
      input.lock(true);
      btnCheck.disabled = true; btnSkip.disabled = true; btnHint.disabled = true;
      if (grade.needsSelf) { pendingGrade = grade; showFeedback(grade); }
      else { finalize(grade); showFeedback(grade); }
      showRetry();
      if (emptyOpen) msg.textContent = '';
    }
    function skip() {
      if (checked) return;
      checked = true;
      input.lock(true);
      btnCheck.disabled = true; btnSkip.disabled = true; btnHint.disabled = true;
      const grade = { score: 0, result: 'wrong', detail: null, needsSelf: false };
      const gShow = OM.grading.grade(q, answer);
      finalize(grade, { skipped: true });
      showFeedback(Object.assign({}, gShow, { score: 0, result: 'wrong', needsSelf: false }), '(показано решение, засчитано как неверно)');
      showRetry();
    }
    function showRetry() {
      if (retryBtn.parentNode) return;
      actions.appendChild(retryBtn);
    }
    function retry() {
      if (ctx.onRetry) ctx.onRetry(q);
    }

    const btnHint = h('button', { type: 'button', class: 'btn ghost', onclick: () => {
      hintUsed = true;
      U.clear(hintHost);
      hintHost.appendChild(h('div', { class: 'hint-box' }, h('strong', null, 'Подсказка: '), q.hint || 'Для этого задания подсказка не предусмотрена. Вернитесь к теории по теме.'));
    } }, 'Подсказка');
    const btnCheck = h('button', { type: 'button', class: 'btn primary', onclick: check }, q.type === 'open' || q.type === 'case' ? 'Показать эталон и оценить' : 'Проверить');
    const btnSkip = h('button', { type: 'button', class: 'btn ghost', onclick: skip }, 'Не знаю — показать решение');
    const retryBtn = h('button', { type: 'button', class: 'btn', onclick: retry }, '↺ Решить ещё раз');

    if (!exam) {
      actions.appendChild(btnCheck);
      if (!q.hint === false || true) actions.appendChild(btnHint);
      actions.appendChild(btnSkip);
      el.appendChild(actions);
      el.appendChild(msg);
      el.appendChild(hintHost);
      el.appendChild(fbHost);
      el.appendChild(markBar(q));
    }

    // восстановление ранее проверенного состояния (при перезагрузке страницы)
    if (!exam && ctx.initial && ctx.initial.checked && ctx.initial.grade) {
      checked = true; attemptId = ctx.initial.attemptId || null;
      input.lock(true);
      btnCheck.disabled = true; btnSkip.disabled = true; btnHint.disabled = true;
      showFeedback(ctx.initial.grade);
      showRetry();
    }

    return {
      el, input, answer, q,
      isChecked: () => checked,
      getAnswer: () => answer,
      getGrade: () => pendingGrade,
      attemptId: () => attemptId,
      hintUsed: () => hintUsed,
      lock: (v) => input.lock(v),
    };
  }

  OM.qui = { createCard, renderFeedback, badges, attachments, makeOptionOrder, markBar, buildInput, orderedOptions, partsTable, resultBanner, rubricBlock, selfAssess, LETTERS };
})(window);
