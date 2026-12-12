/* OM Study — адаптивный подбор заданий */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const U = OM.util;

  function weightedSample(items, n, weightFn, rng, maxPerTopic) {
    const pool = items.slice();
    const out = [];
    const perTopic = {};
    while (out.length < n && pool.length) {
      const ws = pool.map((it) => Math.max(0.0001, weightFn(it)));
      const tot = U.sum(ws);
      let r = rng() * tot;
      let idx = 0;
      for (; idx < pool.length; idx++) { r -= ws[idx]; if (r <= 0) break; }
      idx = Math.min(idx, pool.length - 1);
      const it = pool.splice(idx, 1)[0];
      const t = it.q.topic;
      if (maxPerTopic && (perTopic[t] || 0) >= maxPerTopic && pool.some((x) => (perTopic[x.q.topic] || 0) < maxPerTopic)) continue;
      perTopic[t] = (perTopic[t] || 0) + 1;
      out.push(it);
    }
    return out;
  }

  const Adaptive = {
    /* Возвращает [{q, reason, priority}] */
    pick(n, opts) {
      opts = opts || {};
      const now = Date.now();
      const rng = opts.rng || Math.random;
      const includeUnverified = opts.includeUnverified !== undefined ? opts.includeUnverified : false;
      const states = OM.progress.states();
      const topicRows = {};
      OM.analytics.byTopic().forEach((t) => { topicRows[t.id] = t; });
      const exam = OM.store.settings().examDate;
      const daysLeft = exam && exam > now ? U.daysBetween(now, exam) : null;
      const urgent = daysLeft !== null && daysLeft <= 14;

      const cand = OM.data.questions.filter((q) => (includeUnverified || q._scored) && !OM.store.mark(q.id).excluded);
      const seen = [], fresh = [];
      cand.forEach((q) => {
        const st = states[q.id];
        const tr = topicRows[q.topic];
        const topicWeak = tr && tr.attempted ? 1 - tr.mastery / 100 : 0.7;
        if (!st) { fresh.push({ q, st: null, topicWeak }); return; }
        seen.push({ q, st, topicWeak });
      });

      const recentCut = now - 10 * 60 * 1000;
      const due = [], rest = [];
      seen.forEach((it) => {
        const isDue = it.st.dueTs <= now || it.st.lastResult !== 'correct';
        // свежий неверный ответ в течение 10 минут не повторяем сразу
        if (it.st.lastTs > recentCut && !opts.allowRecent) return;
        (isDue ? due : rest).push(it);
      });

      const dueW = (it) => {
        const overdue = Math.max(0, (now - it.st.dueTs) / U.DAY);
        const diffMatch = it.topicWeak > 0.5 ? (it.q.difficulty <= 2 ? 1.2 : 0.8) : it.q.difficulty >= 2 ? 1.2 : 0.9;
        return (0.5 + Math.min(0.3, overdue * 0.05) + (1 - it.st.lastScore) * 0.3 + it.st.lapses * 0.06 + it.topicWeak * 0.4) * diffMatch;
      };
      const freshW = (it) => {
        const diffMatch = it.topicWeak > 0.5 ? (it.q.difficulty <= 2 ? 1.2 : 0.7) : it.q.difficulty >= 2 ? 1.2 : 0.9;
        return (0.3 + it.topicWeak * 0.5 + (it.q.origin === 'new' ? 0.05 : 0)) * diffMatch;
      };
      const restW = (it) => 0.05 + (1 - OM.progress.mastery(it.st, now)) * 0.15;

      // квота: смесь знакомых и новых; при близком экзамене больше новых для охвата
      const newShare = (fresh.length ? (urgent ? 0.5 : seen.length < 5 ? 0.8 : 0.4) : 0);
      let nFresh = Math.min(fresh.length, Math.round(n * newShare));
      let nDue = Math.min(due.length, n - nFresh);
      nFresh = Math.min(fresh.length, n - nDue);
      const maxPerTopic = Math.max(2, Math.ceil(n * 0.4));
      const pickedDue = weightedSample(due, nDue, dueW, rng, maxPerTopic).map((it) => ({ q: it.q, priority: dueW(it), reason: it.st.lastResult === 'wrong' ? 'ошибка' : it.st.lastResult === 'partial' ? 'частично верно' : it.topicWeak > 0.5 ? 'слабая тема' : 'пора повторить' }));
      const pickedFresh = weightedSample(fresh, nFresh, freshW, rng, maxPerTopic).map((it) => ({ q: it.q, priority: freshW(it), reason: it.topicWeak > 0.5 ? 'слабая тема · новое' : 'новое' }));
      let out = pickedDue.concat(pickedFresh);
      if (out.length < n) {
        const chosen = new Set(out.map((x) => x.q.id));
        const more = weightedSample(rest.filter((it) => !chosen.has(it.q.id)), n - out.length, restW, rng).map((it) => ({ q: it.q, priority: restW(it), reason: 'закрепление' }));
        out = out.concat(more);
      }
      if (out.length < n) {
        // всё в 10-минутном окне — допускаем недавние
        const chosen = new Set(out.map((x) => x.q.id));
        const extra = seen.filter((it) => !chosen.has(it.q.id)).sort((a, b) => dueW(b) - dueW(a)).slice(0, n - out.length).map((it) => ({ q: it.q, priority: dueW(it), reason: 'закрепление' }));
        out = out.concat(extra);
      }
      return U.shuffle(out, rng);
    },
  };
  OM.adaptive = Adaptive;
})(window);
