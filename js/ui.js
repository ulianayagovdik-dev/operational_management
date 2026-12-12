/* OM Study — общие UI-компоненты */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;

  const UI = {
    pageHeader(title, subtitle, actions) {
      return h('header', { class: 'page-head' },
        h('div', null, h('h1', null, title), subtitle ? h('p', { class: 'muted' }, subtitle) : null),
        actions ? h('div', { class: 'page-actions' }, actions) : null);
    },
    progressBar(pct, statusKey, label) {
      const p = Math.max(0, Math.min(100, pct || 0));
      return h('div', { class: 'pbar ' + (statusKey || ''), role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(p), 'aria-label': label || 'Прогресс' }, h('div', { class: 'pbar-fill', style: { width: p + '%' } }));
    },
    statusBadge(status) {
      return h('span', { class: 'status ' + status.key }, h('i', { class: 'dot' }), status.label);
    },
    statCard(label, value, sub, cls) {
      return h('div', { class: 'stat ' + (cls || '') }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), sub ? h('div', { class: 'stat-sub muted' }, sub) : null);
    },
    empty(title, text, actions) {
      return h('div', { class: 'empty' }, h('h3', null, title), text ? h('p', { class: 'muted' }, text) : null, actions ? h('div', { class: 'btn-row' }, actions) : null);
    },
    btn(label, onclick, cls) { return h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick }, label); },
    link(label, href, cls) { return h('a', { class: 'btn ' + (cls || ''), href }, label); },
    card(title, body, cls) { return h('section', { class: 'card ' + (cls || '') }, title ? h('h2', null, title) : null, body); },
    checkGroup(name, options, selected, onChange) {
      const wrap = h('div', { class: 'chk-group', role: 'group', 'aria-label': name });
      options.forEach((o) => {
        const id = U.uid('chk');
        const inp = h('input', { type: 'checkbox', id, value: o.value });
        inp.checked = selected.includes(o.value);
        inp.addEventListener('change', () => onChange(Array.from(wrap.querySelectorAll('input:checked')).map((x) => x.value)));
        wrap.appendChild(h('label', { class: 'chk', for: id }, inp, h('span', null, o.label)));
      });
      return wrap;
    },
    field(label, control, hint) {
      return h('label', { class: 'fld' }, h('span', { class: 'fld-label' }, label), control, hint ? h('span', { class: 'muted small' }, hint) : null);
    },
    select(options, value, onChange, ariaLabel) {
      const s = h('select', { class: 'inp', 'aria-label': ariaLabel || null }, options.map((o) => h('option', { value: o.value }, o.label)));
      s.value = value;
      s.addEventListener('change', () => onChange(s.value));
      return s;
    },
    topicBadgeLink(topicId) {
      return h('a', { class: 'chip', href: '#/theory/' + (OM.data.theoryByTopic[topicId] ? OM.data.theoryByTopic[topicId].id : '') }, OM.data.topicTitle(topicId));
    },
  };
  OM.ui = UI;
})(window);
