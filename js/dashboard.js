/* OM Study — главная (персональный дашборд) */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const { h } = U;
  const D = () => OM.data;

  function greeting() {
    const hr = new Date().getHours();
    return hr < 5 ? 'Доброй ночи' : hr < 12 ? 'Доброе утро' : hr < 18 ? 'Добрый день' : 'Добрый вечер';
  }

  function quickGrid() {
    const items = [
      ['book', 'Обучение по темам', 'Выбор темы, мгновенная обратная связь', '#/learn'],
      ['exam', 'Пробный экзамен', 'Таймер, оценка по 10-балльной шкале', '#/exam'],
      ['brain', 'Адаптивная тренировка', 'Слабые темы и интервальное повторение', '#/adaptive'],
      ['refresh', 'Работа над ошибками', 'Повторение неверных ответов', '#/errors'],
      ['bolt', 'Перед экзаменом', 'Быстрое повторение', '#/preexam'],
      ['theory', 'Теория', 'Шпаргалка и конспект', '#/theory'],
    ];
    return h('div', { class: 'quick-grid' }, items.map((i) => h('a', { class: 'quick', href: i[3] }, OM.util.icon(i[0], 22), h('div', null, h('strong', null, i[1]), h('div', { class: 'muted small' }, i[2])))));
  }

  function dashboard(host) {
    U.clear(host);
    const ov = OM.analytics.overall();
    const hasData = OM.store.get('attempts').length > 0;
    host.appendChild(OM.ui.pageHeader(greeting() + '!', 'OM Study — тренажёр по операционному менеджменту и управлению процессами (НИУ ВШЭ)'));

    // продолжение
    const sess = OM.store.get('activeSession');
    const exam = OM.store.get('activeExam');
    if (sess || exam) {
      const box = h('section', { class: 'card resume' });
      if (exam) box.appendChild(h('div', { class: 'resume-row' }, h('div', null, h('strong', null, 'Незавершённый экзамен: '), exam.title, h('span', { class: 'muted' }, exam.endsAt > Date.now() ? ' — осталось ' + U.fmtClock(exam.endsAt - Date.now()) : ' — время истекло')), OM.ui.link('Продолжить экзамен', '#/exam/run', 'primary')));
      if (sess) {
        const done = Object.keys(sess.states || {}).filter((k) => sess.states[k].checked).length;
        box.appendChild(h('div', { class: 'resume-row' }, h('div', null, h('strong', null, 'Незавершённая тренировка: '), sess.title, h('span', { class: 'muted' }, ' — ' + done + ' из ' + sess.qids.length)), OM.ui.link('Продолжить тренировку', '#' + ({ errors: '/errors', adaptive: '/adaptive', favorites: '/favorites', preexam: '/preexam' }[sess.mode] || '/learn'), 'primary')));
      }
      host.appendChild(box);
    }

    if (!hasData) {
      host.appendChild(h('section', { class: 'card onboarding' },
        h('h2', null, 'Начните подготовку'),
        h('p', { class: 'muted' }, 'Здесь появятся ваши реальные результаты: готовность к экзамену, прогресс по темам и рекомендации. Пока вы не решили ни одного задания, показателей нет — и это нормально.'),
        h('ol', { class: 'steps' },
          h('li', null, h('a', { href: '#/theory' }, 'Прочитайте шпаргалку'), ' по первой теме или откройте словарь терминов.'),
          h('li', null, h('a', { href: '#/learn' }, 'Решите задания по теме'), ' — после каждого ответа вы увидите решение.'),
          h('li', null, h('a', { href: '#/exam' }, 'Пройдите пробный экзамен'), ', когда освоите основные темы.')),
        h('div', { class: 'stat-grid' }, OM.ui.statCard('Заданий в банке', String(ov.bank), ov.bankScored + ' проверенных'), OM.ui.statCard('Тем', String(OM.analytics.byTopic().length), ''), OM.ui.statCard('Карточек', String(D().cards.length), ''), OM.ui.statCard('Терминов в словаре', String(D().glossary.length), ''))));
      host.appendChild(OM.ui.card('Быстрый переход', quickGrid()));
      return;
    }

    // готовность + показатели
    const r = ov.readiness;
    const readyCard = h('section', { class: 'card readiness' }, h('h2', null, 'Ориентировочная готовность к экзамену'));
    if (r) {
      readyCard.appendChild(h('div', { class: 'ready-row' }, OM.charts.gauge(r.value),
        h('div', null, h('p', null, r.value >= 75 ? 'Хороший уровень подготовки.' : r.value >= 45 ? 'Есть что закрепить.' : 'Нужно больше практики.'),
          h('p', { class: 'muted small' }, 'Показатель ориентировочный и не гарантирует конкретную оценку на настоящем экзамене. В расчёте учтены охват заданий и тем, устойчивость знаний, сложность, результаты новых заданий и пробных экзаменов; многократное решение одного задания не завышает показатель; непроверенные задания исключены.'))));
      readyCard.appendChild(h('details', null, h('summary', null, 'Из чего складывается'), h('ul', null, r.parts.map((p) => h('li', null, h('strong', null, p.label + ': '), Math.round(p.v * 100) + '% (вес ' + Math.round(p.share * 100) + '%) — ' + p.note))), r.dataFactor < 1 ? h('p', { class: 'muted small' }, 'Данных пока мало (решено меньше 15 заданий) — показатель занижен.') : null));
    } else readyCard.appendChild(h('p', { class: 'muted' }, 'Недостаточно данных по проверенным заданиям.'));
    host.appendChild(readyCard);

    const last = ov.lastExam;
    host.appendChild(h('div', { class: 'stat-grid' },
      OM.ui.statCard('Пройдено заданий', ov.unique + ' / ' + ov.bankScored, 'уникальных; попыток: ' + ov.attempts),
      OM.ui.statCard('Освоено', String(ov.mastered), 'устойчиво верных'),
      OM.ui.statCard('Точность', ov.accuracy !== null ? ov.accuracy + '%' : '—', ov.correct + ' верно · ' + ov.partial + ' частично · ' + ov.wrong + ' неверно'),
      OM.ui.statCard('На повторение', String(ov.review), 'заданий'),
      OM.ui.statCard('Последний экзамен', last ? U.fmtNum(last.grade10, 2) + ' / 10' : 'нет', last ? (last.preliminary ? 'предварительно · ' : '') + U.fmtDate(last.finishedAt) : 'пока не проходили'),
      OM.ui.statCard('Время обучения', U.fmtDur(ov.totalTimeMs), 'среднее на задание: ' + U.fmtDur(ov.avgTimeMs))));

    // слабые темы
    const weak = OM.analytics.weakTopics(5);
    const wk = h('section', { class: 'card' }, h('h2', null, 'Темы для повторения'));
    if (!weak.length) wk.appendChild(h('p', { class: 'muted' }, 'Критичных пробелов не найдено — продолжайте решать новые задания.'));
    weak.forEach((t) => {
      const sec = D().theoryByTopic[t.id];
      wk.appendChild(h('div', { class: 'weak-row' },
        h('div', { class: 'weak-main' }, h('strong', null, t.title), OM.ui.statusBadge(t.status), h('div', { class: 'muted small' }, t.reasons.join(' · '))),
        OM.ui.progressBar(t.mastery, t.status.key, 'Освоение'),
        h('div', { class: 'btn-row' }, sec ? OM.ui.link('Теория', '#/theory/' + sec.id, 'sm') : null, OM.ui.link('Тренировка', '#/learn?topic=' + t.id + '&auto=1', 'sm primary'))));
    });
    host.appendChild(wk);

    // динамика и темы
    const tl = OM.analytics.timeline(14);
    const two = h('div', { class: 'two-col' });
    two.appendChild(OM.ui.card('Динамика обучения (точность по дням)', tl.length ? OM.charts.lineChart(tl.map((o) => ({ x: new Date(o.ts).toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }), y: Math.round(o.acc * 100), note: o.n + ' ответов' })), { max: 100, fmtY: (v) => Math.round(v) + '%', label: 'Динамика точности', height: 200 }) : h('p', { class: 'muted' }, 'Нет данных')));
    const lec = OM.analytics.byLecture();
    two.appendChild(OM.ui.card('Прогресс по лекциям', h('div', { class: 'lec-prog' }, lec.filter((L) => L.available).map((L) => h('div', { class: 'tt-row' }, h('span', null, D().lectureShort(L.id)), OM.ui.progressBar(L.mastery, L.status.key, 'Освоение: ' + D().lectureShort(L.id)), h('span', { class: 'muted' }, L.mastery + '%'), OM.ui.statusBadge(L.status))))));
    host.appendChild(two);
    host.appendChild(OM.ui.card('Быстрый переход', quickGrid()));
  }

  OM.pages = OM.pages || {};
  OM.pages.home = dashboard;
})(window);
