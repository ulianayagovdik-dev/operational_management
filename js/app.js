/* OM Study — приложение: маршрутизация, оболочка, тема, запуск */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;

  const NAV = [
    ['home', 'Главная', 'home', ''],
    ['learn', 'Обучение по темам', 'book', 'learn'],
    ['exam', 'Пробный экзамен', 'exam', 'exam'],
    ['errors', 'Работа над ошибками', 'refresh', 'errors'],
    ['adaptive', 'Адаптивная тренировка', 'brain', 'adaptive'],
    ['bank', 'Банк заданий', 'list', 'bank'],
    ['practice', 'Практикум', 'gear', 'practice'],
    ['theory', 'Теория', 'theory', 'theory'],
    ['cards', 'Карточки', 'cards', 'cards'],
    ['favorites', 'Избранное', 'star', 'favorites'],
    ['notes', 'Блокнот', 'note', 'notes'],
    ['preexam', 'Перед экзаменом', 'bolt', 'preexam'],
    ['stats', 'Статистика', 'chart', 'stats'],
    ['settings', 'Настройки', 'gear', 'settings'],
  ];

  const leaveFns = [];
  OM.router = {
    onLeave(fn) { leaveFns.push(fn); },
    parse() {
      const raw = location.hash.replace(/^#\/?/, '');
      const [path, qs] = raw.split('?');
      const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
      const query = {};
      if (qs) qs.split('&').forEach((p) => { const [k, v] = p.split('='); if (k) query[decodeURIComponent(k)] = decodeURIComponent(v || ''); });
      return { page: parts[0] || 'home', route: parts.slice(1), query };
    },
  };

  let view, navEl, mainEl;

  function buildShell() {
    const body = document.body;
    U.clear(body);
    const themeBtn = h('button', { type: 'button', class: 'btn ghost icon-btn', id: 'theme-toggle', 'aria-label': 'Переключить тему оформления', onclick: () => {
      const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      OM.store.setSetting('theme', cur); OM.applyTheme(cur); refreshThemeBtn();
    } });
    const refreshThemeBtn = () => {
      U.clear(themeBtn);
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      themeBtn.appendChild(U.icon(dark ? 'sun' : 'moon'));
      themeBtn.setAttribute('title', dark ? 'Светлая тема' : 'Тёмная тема');
    };
    OM.refreshThemeBtn = refreshThemeBtn;
    refreshThemeBtn();

    navEl = h('nav', { class: 'sidebar', id: 'sidebar', 'aria-label': 'Основная навигация' },
      h('a', { class: 'brand', href: '#/' }, h('span', { class: 'brand-mark' }, 'OM'), h('span', null, h('strong', null, 'OM Study'), h('div', { class: 'muted small' }, 'Операционный менеджмент'))),
      h('ul', { class: 'nav-list' }, NAV.map((n) => h('li', null, h('a', { class: 'nav-link', href: '#/' + n[3], dataset: { page: n[0] } }, U.icon(n[2]), h('span', null, n[1]), h('span', { class: 'nav-badge', id: 'badge-' + n[0], hidden: true }))))),
      h('div', { class: 'sidebar-foot muted small' }, 'Данные хранятся только в вашем браузере.'));

    const searchInput = h('input', { type: 'search', class: 'inp search-inp', id: 'global-search', placeholder: 'Поиск по всему тренажёру…  ( / )', 'aria-label': 'Глобальный поиск', autocomplete: 'off' });
    const panel = h('div', { class: 'search-panel', hidden: true, id: 'search-panel' });
    OM.search.attachHeader(searchInput, panel);
    const menuBtn = h('button', { type: 'button', class: 'btn ghost icon-btn menu-btn', 'aria-label': 'Открыть меню', 'aria-expanded': 'false', 'aria-controls': 'sidebar', onclick: () => toggleNav() }, U.icon('menu'));
    const header = h('header', { class: 'topbar' }, menuBtn, h('div', { class: 'search-wrap' }, U.icon('search', 16), searchInput, panel), themeBtn);
    view = h('div', { class: 'view', id: 'view' });
    mainEl = h('main', { id: 'main', class: 'main', tabindex: '-1' }, view);
    const overlay = h('div', { class: 'nav-overlay', onclick: () => toggleNav(false) });
    body.appendChild(h('a', { class: 'skip', href: '#main', onclick: (e) => { e.preventDefault(); mainEl.focus(); } }, 'Перейти к содержимому'));
    body.appendChild(h('div', { class: 'app' }, navEl, overlay, h('div', { class: 'content' }, header, mainEl)));
    document.addEventListener('keydown', (e) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) { e.preventDefault(); searchInput.focus(); }
      if (e.key === 'Escape') toggleNav(false);
    });
  }

  function toggleNav(force) {
    const open = force !== undefined ? force : !document.body.classList.contains('nav-open');
    document.body.classList.toggle('nav-open', open);
    const b = document.querySelector('.menu-btn');
    if (b) { b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню'); }
  }

  function updateBadges() {
    const errs = OM.progress.errorQueue().length;
    const b = document.getElementById('badge-errors');
    if (b) { b.textContent = String(errs); b.hidden = !errs; }
    const favs = OM.pool.filter({ fav: true }).length;
    const f = document.getElementById('badge-favorites');
    if (f) { f.textContent = String(favs); f.hidden = !favs; }
  }

  function render() {
    while (leaveFns.length) { try { leaveFns.pop()(); } catch (e) { /* ignore */ } }
    const r = OM.router.parse();
    const page = OM.pages[r.page] ? r.page : null;
    navEl.querySelectorAll('.nav-link').forEach((a) => {
      const active = a.dataset.page === (page || 'home');
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    toggleNav(false);
    const host = h('div', { class: 'page page-' + (page || '404') });
    U.clear(view);
    view.appendChild(host);
    try {
      if (!page) host.appendChild(OM.ui.empty('Страница не найдена', 'Такого раздела нет.', [OM.ui.link('На главную', '#/', 'primary')]));
      else OM.pages[page](host, r.route, r.query);
    } catch (e) {
      console.error(e);
      U.clear(host);
      host.appendChild(OM.ui.empty('Не удалось отобразить страницу', 'Произошла ошибка: ' + e.message + '. Ваш прогресс не пострадал.', [OM.ui.link('На главную', '#/', 'primary')]));
    }
    try { updateBadges(); } catch (e) { console.error(e); }
    window.scrollTo(0, 0);
    if (!['exam', 'learn', 'errors', 'adaptive', 'favorites', 'preexam'].includes(r.page)) mainEl.focus({ preventScroll: true });
  }

  function loadError(err) {
    document.body.appendChild(h('div', { class: 'boot-error' }, h('h1', null, 'Не удалось загрузить данные'),
      h('p', null, String(err && err.message ? err.message : err)),
      h('p', null, 'Если вы открыли index.html прямо с диска (file://), браузер блокирует загрузку JSON. Запустите локальный сервер: ', h('code', null, 'python3 -m http.server 8000'), ' в папке проекта и откройте ', h('code', null, 'http://localhost:8000'), ' — либо опубликуйте проект на GitHub Pages.')));
  }

  async function boot() {
    OM.store.init();
    OM.applyTheme(OM.store.settings().theme);
    try {
      await OM.data.load();
    } catch (e) { U.clear(document.body); loadError(e); return; }
    buildShell();
    window.addEventListener('hashchange', render);
    if (window.matchMedia) window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (OM.store.settings().theme === 'auto') { OM.applyTheme('auto'); OM.refreshThemeBtn(); } });
    render();
  }

  document.addEventListener('DOMContentLoaded', boot);
})(window);
