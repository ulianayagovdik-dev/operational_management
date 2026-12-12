/* OM Study — проверка ответов и начисление баллов */
(function (g) {
  'use strict';
  const OM = (g.OM = g.OM || {});
  const { parseNum } = OM.util;

  const SELF_LEVELS = [
    { v: 1, label: 'Полностью правильно' },
    { v: 0.75, label: 'Преимущественно правильно' },
    { v: 0.5, label: 'Частично правильно' },
    { v: 0, label: 'Неправильно' },
  ];

  function resultOf(score) {
    if (score >= 0.999) return 'correct';
    if (score > 0.0001) return 'partial';
    return 'wrong';
  }

  function numMatches(expected, given, tol, tolType) {
    if (!isFinite(given)) return false;
    let t;
    if (tol === undefined || tol === null) t = Math.max(0.01, Math.abs(expected) * 0.005);
    else if (tolType === 'rel') t = Math.abs(expected) * tol;
    else t = tol;
    return Math.abs(expected - given) <= t + 1e-9;
  }

  function gradePart(part, raw) {
    if (part.choices || typeof part.answer === 'string') {
      const ok = String(raw === undefined || raw === null ? '' : raw).trim().toLowerCase() === String(part.answer).trim().toLowerCase();
      return { id: part.id, label: part.label, ok, expected: part.answer, given: raw || '', unit: part.unit };
    }
    const val = parseNum(raw);
    let ok = numMatches(part.answer, val, part.tolerance, part.toleranceType);
    if (!ok && Array.isArray(part.alt)) ok = part.alt.some((a) => numMatches(a.answer, val, a.tolerance !== undefined ? a.tolerance : part.tolerance, part.toleranceType));
    return { id: part.id, label: part.label, ok, expected: part.answer, given: raw === undefined ? '' : raw, unit: part.unit, invalid: String(raw || '').trim() !== '' && Number.isNaN(val) };
  }

  function gradeParts(parts, nums) {
    const det = parts.map((p) => gradePart(p, nums ? nums[p.id] : undefined));
    const score = det.length ? det.filter((d) => d.ok).length / det.length : 0;
    return { score, detail: det };
  }

  function emptyOf(q, a) {
    a = a || {};
    switch (q.type) {
      case 'single':
      case 'multi': return !(a.sel && a.sel.length);
      case 'numeric':
      case 'multi_numeric': return !(q.parts || []).some((p) => a.nums && String(a.nums[p.id] || '').trim() !== '');
      case 'table_fill': return !Object.keys(a.cells || {}).some((k) => String(a.cells[k]).trim() !== '');
      case 'match': return !Object.keys(a.map || {}).some((k) => a.map[k]);
      case 'open':
      case 'case': return !((a.text || '').trim() || Object.keys(a.fields || {}).some((k) => (a.fields[k] || '').trim()) || (q.parts || []).some((p) => a.nums && String(a.nums[p.id] || '').trim() !== ''));
      case 'interactive': {
        if (OM.interactive && OM.interactive.isEmpty) return OM.interactive.isEmpty(q, a);
        return !(q.parts || []).some((p) => a.nums && String(a.nums[p.id] || '').trim() !== '');
      }
      default: return true;
    }
  }

  function grade(q, a) {
    a = a || {};
    let score = 0;
    let detail = null;
    let needsSelf = false;
    switch (q.type) {
      case 'single': {
        const ok = a.sel && a.sel.length === 1 && q.correct.length === 1 && a.sel[0] === q.correct[0];
        score = ok ? 1 : 0;
        break;
      }
      case 'multi': {
        const C = new Set(q.correct);
        const P = new Set(a.sel || []);
        let right = 0, wrong = 0;
        P.forEach((x) => { if (C.has(x)) right++; else wrong++; });
        score = Math.max(0, Math.min(1, (right - wrong) / C.size));
        if (right === C.size && wrong === 0) score = 1;
        detail = { right, wrong, missed: C.size - right };
        break;
      }
      case 'numeric':
      case 'multi_numeric': {
        const r = gradeParts(q.parts || [], a.nums);
        score = r.score; detail = r.detail;
        break;
      }
      case 'table_fill': {
        const cells = [];
        (q.tableFill.rows || []).forEach((row, ri) => row.forEach((c, ci) => {
          if (c && typeof c === 'object' && c.input) cells.push({ key: ri + '_' + ci, cell: c });
        }));
        const det = cells.map((x) => {
          const raw = (a.cells || {})[x.key];
          const part = { id: x.key, label: '', answer: x.cell.answer, tolerance: x.cell.tolerance, toleranceType: x.cell.toleranceType, unit: x.cell.unit };
          return gradePart(part, raw);
        });
        score = det.length ? det.filter((d) => d.ok).length / det.length : 0;
        detail = det;
        break;
      }
      case 'match': {
        const items = q.items || [];
        const det = items.map((it) => ({ id: it.id, ok: (a.map || {})[it.id] === it.target, expected: it.target, given: (a.map || {})[it.id] || '' }));
        score = items.length ? det.filter((d) => d.ok).length / items.length : 0;
        detail = det;
        break;
      }
      case 'open':
      case 'case': {
        const hasParts = q.parts && q.parts.length;
        let partsScore = null;
        if (hasParts) {
          const r = gradeParts(q.parts, a.nums);
          partsScore = r.score; detail = r.detail;
        }
        if (typeof a.self === 'number') {
          score = partsScore === null ? a.self : 0.5 * partsScore + 0.5 * a.self;
        } else {
          needsSelf = true;
          score = partsScore === null ? 0 : 0.5 * partsScore;
        }
        break;
      }
      case 'interactive': {
        if (OM.interactive && OM.interactive.grade) {
          const r = OM.interactive.grade(q, a);
          score = r.score; detail = r.detail; if (r.needsSelf) needsSelf = true;
        }
        if (q.rubric && !(OM.interactive && OM.interactive.fullyAuto && OM.interactive.fullyAuto(q))) {
          // есть эталонный вывод — самооценка вклада текстовой части
          if (typeof a.self === 'number') score = q.parts && q.parts.length || (OM.interactive && OM.interactive.hasAuto && OM.interactive.hasAuto(q)) ? 0.5 * score + 0.5 * a.self : a.self;
          else needsSelf = true;
        }
        break;
      }
      default: break;
    }
    score = Math.max(0, Math.min(1, score));
    return { score, result: resultOf(score), detail, needsSelf };
  }

  OM.grading = { grade, emptyOf, resultOf, SELF_LEVELS, gradePart, numMatches };
})(window);
