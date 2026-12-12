/* OM Study — аналитика обучения и оценка готовности к экзамену */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;
  const DIFF_W = { 1: 1, 2: 1.25, 3: 1.5 };

  // Пороги освоения темы (в процентах)
  const GREEN = 75, YELLOW = 45;

  function scoredQuestions() { return OM.data.questions.filter((q) => q._scored); }

  function statusOf(pct, attempted) {
    if (!attempted) return { key: 'gray', label: 'Не изучалась' };
    if (pct >= GREEN) return { key: 'green', label: 'Высокий уровень' };
    if (pct >= YELLOW) return { key: 'yellow', label: 'Нужно закрепление' };
    return { key: 'red', label: 'Недостаточно' };
  }

  function topicStats(qs, now) {
    const states = OM.progress.states();
    let weight = 0, msum = 0, attempted = 0, attempts = 0, correct = 0, partial = 0, wrong = 0, scoreSum = 0, errors = 0, review = 0, mastered = 0;
    const reviewIds = OM.progress.reviewIds();
    qs.forEach((q) => {
      const w = DIFF_W[q.difficulty] || 1;
      const st = states[q.id];
      weight += w;
      if (st) {
        attempted++;
        attempts += st.n; correct += st.nCorrect; partial += st.nPartial; wrong += st.nWrong; scoreSum += st.scoreSum;
        errors += st.nWrong + st.nPartial;
        msum += w * OM.progress.mastery(st, now);
        if (OM.progress.isMastered(st)) mastered++;
      }
      if (reviewIds.has(q.id)) review++;
    });
    const pct = weight ? (100 * msum) / weight : 0;
    return {
      available: qs.length, attempted, attempts, correct, partial, wrong, errors, review, mastered,
      accuracy: attempts ? Math.round((100 * scoreSum) / attempts) : null,
      mastery: Math.round(pct), status: statusOf(pct, attempted), unsolved: qs.length - attempted,
    };
  }

  const A = {
    GREEN, YELLOW, statusOf,

    overall() {
      const now = Date.now();
      const qs = scoredQuestions();
      const ids = new Set(qs.map((q) => q.id));
      const attempts = OM.store.get('attempts').filter((a) => ids.has(a.qid));
      const states = OM.progress.states();
      const uniq = qs.filter((q) => states[q.id]).length;
      let correct = 0, partial = 0, wrong = 0, time = 0;
      attempts.forEach((a) => {
        if (a.result === 'correct') correct++; else if (a.result === 'partial') partial++; else wrong++;
        time += a.timeMs || 0;
      });
      const mastered = qs.filter((q) => OM.progress.isMastered(states[q.id])).length;
      const exams = OM.store.get('exams').filter((e) => !e.abandoned);
      const reviewIds = OM.progress.reviewIds();
      const reviewScored = Array.from(reviewIds).filter((id) => ids.has(id)).length;
      const lastExam = exams.length ? exams[exams.length - 1] : null;
      const finalGrades = exams.map((e) => e.grade10).filter((x) => typeof x === 'number');
      return {
        bank: OM.data.questions.length, bankScored: qs.length, bankUnverified: OM.data.questions.length - qs.length,
        attempts: attempts.length, unique: uniq, mastered, correct, partial, wrong,
        accuracy: attempts.length ? Math.round((100 * correct) / attempts.length) : null,
        review: reviewScored,
        avgTimeMs: attempts.length ? time / attempts.length : 0, totalTimeMs: time,
        exams: exams.length, lastExam, avgExam: finalGrades.length ? U.avg(finalGrades) : null,
        readiness: A.readiness(now),
      };
    },

    byLecture() {
      const now = Date.now();
      return OM.data.topics.lectures.map((L) => {
        const topics = L.topics.map((t) => {
          const subs = (t.subtopics || []).map((s) => Object.assign({ id: s.id, title: s.title }, topicStats(OM.data.questionsOfSub(s.id).filter((q) => q._scored), now)));
          return Object.assign({ id: t.id, title: t.title, subs }, topicStats(OM.data.questionsOfTopic(t.id).filter((q) => q._scored), now));
        });
        const lq = scoredQuestions().filter((q) => q.lecture === L.id);
        return Object.assign({ id: L.id, title: L.title, topics }, topicStats(lq, now));
      });
    },
    byTopic() {
      const now = Date.now();
      const out = [];
      OM.data.topics.lectures.forEach((L) => L.topics.forEach((t) => {
        out.push(Object.assign({ id: t.id, title: t.title, lecture: L.id }, topicStats(OM.data.questionsOfTopic(t.id).filter((q) => q._scored), now)));
      }));
      return out;
    },

    /* Рекомендации «Темы для повторения» */
    weakTopics(limit) {
      const now = Date.now();
      const rows = A.byTopic().filter((t) => t.available > 0);
      const states = OM.progress.states();
      const totalAttempts = OM.store.get('attempts').length;
      const res = rows.map((t) => {
        const qs = OM.data.questionsOfTopic(t.id).filter((q) => q._scored);
        let lastTs = 0;
        let newTotal = 0, newBad = 0;
        qs.forEach((q) => {
          const st = states[q.id];
          if (st) {
            lastTs = Math.max(lastTs, st.lastTs);
            if (q.origin === 'new') { newTotal++; if (st.lastResult !== 'correct') newBad++; }
          }
        });
        const errRate = t.attempts ? t.errors / t.attempts : 0;
        const unsolved = t.unsolved / t.available;
        const stale = lastTs ? Math.min(1, (now - lastTs) / (14 * U.DAY)) : 0;
        const poorNew = newTotal ? newBad / newTotal : 0;
        const weakness = 1 - t.mastery / 100;
        const priority = 0.45 * weakness + 0.2 * errRate + 0.15 * unsolved + 0.1 * stale + 0.1 * poorNew;
        const reasons = [];
        if (t.attempts && errRate >= 0.3) reasons.push('много ошибок (' + t.errors + ' из ' + t.attempts + ' попыток)');
        if (t.attempted && t.mastery < YELLOW) reasons.push('освоение ' + t.mastery + '%');
        if (t.unsolved > 0 && t.unsolved / t.available >= 0.5) reasons.push('не решено ' + t.unsolved + ' из ' + t.available + ' заданий');
        if (lastTs && stale >= 0.5) reasons.push('давно не повторялась (' + U.daysBetween(lastTs, now) + ' дн.)');
        if (poorNew >= 0.5 && newTotal) reasons.push('ошибки в новых заданиях');
        if (!t.attempted) reasons.push('тема ещё не изучалась');
        return Object.assign({}, t, { priority, reasons });
      }).filter((t) => t.status.key !== 'green' || t.review > 0);
      res.sort((a, b) => b.priority - a.priority);
      return totalAttempts === 0 ? [] : res.slice(0, limit || 5);
    },

    /* Ориентировочная готовность 0..100 или null при отсутствии данных */
    readiness(now) {
      now = now || Date.now();
      const qs = scoredQuestions();
      const states = OM.progress.states();
      const attemptedQs = qs.filter((q) => states[q.id]);
      if (!attemptedQs.length) return null;
      const comps = [];
      const parts = [];
      // 1. охват уникальных заданий (макс. вклад: уникальные задания считаются один раз)
      const cov = attemptedQs.length / qs.length;
      comps.push({ key: 'coverage', label: 'Охват заданий', w: 0.15, v: cov, note: attemptedQs.length + ' из ' + qs.length + ' заданий решено хотя бы раз' });
      // 2. охват тем
      const topics = A.byTopic().filter((t) => t.available > 0);
      const covT = topics.filter((t) => t.attempted >= Math.min(2, t.available)).length / topics.length;
      comps.push({ key: 'topics', label: 'Охват тем', w: 0.1, v: covT, note: 'темы, по которым решено не менее 2 заданий' });
      // 3. устойчивое освоение (сложность учитывается весами; повторение одного задания не растит выше потолка стадии)
      let wsum = 0, msum = 0;
      qs.forEach((q) => { const w = DIFF_W[q.difficulty] || 1; wsum += w; msum += w * OM.progress.mastery(states[q.id], now); });
      comps.push({ key: 'mastery', label: 'Освоение и устойчивость знаний', w: 0.35, v: msum / wsum, note: 'учитывает сложность и интервальное повторение' });
      // 4. последние результаты: последние 30 уникальных заданий
      const last = attemptedQs.slice().sort((a, b) => states[b.id].lastTs - states[a.id].lastTs).slice(0, 30);
      comps.push({ key: 'recent', label: 'Последние результаты', w: 0.1, v: U.avg(last.map((q) => states[q.id].lastScore)), note: 'последние ' + last.length + ' заданий (по одному ответу на задание)' });
      // 5. новые задания
      const newQ = attemptedQs.filter((q) => q.origin === 'new');
      if (newQ.length >= 3) comps.push({ key: 'new', label: 'Новые задания', w: 0.1, v: U.avg(newQ.map((q) => states[q.id].lastScore)), note: 'решено ' + newQ.length + ' новых заданий' });
      // 6. пробные экзамены
      const exams = OM.store.get('exams').filter((e) => !e.abandoned && typeof e.grade10 === 'number').slice(-3);
      if (exams.length) comps.push({ key: 'exams', label: 'Пробные экзамены', w: 0.2, v: U.avg(exams.map((e) => e.grade10)) / 10, note: 'последние ' + exams.length + ' экз.' });
      const totalW = U.sum(comps.map((c) => c.w));
      let val = 0;
      comps.forEach((c) => { c.share = c.w / totalW; val += c.v * c.share; });
      // штраф за малый объём данных: при <15 решённых заданий готовность не может быть высокой
      const dataFactor = Math.min(1, attemptedQs.length / 15);
      val = val * (0.5 + 0.5 * dataFactor);
      return { value: Math.round(100 * val), parts: comps, dataFactor };
    },

    /* Динамика: ежедневная точность и количество попыток */
    timeline(days) {
      const ids = new Set(scoredQuestions().map((q) => q.id));
      const att = OM.store.get('attempts').filter((a) => ids.has(a.qid));
      const byDay = {};
      att.forEach((a) => {
        const d = U.startOfDay(a.ts);
        const o = byDay[d] || (byDay[d] = { ts: d, n: 0, score: 0, correct: 0 });
        o.n++; o.score += a.score; if (a.result === 'correct') o.correct++;
      });
      const arr = Object.keys(byDay).map((k) => byDay[k]).sort((x, y) => x.ts - y.ts);
      arr.forEach((o) => { o.acc = o.score / o.n; });
      return days ? arr.slice(-days) : arr;
    },
    examSeries() {
      return OM.store.get('exams').filter((e) => !e.abandoned).map((e) => ({ ts: e.finishedAt, grade: e.grade10, preliminary: !!e.preliminary, id: e.id }));
    },
    byMode() {
      const out = {};
      OM.store.get('attempts').forEach((a) => { out[a.mode] = (out[a.mode] || 0) + 1; });
      return out;
    },
  };
  OM.analytics = A;
})(window);
