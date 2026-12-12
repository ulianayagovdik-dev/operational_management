/* OM Study — личный блокнот */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  function linkLabel(l) {
    if (l.type === 'q') return 'Задание ' + l.id;
    if (l.type === 'topic') return 'Тема: ' + D().topicTitle(l.id);
    if (l.type === 'lecture') return D().lectureShort(l.id);
    if (l.type === 'sub') return 'Подтема: ' + D().subTitle(l.id);
    return l.id;
  }
  function linkHref(l) {
    if (l.type === 'q') return '#/bank?id=' + encodeURIComponent(l.id);
    if (l.type === 'topic' && D().theoryByTopic[l.id]) return '#/theory/' + D().theoryByTopic[l.id].id;
    if (l.type === 'lecture') return '#/theory';
    return '#/theory';
  }

  function allNotes() { return OM.store.get('notes'); }
  function save() { OM.store.commit('notes'); }
  function newNote(links, title) {
    const n = { id: U.uid('n'), title: title || '', text: '', links: links || [], created: Date.now(), updated: Date.now() };
    allNotes().unshift(n);
    save();
    return n;
  }

  /* быстрая заметка из любого места */
  function quickNote(link, title) {
    const existing = allNotes().filter((n) => n.links.some((l) => l.type === link.type && l.id === link.id));
    const ta = h('textarea', { class: 'inp ta', rows: 5, maxlength: 20000, placeholder: 'Ваша заметка…', 'aria-label': 'Текст заметки' });
    const list = h('div', { class: 'muted small' }, existing.length ? 'Уже есть заметок по этому объекту: ' + existing.length + '. ' : '');
    list.appendChild(h('a', { class: 'link', href: '#/notes?link=' + encodeURIComponent(link.type + ':' + link.id) }, existing.length ? 'Открыть в блокноте' : ''));
    U.modal({
      title: 'Заметка: ' + (title || linkLabel(link)),
      body: h('div', null, list, ta),
      actions: [{ label: 'Отмена', value: false }, { label: 'Сохранить', kind: 'primary', value: true }],
    }).then((ok) => {
      if (ok && ta.value.trim()) {
        const n = newNote([link], title || linkLabel(link));
        n.text = ta.value.trim(); n.updated = Date.now(); save();
        U.toast('Заметка сохранена');
      }
    });
    setTimeout(() => ta.focus(), 50);
  }

  function notesPage(host, _route, query) {
    let selId = (query && query.id) || null;
    let filterLink = (query && query.link) || '';
    let search = '';
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Блокнот', 'Личные заметки привязываются к лекциям, темам и заданиям, сохраняются автоматически и входят в экспорт.', [OM.ui.btn('+ Новая заметка', () => { const n = newNote(filterLink ? [{ type: filterLink.split(':')[0], id: filterLink.split(':').slice(1).join(':') }] : [], ''); selId = n.id; render(); }, 'primary')]));
      const layout = h('div', { class: 'notes-layout' });
      const side = h('div', { class: 'notes-side card' });
      const main = h('div', { class: 'notes-main card' });
      const sInp = h('input', { class: 'inp', type: 'search', placeholder: 'Поиск по заметкам…', 'aria-label': 'Поиск по заметкам', value: search });
      side.appendChild(sInp);
      if (filterLink) side.appendChild(h('div', { class: 'muted small' }, 'Фильтр: ' + linkLabel({ type: filterLink.split(':')[0], id: filterLink.split(':').slice(1).join(':') }) + ' ', h('a', { class: 'link', href: '#/notes', onclick: (e) => { e.preventDefault(); filterLink = ''; render(); } }, 'сбросить')));
      const listEl = h('div', { class: 'notes-list' });
      side.appendChild(listEl);
      function drawList() {
        U.clear(listEl);
        const q = search.trim().toLowerCase();
        const notes = allNotes().filter((n) => (!filterLink || n.links.some((l) => l.type + ':' + l.id === filterLink)) && (!q || (n.title + ' ' + n.text).toLowerCase().includes(q))).sort((a, b) => b.updated - a.updated);
        if (!notes.length) listEl.appendChild(h('p', { class: 'muted' }, allNotes().length ? 'Ничего не найдено.' : 'Заметок пока нет.'));
        notes.forEach((n) => listEl.appendChild(h('button', { type: 'button', class: 'note-item' + (n.id === selId ? ' sel' : ''), onclick: () => { selId = n.id; render(); } },
          h('strong', null, n.title || 'Без названия'), h('span', { class: 'muted small' }, (n.text || '').slice(0, 70) || 'пусто'), h('span', { class: 'muted small' }, U.fmtDate(n.updated)))));
      }
      sInp.addEventListener('input', U.debounce(() => { search = sInp.value; drawList(); }, 150));
      drawList();
      const note = allNotes().find((n) => n.id === selId);
      if (!note) main.appendChild(h('p', { class: 'muted' }, 'Выберите заметку слева или создайте новую.'));
      else {
        const status = h('span', { class: 'muted small', role: 'status' }, 'Сохранено');
        const touch = U.debounce(() => { note.updated = Date.now(); save(); status.textContent = 'Сохранено ' + new Date().toLocaleTimeString('ru-RU'); drawList(); }, 400);
        const title = h('input', { class: 'inp', type: 'text', maxlength: 300, value: note.title, placeholder: 'Название', 'aria-label': 'Название заметки', oninput: (e) => { note.title = e.target.value; status.textContent = 'Сохранение…'; touch(); } });
        const text = h('textarea', { class: 'inp ta', rows: 14, maxlength: 50000, 'aria-label': 'Текст заметки', placeholder: 'Текст заметки…', oninput: (e) => { note.text = e.target.value; status.textContent = 'Сохранение…'; touch(); } });
        text.value = note.text;
        const links = h('div', { class: 'chips' });
        function drawLinks() {
          U.clear(links);
          note.links.forEach((l, idx) => links.appendChild(h('span', { class: 'chip' }, h('a', { href: linkHref(l) }, linkLabel(l)), h('button', { type: 'button', class: 'chip-x', 'aria-label': 'Убрать привязку', onclick: () => { note.links.splice(idx, 1); save(); drawLinks(); } }, '×'))));
        }
        drawLinks();
        const lecSel = OM.ui.select([{ value: '', label: '+ привязать к лекции/теме…' }].concat(D().topics.lectures.map((l) => ({ value: 'lecture:' + l.id, label: D().lectureShort(l.id) }))).concat(D().topics.lectures.flatMap((l) => l.topics.map((t) => ({ value: 'topic:' + t.id, label: 'Тема: ' + t.title })))), '', (v) => {
          if (!v) return; const [type, ...rest] = v.split(':'); const id = rest.join(':');
          if (!note.links.some((l) => l.type === type && l.id === id)) { note.links.push({ type, id }); save(); drawLinks(); }
        }, 'Привязать заметку');
        const qInp = h('input', { class: 'inp sm', type: 'text', placeholder: 'ID задания (напр. ex-005)', 'aria-label': 'ID задания', onkeydown: (e) => {
          if (e.key === 'Enter') { const id = e.target.value.trim(); if (D().qById[id]) { note.links.push({ type: 'q', id }); save(); drawLinks(); e.target.value = ''; } else U.toast('Задание не найдено', 'error'); }
        } });
        main.appendChild(h('div', { class: 'note-edit' }, title, text, links, h('div', { class: 'form-grid' }, lecSel, qInp), h('div', { class: 'btn-row' }, status,
          OM.ui.btn('Удалить', () => U.confirmDialog('Удалить заметку?', 'Действие необратимо.', 'Удалить', true).then((ok) => { if (ok) { const a = allNotes(); a.splice(a.indexOf(note), 1); save(); selId = null; render(); } }), 'danger ghost'))));
      }
      layout.appendChild(side); layout.appendChild(main);
      host.appendChild(layout);
    }
    render();
  }

  OM.pages = OM.pages || {};
  OM.pages.notes = notesPage;
  OM.notes = { quickNote, newNote, linkLabel, linkHref };
})(window);
