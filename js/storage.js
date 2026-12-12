/* OM Study — локальное хранение, экспорт/импорт/сброс */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const { uid } = OM.util;

  const PREFIX = 'omstudy.v1.';
  const SCHEMA_VERSION = 1;
  const APP_VERSION = '1.0.0';
  const APP_ID = 'om-study';

  const DEFAULTS = () => ({
    settings: { theme: 'auto', examDate: null, learnCount: 10, includeUnverified: true, examMinutes: 80 },
    attempts: [], // {id,qid,ts,mode,score,result,answer,timeMs,self,hint,rev,session,skipped}
    marks: {}, // qid -> {fav,review,excluded,note}
    exams: [], // завершённые экзамены
    activeExam: null,
    activeSession: null,
    notes: [], // {id,title,text,links:[{type,id}],created,updated}
    cards: {}, // cardId -> {state,seen,know,unsure,unknown,last}
    viewed: {}, // theory id -> ts
    meta: { created: Date.now() },
  });
  const PARTS = Object.keys(DEFAULTS());

  let memoryOnly = false;
  const cache = {};
  let errorShown = false;

  function lsAvailable() {
    try {
      const k = PREFIX + '__t';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  function readPart(part) {
    const def = DEFAULTS()[part];
    if (memoryOnly) return def;
    try {
      const raw = localStorage.getItem(PREFIX + part);
      if (raw === null) return def;
      const v = JSON.parse(raw);
      if (Array.isArray(def) !== Array.isArray(v) && v !== null) return def;
      if (part === 'settings') return Object.assign(def, v);
      return v === null ? def : v;
    } catch (e) {
      // повреждённые данные не затираем — сохраняем копию под отдельным ключом
      try { localStorage.setItem(PREFIX + part + '.corrupt.' + Date.now(), localStorage.getItem(PREFIX + part)); } catch (e2) {}
      return def;
    }
  }

  function writePart(part) {
    if (memoryOnly) return false;
    try {
      localStorage.setItem(PREFIX + part, JSON.stringify(cache[part]));
      return true;
    } catch (e) {
      if (!errorShown) {
        errorShown = true;
        OM.util.toast('Не удалось сохранить данные в браузере (переполнено хранилище или оно недоступно). Экспортируйте прогресс в настройках.', 'error');
      }
      return false;
    }
  }

  const store = {
    SCHEMA_VERSION, APP_VERSION,
    init() {
      memoryOnly = !lsAvailable();
      PARTS.forEach((p) => { cache[p] = readPart(p); });
      if (memoryOnly) OM.util.toast('Хранилище браузера недоступно: прогресс не будет сохранён после закрытия вкладки.', 'error');
    },
    isMemoryOnly: () => memoryOnly,
    get(part) { return cache[part]; },
    set(part, value) { cache[part] = value; return writePart(part); },
    commit(part) { return writePart(part); },
    settings() { return cache.settings; },
    setSetting(k, v) { cache.settings[k] = v; writePart('settings'); },
    mark(qid) { return cache.marks[qid] || {}; },
    setMark(qid, patch) {
      const m = Object.assign({}, cache.marks[qid] || {}, patch);
      Object.keys(m).forEach((k) => { if (m[k] === false || m[k] === undefined || m[k] === null || m[k] === '') delete m[k]; });
      if (Object.keys(m).length) cache.marks[qid] = m; else delete cache.marks[qid];
      writePart('marks');
    },
    addAttempt(a) {
      cache.attempts.push(a);
      writePart('attempts');
      return a;
    },

    /* ---------- экспорт ---------- */
    exportData() {
      const data = {};
      PARTS.forEach((p) => { data[p] = cache[p]; });
      return { app: APP_ID, schema: SCHEMA_VERSION, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data };
    },
    exportFilename() {
      const d = new Date();
      const p = (n) => String(n).padStart(2, '0');
      return 'om-study-progress-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
    },
    downloadExport() {
      OM.util.download(store.exportFilename(), JSON.stringify(store.exportData(), null, 1));
    },

    /* ---------- импорт ---------- */
    parseImport(text) {
      let obj;
      try { obj = JSON.parse(text); } catch (e) { return { ok: false, errors: ['Файл не является корректным JSON: ' + e.message] }; }
      return store.validateImport(obj);
    },
    validateImport(obj) {
      const errors = [];
      const warnings = [];
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['Неверная структура файла.'] };
      if (obj.app !== APP_ID) errors.push('Файл создан не приложением OM Study (поле app).');
      if (typeof obj.schema !== 'number') errors.push('Не указана версия структуры данных (schema).');
      else if (obj.schema > SCHEMA_VERSION) errors.push('Файл создан более новой версией приложения (schema ' + obj.schema + ' > ' + SCHEMA_VERSION + '). Обновите приложение.');
      else if (obj.schema < 1) errors.push('Неподдерживаемая версия структуры: ' + obj.schema);
      if (!obj.data || typeof obj.data !== 'object') errors.push('Отсутствует раздел data.');
      if (errors.length) return { ok: false, errors };

      const d = obj.data;
      const out = DEFAULTS();
      const str = (v, n) => (typeof v === 'string' ? v.slice(0, n || 20000) : '');
      const num = (v, dflt) => (typeof v === 'number' && isFinite(v) ? v : dflt);

      if (d.settings && typeof d.settings === 'object') {
        const s = d.settings;
        if (['auto', 'light', 'dark'].includes(s.theme)) out.settings.theme = s.theme;
        if (s.examDate === null || (typeof s.examDate === 'number' && isFinite(s.examDate))) out.settings.examDate = s.examDate;
        if (typeof s.learnCount === 'number' && s.learnCount > 0 && s.learnCount <= 200) out.settings.learnCount = Math.round(s.learnCount);
        if (typeof s.includeUnverified === 'boolean') out.settings.includeUnverified = s.includeUnverified;
        if (typeof s.examMinutes === 'number' && s.examMinutes >= 1 && s.examMinutes <= 600) out.settings.examMinutes = Math.round(s.examMinutes);
      }
      const RES = ['correct', 'partial', 'wrong', 'skipped'];
      let dropped = 0;
      if (d.attempts !== undefined) {
        if (!Array.isArray(d.attempts)) errors.push('attempts должен быть массивом.');
        else {
          const seen = new Set();
          d.attempts.forEach((a) => {
            if (!a || typeof a !== 'object' || typeof a.qid !== 'string' || typeof a.ts !== 'number' || !isFinite(a.ts) || typeof a.score !== 'number' || a.score < 0 || a.score > 1.0001) { dropped++; return; }
            const id = typeof a.id === 'string' && a.id ? a.id.slice(0, 80) : uid('a');
            if (seen.has(id)) { dropped++; return; }
            seen.add(id);
            out.attempts.push({
              id, qid: a.qid.slice(0, 80), ts: a.ts, mode: str(a.mode, 20) || 'learn', score: Math.min(1, a.score),
              result: RES.includes(a.result) ? a.result : a.score >= 0.9 ? 'correct' : a.score > 0 ? 'partial' : 'wrong',
              answer: a.answer === undefined ? null : a.answer, timeMs: num(a.timeMs, 0), self: typeof a.self === 'number' ? a.self : undefined,
              hint: !!a.hint, rev: num(a.rev, 1), session: str(a.session, 80), skipped: !!a.skipped,
            });
          });
        }
      }
      if (d.marks && typeof d.marks === 'object' && !Array.isArray(d.marks)) {
        Object.keys(d.marks).forEach((k) => {
          const m = d.marks[k];
          if (m && typeof m === 'object') out.marks[k.slice(0, 80)] = { fav: !!m.fav || undefined, review: !!m.review || undefined, excluded: !!m.excluded || undefined, note: m.note ? str(m.note, 5000) : undefined };
        });
      }
      if (Array.isArray(d.exams)) {
        d.exams.forEach((e) => {
          if (e && typeof e === 'object' && typeof e.id === 'string' && typeof e.finishedAt === 'number') out.exams.push(e);
          else dropped++;
        });
      }
      if (d.activeExam && typeof d.activeExam === 'object' && Array.isArray(d.activeExam.qids)) out.activeExam = d.activeExam;
      if (d.activeSession && typeof d.activeSession === 'object' && Array.isArray(d.activeSession.qids)) out.activeSession = d.activeSession;
      if (Array.isArray(d.notes)) {
        d.notes.forEach((n) => {
          if (!n || typeof n !== 'object') { dropped++; return; }
          out.notes.push({
            id: typeof n.id === 'string' && n.id ? n.id.slice(0, 80) : uid('n'), title: str(n.title, 300), text: str(n.text, 50000),
            links: Array.isArray(n.links) ? n.links.filter((l) => l && typeof l.type === 'string' && typeof l.id === 'string').slice(0, 20).map((l) => ({ type: l.type.slice(0, 20), id: l.id.slice(0, 80) })) : [],
            created: num(n.created, Date.now()), updated: num(n.updated, Date.now()),
          });
        });
      }
      if (d.cards && typeof d.cards === 'object' && !Array.isArray(d.cards)) {
        Object.keys(d.cards).forEach((k) => {
          const c = d.cards[k];
          if (c && typeof c === 'object') out.cards[k.slice(0, 80)] = { state: ['know', 'unsure', 'unknown'].includes(c.state) ? c.state : 'unknown', seen: num(c.seen, 0), know: num(c.know, 0), unsure: num(c.unsure, 0), unknown: num(c.unknown, 0), last: num(c.last, 0) };
        });
      }
      if (d.viewed && typeof d.viewed === 'object' && !Array.isArray(d.viewed)) {
        Object.keys(d.viewed).forEach((k) => { if (typeof d.viewed[k] === 'number') out.viewed[k.slice(0, 80)] = d.viewed[k]; });
      }
      if (d.meta && typeof d.meta === 'object') out.meta = { created: num(d.meta.created, Date.now()) };
      if (errors.length) return { ok: false, errors };
      if (dropped) warnings.push('Пропущено повреждённых записей: ' + dropped + '.');
      return {
        ok: true, errors: [], warnings, data: out, exportedAt: obj.exportedAt || null,
        summary: { attempts: out.attempts.length, exams: out.exams.length, notes: out.notes.length, favorites: Object.keys(out.marks).filter((k) => out.marks[k].fav).length, cards: Object.keys(out.cards).length },
      };
    },

    snapshotBackup() {
      if (memoryOnly) return;
      try { localStorage.setItem(PREFIX + 'backup', JSON.stringify(store.exportData())); } catch (e) { /* не критично */ }
    },
    restoreBackup() {
      try {
        const raw = localStorage.getItem(PREFIX + 'backup');
        if (!raw) return false;
        const v = store.parseImport(raw);
        if (!v.ok) return false;
        store.applyReplace(v.data, true);
        return true;
      } catch (e) { return false; }
    },
    hasBackup() { try { return !!localStorage.getItem(PREFIX + 'backup'); } catch (e) { return false; } },

    applyReplace(data, skipBackup) {
      if (!skipBackup) store.snapshotBackup();
      PARTS.forEach((p) => { cache[p] = data[p] === undefined ? DEFAULTS()[p] : data[p]; writePart(p); });
    },
    applyMerge(data) {
      store.snapshotBackup();
      const ids = new Set(cache.attempts.map((a) => a.id));
      data.attempts.forEach((a) => { if (!ids.has(a.id)) { cache.attempts.push(a); ids.add(a.id); } });
      cache.attempts.sort((a, b) => a.ts - b.ts);
      Object.keys(data.marks).forEach((k) => { cache.marks[k] = Object.assign({}, data.marks[k], cache.marks[k] || {}); });
      const eids = new Set(cache.exams.map((e) => e.id));
      data.exams.forEach((e) => { if (!eids.has(e.id)) cache.exams.push(e); });
      cache.exams.sort((a, b) => a.finishedAt - b.finishedAt);
      const nids = new Set(cache.notes.map((n) => n.id));
      data.notes.forEach((n) => { if (!nids.has(n.id)) cache.notes.push(n); });
      Object.keys(data.cards).forEach((k) => {
        const mine = cache.cards[k];
        if (!mine || (data.cards[k].last || 0) > (mine.last || 0)) cache.cards[k] = data.cards[k];
      });
      Object.keys(data.viewed).forEach((k) => { cache.viewed[k] = Math.max(cache.viewed[k] || 0, data.viewed[k]); });
      PARTS.forEach(writePart);
    },
    resetAll() {
      PARTS.forEach((p) => { cache[p] = DEFAULTS()[p]; });
      if (!memoryOnly) {
        try {
          Object.keys(localStorage).filter((k) => k.indexOf(PREFIX) === 0).forEach((k) => localStorage.removeItem(k));
        } catch (e) { /* ignore */ }
      }
    },
    estimateSize() {
      let n = 0;
      PARTS.forEach((p) => { n += JSON.stringify(cache[p]).length; });
      return n;
    },
  };
  OM.store = store;
})(window);
