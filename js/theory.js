/* OM Study — теория: шпаргалка, конспект, словарь, формулы */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  function slideTag(lecture, b) {
    const sl = b.slides && b.slides.length ? b.slides : b.slide ? [b.slide] : [];
    if (!sl.length) return null;
    return h('span', { class: 'slide-tag', title: 'Номер слайда = номер страницы PDF презентации' }, D().lectureShort(lecture) + ', сл. ' + sl.join(', '));
  }

  function renderBlock(b, lecture) {
    const tag = slideTag(lecture, b);
    const wrap = (cls, children) => {
      const el = h('div', { class: 'tb ' + cls + (b.pre ? ' pre' : ''), dataset: b.sub ? { sub: b.sub } : {} }, children, b.ext ? h('div', { class: 'ext-tag' }, 'Дополнение вне лекций (общие знания)') : null, tag);
      return el;
    };
    switch (b.t) {
      case 'p': return wrap('p', U.rich(b.text));
      case 'h': return h('h3', { class: 'tb-h', dataset: b.sub ? { sub: b.sub } : {} }, b.text);
      case 'ul': return wrap('ul', h('ul', null, (b.items || []).map((x) => h('li', null, U.richInline(x)))));
      case 'ol': return wrap('ol', h('ol', null, (b.items || []).map((x) => h('li', null, U.richInline(x)))));
      case 'def': return wrap('def', [h('div', { class: 'def-term' }, b.term), U.rich(b.text)]);
      case 'formula': return wrap('formula', [
        b.name ? h('div', { class: 'f-name' }, b.name) : null, h('div', { class: 'f-expr' }, b.formula),
        b.vars && b.vars.length ? h('table', { class: 'tbl compact' }, h('tbody', null, b.vars.map((v) => h('tr', null, h('td', null, h('code', null, v.s)), h('td', null, v.m), h('td', { class: 'muted' }, v.u || ''))))) : null]);
      case 'table': return wrap('table', [b.caption ? h('div', { class: 'tb-cap' }, b.caption) : null,
        h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, (b.headers || []).map((x) => h('th', null, U.richInline(String(x)))))),
          h('tbody', null, (b.rows || []).map((r) => h('tr', null, r.map((c) => h('td', null, U.richInline(String(c)))))))))]);
      case 'example': return wrap('example', [h('div', { class: 'ex-title' }, b.title || 'Пример'), U.rich(b.text)]);
      case 'warn': return wrap('warn', [h('strong', null, '⚠ Типичная ошибка. '), U.richInline(b.text)]);
      case 'note': return wrap('note', U.rich(b.text));
      case 'svg': return wrap('svg', U.svgBlock(b.svg, b.caption));
      default: return null;
    }
  }

  function renderBlocks(blocks, lecture) { return h('div', { class: 'tblocks' }, (blocks || []).map((b) => renderBlock(b, lecture))); }

  /* ---------- индекс ---------- */
  function tabs(active) {
    const t = [['', 'Конспекты'], ['glossary', 'Словарь терминов'], ['formulas', 'Справочник формул']];
    return h('nav', { class: 'tabs', 'aria-label': 'Разделы теории' }, t.map((x) => h('a', { class: 'tab' + (active === x[0] ? ' active' : ''), href: '#/theory' + (x[0] ? '/' + x[0] : '') }, x[1])));
  }

  function theoryIndex(host) {
    U.clear(host);
    host.appendChild(OM.ui.pageHeader('Теория', 'Краткая шпаргалка и подробный конспект по лекциям курса, словарь терминов и справочник формул.'));
    host.appendChild(tabs(''));
    const weak = new Set(OM.analytics.weakTopics(5).map((t) => t.id));
    const viewed = OM.store.get('viewed');
    const rows = OM.analytics.byTopic();
    const byId = {};
    rows.forEach((r) => { byId[r.id] = r; });
    D().topics.lectures.forEach((L) => {
      const secs = L.topics.map((t) => D().theoryByTopic[t.id]).filter(Boolean);
      if (!secs.length) return;
      const box = h('section', { class: 'card' }, h('h2', null, D().lectureTitle(L.id)));
      const grid = h('div', { class: 'theory-grid' });
      secs.forEach((s) => {
        const st = byId[s.topic];
        grid.appendChild(h('a', { class: 'theory-card', href: '#/theory/' + s.id },
          h('div', { class: 'tc-title' }, s.title, weak.has(s.topic) ? h('span', { class: 'tag warn-tag' }, 'повторить') : null),
          h('div', { class: 'muted small' }, (s.cheat ? s.cheat.length : 0) + ' блоков в шпаргалке · ' + (s.full ? s.full.length : 0) + ' в конспекте' + (viewed[s.id] ? ' · изучено ' + U.fmtDate(viewed[s.id]) : '')),
          st ? h('div', { class: 'tc-meta' }, OM.ui.statusBadge(st.status), h('span', { class: 'muted small' }, 'заданий: ' + st.available)) : null));
      });
      box.appendChild(grid);
      host.appendChild(box);
    });
  }

  /* ---------- секция ---------- */
  function theorySection(host, id, query) {
    const s = D().theoryById[id];
    U.clear(host);
    if (!s) { host.appendChild(OM.ui.empty('Раздел не найден', null, [OM.ui.link('К теории', '#/theory', 'primary')])); return; }
    OM.store.get('viewed')[id] = Date.now();
    OM.store.commit('viewed');
    let level = (query && query.level) || 'cheat';
    const sub = query && query.sub;
    const hl = query && query.hl;
    const top = h('div');
    const content = h('div');
    function render() {
      U.clear(top); U.clear(content);
      top.appendChild(OM.ui.pageHeader(s.title, D().lectureTitle(s.lecture), [OM.ui.link('← Все разделы', '#/theory', 'ghost')]));
      top.appendChild(h('div', { class: 'tabs' },
        h('button', { type: 'button', class: 'tab' + (level === 'cheat' ? ' active' : ''), onclick: () => { level = 'cheat'; render(); } }, 'Шпаргалка'),
        h('button', { type: 'button', class: 'tab' + (level === 'full' ? ' active' : ''), onclick: () => { level = 'full'; render(); } }, 'Подробный конспект')));
      content.appendChild(renderBlocks(level === 'cheat' ? s.cheat : s.full, s.lecture));
      const qs = D().questionsOfTopic(s.topic);
      const st = OM.analytics.byTopic().find((t) => t.id === s.topic);
      content.appendChild(h('section', { class: 'card' }, h('h3', null, 'Закрепление'),
        h('p', { class: 'muted' }, 'Заданий по теме: ' + qs.length + (st ? ' · освоение ' + st.mastery + '%' : '')),
        h('div', { class: 'btn-row' }, OM.ui.link('Тренировать тему', '#/learn?topic=' + s.topic + '&auto=1', 'primary'), OM.ui.link('Задания в банке', '#/bank?topic=' + s.topic),
          OM.ui.btn('✎ Заметка по теме', () => OM.notes.quickNote({ type: 'topic', id: s.topic }, s.title), ''))));
      if (s.slides && s.slides.length) content.appendChild(h('div', { class: 'muted small' }, 'Источник: ' + D().lectureShort(s.lecture) + ', слайды ' + s.slides.join(', ') + '. Номер слайда — номер страницы PDF-презентации преподавателя.'));
      const targets = sub ? content.querySelectorAll('[data-sub="' + CSS.escape(sub) + '"]') : [];
      if (targets.length) { targets.forEach((t) => t.classList.add('hl')); setTimeout(() => targets[0].scrollIntoView({ block: 'center', behavior: 'smooth' }), 50); }
      if (hl) {
        const needle = hl.toLowerCase();
        const els = Array.from(content.querySelectorAll('.tb')).filter((e) => e.textContent.toLowerCase().includes(needle));
        els.forEach((e) => e.classList.add('hl'));
        if (els.length) setTimeout(() => els[0].scrollIntoView({ block: 'center', behavior: 'smooth' }), 50);
      }
    }
    host.appendChild(top); host.appendChild(content);
    render();
  }

  /* ---------- словарь ---------- */
  function glossaryPage(host, query) {
    U.clear(host);
    host.appendChild(OM.ui.pageHeader('Теория', 'Словарь русских и английских терминов.'));
    host.appendChild(tabs('glossary'));
    const input = h('input', { class: 'inp', type: 'search', placeholder: 'Поиск по термину или определению…', 'aria-label': 'Поиск по словарю', value: (query && query.q) || '' });
    const list = h('div', { class: 'gloss-list' });
    host.appendChild(h('div', { class: 'card' }, input));
    host.appendChild(list);
    const terms = D().glossary.slice().sort((a, b) => a.ru.localeCompare(b.ru, 'ru'));
    function draw() {
      U.clear(list);
      const q = input.value.trim().toLowerCase().replace(/ё/g, 'е');
      const f = terms.filter((t) => !q || (t.ru + ' ' + (t.en || '') + ' ' + t.def + ' ' + (t.aliases || []).join(' ')).toLowerCase().replace(/ё/g, 'е').includes(q));
      if (!f.length) { list.appendChild(OM.ui.empty('Ничего не найдено', 'Попробуйте другой запрос.')); return; }
      f.forEach((t) => {
        const secLink = D().theoryByTopic[t.topic] ? h('a', { class: 'link', href: '#/theory/' + D().theoryByTopic[t.topic].id + (t.subtopic ? '?sub=' + encodeURIComponent(t.subtopic) : '') }, 'В теории') : null;
        list.appendChild(h('div', { class: 'gloss-item card' + (query && query.term === t.id ? ' hl' : ''), id: 'g-' + t.id },
          h('div', { class: 'g-head' }, h('strong', null, t.ru), t.en ? h('span', { class: 'muted' }, ' · ' + t.en) : null),
          h('div', null, U.richInline(t.def)),
          h('div', { class: 'muted small' }, (t.lecture ? D().lectureShort(t.lecture) + (t.slide ? ', слайд ' + t.slide : '') : ''), ' ', secLink)));
      });
      if (query && query.term) { const el = document.getElementById('g-' + query.term); if (el) setTimeout(() => el.scrollIntoView({ block: 'center' }), 50); }
    }
    input.addEventListener('input', U.debounce(draw, 120));
    draw();
  }

  /* ---------- формулы ---------- */
  function formulasPage(host, query) {
    U.clear(host);
    host.appendChild(OM.ui.pageHeader('Теория', 'Справочник формул: расшифровка переменных и единиц измерения.'));
    host.appendChild(tabs('formulas'));
    const input = h('input', { class: 'inp', type: 'search', placeholder: 'Поиск формулы…', 'aria-label': 'Поиск по формулам', value: (query && query.q) || '' });
    const list = h('div');
    host.appendChild(h('div', { class: 'card' }, input));
    host.appendChild(list);
    function draw() {
      U.clear(list);
      const q = input.value.trim().toLowerCase().replace(/ё/g, 'е');
      const f = D().formulas.filter((x) => !q || (x.name + ' ' + x.formula + ' ' + (x.notes || '')).toLowerCase().replace(/ё/g, 'е').includes(q));
      if (!f.length) { list.appendChild(OM.ui.empty('Ничего не найдено')); return; }
      f.forEach((x) => {
        list.appendChild(h('div', { class: 'card formula-card' + (query && query.f === x.id ? ' hl' : ''), id: 'f-' + x.id },
          h('h3', null, x.name), h('div', { class: 'f-expr' }, x.formula),
          x.vars && x.vars.length ? h('table', { class: 'tbl compact' }, h('thead', null, h('tr', null, h('th', null, 'Переменная'), h('th', null, 'Смысл'), h('th', null, 'Ед. изм.'))), h('tbody', null, x.vars.map((v) => h('tr', null, h('td', null, h('code', null, v.s)), h('td', null, v.m), h('td', null, v.u || ''))))) : null,
          x.example ? h('div', { class: 'tb example' }, h('div', { class: 'ex-title' }, 'Пример'), U.rich(x.example)) : null,
          x.notes ? h('div', { class: 'muted' }, x.notes) : null,
          h('div', { class: 'muted small' }, (x.lecture ? D().lectureShort(x.lecture) + (x.slide ? ', слайд ' + x.slide : '') : ''), ' ', D().theoryByTopic[x.topic] ? h('a', { class: 'link', href: '#/theory/' + D().theoryByTopic[x.topic].id + (x.subtopic ? '?sub=' + encodeURIComponent(x.subtopic) : '') }, 'В теории') : null,
            ' ', h('a', { class: 'link', href: '#/learn?topic=' + x.topic + '&auto=1' }, 'Задания'))));
      });
      if (query && query.f) { const el = document.getElementById('f-' + query.f); if (el) setTimeout(() => el.scrollIntoView({ block: 'center' }), 50); }
    }
    input.addEventListener('input', U.debounce(draw, 120));
    draw();
  }

  OM.pages = OM.pages || {};
  OM.pages.theory = (host, route, query) => {
    if (!route[0]) return theoryIndex(host);
    if (route[0] === 'glossary') return glossaryPage(host, query);
    if (route[0] === 'formulas') return formulasPage(host, query);
    return theorySection(host, route[0], query);
  };
  OM.theoryRender = { renderBlocks, renderBlock };
})(window);
