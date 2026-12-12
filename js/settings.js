/* OM Study — настройки, экспорт/импорт/сброс, проверка банка */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  function applyTheme(mode) {
    const dark = mode === 'dark' || (mode === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0f1115' : '#ffffff');
  }

  function dateToInput(ts) { if (!ts) return ''; const d = new Date(ts); const p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

  function settingsPage(host) {
    function render() {
      U.clear(host);
      host.appendChild(OM.ui.pageHeader('Настройки', 'Все данные хранятся только в вашем браузере.'));
      const s = OM.store.settings();

      const base = h('section', { class: 'card' }, h('h2', null, 'Общие'));
      const grid = h('div', { class: 'form-grid' });
      grid.appendChild(OM.ui.field('Тема оформления', OM.ui.select([{ value: 'auto', label: 'Как в системе' }, { value: 'light', label: 'Светлая' }, { value: 'dark', label: 'Тёмная' }], s.theme, (v) => { OM.store.setSetting('theme', v); applyTheme(v); }, 'Тема оформления')));
      const dateInp = h('input', { class: 'inp', type: 'date', value: dateToInput(s.examDate), 'aria-label': 'Дата экзамена' });
      dateInp.addEventListener('change', () => { OM.store.setSetting('examDate', dateInp.value ? new Date(dateInp.value + 'T09:00:00').getTime() : null); OM.progress.invalidate(); U.toast('Дата экзамена сохранена'); });
      grid.appendChild(OM.ui.field('Дата экзамена', dateInp, 'Если указана, интервалы повторения сокращаются по мере приближения'));
      grid.appendChild(OM.ui.field('Заданий в тренировке по умолчанию', h('input', { class: 'inp num sm', type: 'number', min: 3, max: 100, value: s.learnCount, onchange: (e) => OM.store.setSetting('learnCount', Math.max(3, Math.min(100, parseInt(e.target.value, 10) || 10))) })));
      const cb = h('input', { type: 'checkbox' }); cb.checked = s.includeUnverified; cb.addEventListener('change', () => OM.store.setSetting('includeUnverified', cb.checked));
      grid.appendChild(h('div', { class: 'fld' }, h('label', { class: 'chk' }, cb, h('span', null, 'Включать задания «Требует проверки» в обучение (они не влияют на готовность)'))));
      base.appendChild(grid);
      if (s.examDate) base.appendChild(h('div', { class: 'btn-row' }, OM.ui.btn('Убрать дату экзамена', () => { OM.store.setSetting('examDate', null); OM.progress.invalidate(); render(); }, 'ghost sm')));
      host.appendChild(base);

      const data = h('section', { class: 'card' }, h('h2', null, 'Данные пользователя'));
      data.appendChild(h('p', { class: 'muted' }, 'Прогресс, история, заметки, избранное и настройки хранятся в localStorage браузера (≈ ' + Math.round(OM.store.estimateSize() / 1024) + ' КБ). Скачайте JSON-файл, чтобы перенести их на другое устройство.' + (OM.store.isMemoryOnly() ? ' Сейчас хранилище недоступно — данные не сохраняются!' : '')));
      const fileInp = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'import-file' });
      fileInp.addEventListener('change', () => { const f = fileInp.files[0]; if (f) readImport(f); fileInp.value = ''; });
      data.appendChild(h('div', { class: 'btn-row' },
        OM.ui.btn('⭳ Экспорт прогресса (JSON)', () => { OM.store.downloadExport(); U.toast('Файл сформирован'); }, 'primary'),
        h('label', { class: 'btn', for: 'import-file', tabindex: 0, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInp.click(); } } }, '⭱ Импорт прогресса'), fileInp,
        OM.ui.btn('Сбросить весь прогресс', resetFlow, 'danger')));
      if (OM.store.hasBackup()) data.appendChild(h('div', { class: 'btn-row' }, h('span', { class: 'muted small' }, 'Перед последним импортом сохранена резервная копия.'), OM.ui.btn('Восстановить резервную копию', () => U.confirmDialog('Восстановить резервную копию?', 'Текущие данные будут заменены данными, которые были до последнего импорта.', 'Восстановить', true).then((ok) => { if (ok && OM.store.restoreBackup()) { OM.progress.invalidate(); U.toast('Данные восстановлены'); location.hash = '#/'; } else if (ok) U.toast('Не удалось восстановить', 'error'); }), 'sm')));
      host.appendChild(data);

      const src = h('section', { class: 'card' }, h('h2', null, 'Об учебных материалах'));
      src.appendChild(h('p', null, 'Заданий в банке: ' + D().questions.length + ' (из экзамена — ' + D().questions.filter((q) => q.origin === 'exam').length + ', новых — ' + D().questions.filter((q) => q.origin === 'new').length + '). Проверено по лекции: ' + D().questions.filter((q) => q.verification === 'lecture').length + ', по внешнему источнику: ' + D().questions.filter((q) => q.verification === 'external').length + ', требует проверки: ' + D().questions.filter((q) => q.verification === 'needs_check').length + '.'));
      src.appendChild(h('ul', null, D().sources.map((x) => h('li', null, h('strong', null, x.title), x.note ? ' — ' + x.note : ''))));
      src.appendChild(h('p', { class: 'muted small' }, 'Материалы лекций использованы в пересказе для личной подготовки; оригинальные презентации и фотографии экзаменационных экранов в проект не включены. Ответы сверены с лекциями, но возможны расхождения с позицией преподавателя — особенно в заданиях со статусом «Требует проверки».'));
      src.appendChild(h('details', null, h('summary', null, 'Проверка целостности банка (' + D().issues.length + ' замечаний)'), D().issues.length ? h('ul', null, D().issues.map((x) => h('li', null, x))) : h('p', { class: 'muted' }, 'Замечаний нет.')));
      host.appendChild(src);
    }

    function readImport(file) {
      if (file.size > 20 * 1024 * 1024) { U.toast('Файл слишком большой', 'error'); return; }
      const reader = new FileReader();
      reader.onerror = () => U.toast('Не удалось прочитать файл', 'error');
      reader.onload = () => {
        const v = OM.store.parseImport(String(reader.result));
        if (!v.ok) { U.modal({ title: 'Импорт невозможен', body: h('div', null, h('p', null, 'Файл не прошёл проверку. Текущие данные не изменены.'), h('ul', null, v.errors.map((e) => h('li', null, e)))), actions: [{ label: 'Закрыть', value: true }] }); return; }
        const sum = v.summary;
        const body = h('div', null,
          h('p', null, 'Файл корректен' + (v.exportedAt ? ' (экспорт от ' + U.fmtDateTime(Date.parse(v.exportedAt)) + ')' : '') + '. Содержит: попыток — ' + sum.attempts + ', экзаменов — ' + sum.exams + ', заметок — ' + sum.notes + ', избранных — ' + sum.favorites + ', карточек — ' + sum.cards + '.'),
          v.warnings.length ? h('div', { class: 'warn-box compact' }, v.warnings.join(' ')) : null,
          h('div', { class: 'warn-box compact' }, '⚠ «Заменить» полностью перезапишет текущий прогресс на этом устройстве. «Объединить» добавит записи из файла к текущим. Резервная копия текущих данных создаётся автоматически.'),
          h('div', { class: 'btn-row' }, OM.ui.btn('Сначала скачать текущий прогресс', () => OM.store.downloadExport(), 'sm')));
        U.modal({ title: 'Импорт прогресса', body, actions: [{ label: 'Отмена', value: null }, { label: 'Объединить', value: 'merge' }, { label: 'Заменить', kind: 'danger', value: 'replace' }] }).then((choice) => {
          if (!choice) return;
          try {
            if (choice === 'replace') OM.store.applyReplace(v.data); else OM.store.applyMerge(v.data);
            OM.progress.invalidate();
            applyTheme(OM.store.settings().theme);
            U.toast('Прогресс импортирован');
            render();
          } catch (e) { U.toast('Ошибка импорта: ' + e.message, 'error'); }
        });
      };
      reader.readAsText(file);
    }

    function resetFlow() {
      const chk = h('input', { type: 'checkbox', id: 'reset-ok' });
      const body = h('div', null, h('p', null, 'Будут удалены вся история ответов, результаты экзаменов, заметки, избранное, прогресс карточек и настройки. Действие необратимо.'),
        h('div', { class: 'btn-row' }, OM.ui.btn('⭳ Сначала экспортировать прогресс', () => OM.store.downloadExport(), 'sm primary')),
        h('label', { class: 'chk', for: 'reset-ok' }, chk, h('span', null, 'Я понимаю, что данные будут удалены безвозвратно')));
      U.modal({ title: 'Сбросить весь прогресс?', body, actions: [{ label: 'Отмена', value: false }, { label: 'Удалить всё', kind: 'danger', onClick: (close) => { if (!chk.checked) { U.toast('Подтвердите флажком', 'error'); return; } close(true); } }] }).then((ok) => {
        if (ok) { OM.store.resetAll(); OM.progress.invalidate(); applyTheme('auto'); U.toast('Прогресс сброшен'); location.hash = '#/'; }
      });
    }
    render();
  }

  OM.pages = OM.pages || {};
  OM.pages.settings = settingsPage;
  OM.applyTheme = applyTheme;
})(window);
