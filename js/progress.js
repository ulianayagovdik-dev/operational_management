/* OM Study — модель прогресса: состояние заданий, интервальное повторение */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const { DAY, daysBetween } = OM.util;

  // дни до следующего повторения по стадиям: 0 — ошибка, 1 — частично/после ошибки, 2 — первый успех, 3 — повторный, 4 — устойчивый
  const BASE_DAYS = [0, 1, 3, 7, 14];
  const RECOVER_WINDOW = 12 * 3600 * 1000;

  let cacheKey = -1;
  let cacheVal = null;

  function emptyState() {
    return { n: 0, nCorrect: 0, nPartial: 0, nWrong: 0, streak: 0, stage: 0, lapses: 0, firstTs: 0, lastTs: 0, lastResult: null, lastScore: 0, dueTs: 0, timeMs: 0, scoreSum: 0, hist: [], selfBased: false };
  }

  function intervalDays(stage, lapses, ts) {
    let d = BASE_DAYS[stage];
    if (stage >= 2) d = Math.max(1, Math.round(d * Math.max(0.5, 1 - 0.15 * lapses)));
    const exam = OM.store.settings().examDate;
    if (exam && exam > ts) {
      const left = daysBetween(ts, exam);
      if (left > 0) d = Math.min(d, Math.max(1, Math.floor(left / 3)));
    }
    return d;
  }

  function applyAttempt(st, a) {
    const prevResult = st.lastResult;
    const prevTs = st.lastTs;
    st.n++;
    if (!st.firstTs) st.firstTs = a.ts;
    st.timeMs += a.timeMs || 0;
    st.scoreSum += a.score;
    st.lastTs = a.ts;
    st.lastScore = a.score;
    st.lastResult = a.result === 'skipped' ? 'wrong' : a.result;
    if (typeof a.self === 'number') st.selfBased = true;
    st.hist.push(st.lastResult === 'correct' ? 1 : st.lastResult === 'partial' ? 0.5 : 0);
    if (st.hist.length > 12) st.hist.shift();
    if (st.lastResult === 'correct') {
      st.nCorrect++;
      if ((prevResult === 'wrong' || prevResult === 'partial') && a.ts - prevTs < RECOVER_WINDOW) {
        st.stage = 1; st.streak = 0; // ошибка → успех в той же тренировке: повторить на следующий день
      } else {
        st.streak++;
        st.stage = Math.min(4, st.streak + 1);
      }
    } else if (st.lastResult === 'partial') {
      st.nPartial++; st.streak = 0; st.stage = 1;
    } else {
      st.nWrong++; st.streak = 0; st.stage = 0; st.lapses++;
    }
    st.dueTs = a.ts + intervalDays(st.stage, st.lapses, a.ts) * DAY;
    return st;
  }

  function compute() {
    const attempts = OM.store.get('attempts');
    const key = attempts.length + ':' + (OM.store.settings().examDate || 0) + ':' + (attempts.length ? attempts[attempts.length - 1].id : '');
    if (key === cacheKey && cacheVal) return cacheVal;
    const map = {};
    const sorted = attempts.slice().sort((a, b) => a.ts - b.ts);
    sorted.forEach((a) => {
      const q = OM.data.qById[a.qid];
      if (q && a.rev !== undefined && q.minRev && a.rev < q.minRev) return; // задание существенно изменено — старые попытки не учитываем
      const st = map[a.qid] || (map[a.qid] = emptyState());
      applyAttempt(st, a);
    });
    cacheKey = key;
    cacheVal = map;
    return map;
  }
  function invalidate() { cacheKey = -1; cacheVal = null; }

  /* мера освоения задания 0..1 */
  function mastery(st, now) {
    if (!st || !st.n) return 0;
    let m;
    if (st.lastResult === 'wrong') m = 0.08;
    else if (st.lastResult === 'partial') m = 0.2 + 0.3 * st.lastScore;
    else m = [0.1, 0.5, 0.65, 0.85, 1][st.stage];
    if (st.selfBased) m = Math.min(m, 0.9);
    if (st.lastResult === 'correct' && now && st.dueTs && now > st.dueTs) {
      const overdue = (now - st.dueTs) / DAY;
      const span = Math.max(1, BASE_DAYS[st.stage]);
      m *= 1 - Math.min(0.25, overdue / (span * 4));
    }
    return Math.max(0, Math.min(1, m));
  }

  const P = {
    BASE_DAYS,
    states: compute,
    invalidate,
    state(qid) { return compute()[qid] || null; },
    mastery,
    isMastered(st) { return !!st && st.lastResult === 'correct' && st.stage >= 3; },

    record(q, info) {
      const score = Math.max(0, Math.min(1, info.score));
      const result = info.skipped ? 'skipped' : OM.grading.resultOf(score);
      const a = {
        id: OM.util.uid('a'), qid: q.id, ts: Date.now(), mode: info.mode || 'learn', score: info.skipped ? 0 : score, result,
        answer: info.answer === undefined ? null : info.answer, timeMs: Math.min(info.timeMs || 0, 30 * 60 * 1000),
        hint: !!info.hint, rev: q.rev || 1, session: info.session || '', skipped: !!info.skipped,
      };
      if (typeof info.self === 'number') a.self = info.self;
      OM.store.addAttempt(a);
      invalidate();
      return a;
    },
    /* итоговая оценка открытых вопросов уже записанной попытки */
    updateAttemptSelf(attemptId, score, self) {
      const arr = OM.store.get('attempts');
      const a = arr.find((x) => x.id === attemptId);
      if (!a) return;
      a.score = score; a.self = self; a.result = OM.grading.resultOf(score);
      OM.store.commit('attempts');
      invalidate();
    },

    errorQueue() {
      const st = compute();
      const out = [];
      Object.keys(st).forEach((qid) => {
        const q = OM.data.qById[qid];
        if (!q) return;
        const s = st[qid];
        const errCount = s.nWrong + s.nPartial;
        if (!errCount) return;
        if (OM.store.mark(qid).excluded) return;
        if (P.isMastered(s)) return;
        out.push({ q, st: s, errCount });
      });
      return out;
    },
    errorHistory() {
      const st = compute();
      return Object.keys(st).filter((k) => OM.data.qById[k] && (st[k].nWrong + st[k].nPartial) > 0).map((k) => ({ q: OM.data.qById[k], st: st[k] }));
    },
    dueIds(now) {
      const t = now || Date.now();
      const st = compute();
      return Object.keys(st).filter((k) => OM.data.qById[k] && st[k].dueTs <= t && !OM.store.mark(k).excluded);
    },
    reviewIds() {
      // «на повторение»: ручная отметка, либо просрочено интервальным повторением, либо последний ответ не полностью верный
      const st = compute();
      const set = new Set();
      const marks = OM.store.get('marks');
      Object.keys(marks).forEach((k) => { if (marks[k].review && OM.data.qById[k]) set.add(k); });
      const now = Date.now();
      Object.keys(st).forEach((k) => {
        if (!OM.data.qById[k] || OM.store.mark(k).excluded) return;
        if (st[k].lastResult !== 'correct' || st[k].dueTs <= now) set.add(k);
      });
      return set;
    },
  };
  OM.progress = P;
})(window);
