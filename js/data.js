/* OM Study — загрузка и индексация учебных данных */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});

  const FILES = ['topics', 'questions', 'theory', 'flashcards', 'glossary', 'formulas', 'sources', 'exam'];
  const ORIGIN_LABEL = { exam: 'Из экзамена', new: 'Новое задание' };
  const VERIF_LABEL = { lecture: 'Проверено по лекции', external: 'Проверено по внешнему источнику', needs_check: 'Требует проверки' };
  const TYPE_LABEL = {
    single: 'Один ответ', multi: 'Несколько ответов', numeric: 'Числовой ответ', multi_numeric: 'Расчёт (несколько показателей)',
    open: 'Открытый вопрос', case: 'Практический кейс', table_fill: 'Заполнение таблицы', match: 'Соотнесение', interactive: 'Интерактивное задание',
  };
  const DIFF_LABEL = { 1: 'Базовый', 2: 'Средний', 3: 'Высокий' };

  const D = {
    ORIGIN_LABEL, VERIF_LABEL, TYPE_LABEL, DIFF_LABEL,
    topics: null, questions: [], qById: {}, theory: [], theoryByTopic: {}, theoryById: {},
    cards: [], cardById: {}, glossary: [], formulas: [], sources: [], examCfg: null,
    topicIdx: {}, subIdx: {}, lectureIdx: {}, issues: [],

    async load() {
      const v = '?v=' + OM.store.APP_VERSION;
      const res = await Promise.all(FILES.map((f) =>
        fetch('data/' + f + '.json' + v, { cache: 'no-cache' }).then((r) => {
          if (!r.ok) throw new Error('data/' + f + '.json: HTTP ' + r.status);
          return r.json();
        })
      ));
      const raw = {};
      FILES.forEach((f, i) => { raw[f] = res[i]; });
      D.build(raw);
    },

    build(raw) {
      D.issues = [];
      D.topics = raw.topics;
      D.topicIdx = {}; D.subIdx = {}; D.lectureIdx = {};
      (raw.topics.lectures || []).forEach((L) => {
        D.lectureIdx[L.id] = L;
        (L.topics || []).forEach((t) => {
          D.topicIdx[t.id] = Object.assign({}, t, { lecture: L.id });
          (t.subtopics || []).forEach((s) => { D.subIdx[s.id] = Object.assign({}, s, { topic: t.id, lecture: L.id }); });
        });
      });

      D.questions = [];
      D.qById = {};
      (raw.questions.questions || []).forEach((q) => {
        if (!q || !q.id) { D.issues.push('Задание без id'); return; }
        if (D.qById[q.id]) { D.issues.push('Дубликат id: ' + q.id); return; }
        D.normalizeQuestion(q);
        D.questions.push(q);
        D.qById[q.id] = q;
      });

      D.theory = raw.theory.sections || [];
      D.theoryByTopic = {}; D.theoryById = {};
      D.theory.forEach((s) => { D.theoryById[s.id] = s; D.theoryByTopic[s.topic] = s; });
      D.cards = raw.flashcards.cards || [];
      D.cardById = {};
      D.cards.forEach((c) => { D.cardById[c.id] = c; });
      D.glossary = raw.glossary.terms || [];
      D.formulas = raw.formulas.formulas || [];
      D.sources = raw.sources.sources || [];
      D.examCfg = raw.exam;
      D.questions.forEach((q) => { q._theoryId = q.theory && D.theoryById[q.theory] ? q.theory : (D.theoryByTopic[q.topic] ? D.theoryByTopic[q.topic].id : null); });
    },

    normalizeQuestion(q) {
      q.type = q.type || 'single';
      q.options = q.options || [];
      q.difficulty = [1, 2, 3].includes(q.difficulty) ? q.difficulty : 2;
      q.verification = ['lecture', 'external', 'needs_check'].includes(q.verification) ? q.verification : 'needs_check';
      q.origin = q.origin === 'new' ? 'new' : 'exam';
      q.tags = q.tags || [];
      q.slides = q.slides || (q.slide ? [q.slide] : []);
      q.points = q.points || 1;
      q.rev = q.rev || 1;
      q._scored = q.verification !== 'needs_check';
      const tset = new Set();
      if (q.topic) tset.add(q.topic);
      [q.subtopic].concat(q.topics2 || []).forEach((s) => {
        if (!s) return;
        const t = s.indexOf('.') >= 0 ? s.slice(0, s.indexOf('.')) : s;
        tset.add(t);
      });
      q._topics = Array.from(tset);
      q._subs = [q.subtopic].concat((q.topics2 || []).filter((x) => x && x.indexOf('.') >= 0)).filter(Boolean);
      if (!q.topic && q._topics.length) q.topic = q._topics[0];
      if (!q.lecture && q.topic && D.topicIdx[q.topic]) q.lecture = D.topicIdx[q.topic].lecture;
      // проверки целостности (видны в Настройках → Проверка банка)
      if (!D.topicIdx[q.topic]) D.issues.push(q.id + ': неизвестная тема «' + q.topic + '»');
      if (q.subtopic && !D.subIdx[q.subtopic]) D.issues.push(q.id + ': неизвестная подтема «' + q.subtopic + '»');
      if ((q.type === 'single' || q.type === 'multi')) {
        const ids = new Set(q.options.map((o) => o.id));
        (q.correct || []).forEach((c) => { if (!ids.has(c)) D.issues.push(q.id + ': правильный вариант «' + c + '» отсутствует в options'); });
        if (!q.correct || !q.correct.length) D.issues.push(q.id + ': не указан correct');
      }
    },

    scored(q) { return q._scored; },
    topicTitle(id) { return (D.topicIdx[id] && D.topicIdx[id].title) || id || ''; },
    subTitle(id) { return (D.subIdx[id] && D.subIdx[id].title) || id || ''; },
    lectureTitle(id) { return (D.lectureIdx[id] && D.lectureIdx[id].title) || id || ''; },
    lectureShort(id) {
      const m = /^L(\d)$/.exec(id || '');
      if (m) return 'Лекция ' + m[1];
      return { SEM3: 'Семинар 3', RES: 'Исследование по ПТ', A3M: 'Памятка А3' }[id] || id || '';
    },
    sourceRef(q) {
      if (!q.lecture) return q.source || '';
      let s = D.lectureShort(q.lecture);
      if (q.slides && q.slides.length) s += ', ' + (q.slides.length > 1 ? 'слайды ' : 'слайд ') + q.slides.join(', ');
      return s;
    },
    questionsOfTopic(topicId) { return D.questions.filter((q) => q._topics.includes(topicId)); },
    questionsOfSub(subId) { return D.questions.filter((q) => q._subs.includes(subId)); },
    realQuestionIds() { return new Set(D.questions.map((q) => q.id)); },
  };
  OM.data = D;
})(window);
