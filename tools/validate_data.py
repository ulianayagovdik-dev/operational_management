#!/usr/bin/env python3
"""Проверка целостности учебных данных OM Study.

Запуск из корня проекта:  python3 tools/validate_data.py
Код возврата 0 — ошибок нет (предупреждения допустимы), 1 — есть ошибки.
"""
import json
import os
import sys
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

errors, warnings = [], []


def load(name):
    path = os.path.join(DATA, name + '.json')
    try:
        with open(path, encoding='utf-8') as f:
            return json.load(f)
    except Exception as e:  # noqa: BLE001
        errors.append(f'{name}.json: не удалось прочитать ({e})')
        return None


def main():
    topics = load('topics')
    qdata = load('questions')
    theory = load('theory')
    cards = load('flashcards')
    gloss = load('glossary')
    forms = load('formulas')
    load('sources')
    load('exam')
    if errors:
        return report()

    topic_ids, sub_ids, lecture_ids = {}, {}, set()
    for L in topics['lectures']:
        lecture_ids.add(L['id'])
        for t in L['topics']:
            if t['id'] in topic_ids:
                errors.append(f"topics: дубликат темы {t['id']}")
            topic_ids[t['id']] = L['id']
            for s in t.get('subtopics', []):
                if s['id'] in sub_ids:
                    errors.append(f"topics: дубликат подтемы {s['id']}")
                if not s['id'].startswith(t['id'] + '.'):
                    errors.append(f"topics: подтема {s['id']} не принадлежит {t['id']}")
                sub_ids[s['id']] = t['id']

    ids = Counter(q.get('id') for q in qdata['questions'])
    for k, v in ids.items():
        if v > 1:
            errors.append(f'questions: дубликат id {k}')
    types = {'single', 'multi', 'numeric', 'multi_numeric', 'open', 'case', 'table_fill', 'match', 'interactive'}
    texts = Counter()
    for q in qdata['questions']:
        qid = q.get('id', '?')
        for f in ('id', 'origin', 'type', 'text', 'topic', 'difficulty', 'verification'):
            if f not in q:
                errors.append(f'{qid}: нет поля {f}')
        if q.get('type') not in types:
            errors.append(f"{qid}: неизвестный type {q.get('type')}")
        if q.get('origin') not in ('exam', 'new'):
            errors.append(f'{qid}: origin должен быть exam|new')
        if q.get('verification') not in ('lecture', 'external', 'needs_check'):
            errors.append(f'{qid}: неверный verification')
        if q.get('verification') == 'needs_check' and not q.get('warning'):
            warnings.append(f'{qid}: needs_check без warning')
        if q.get('topic') not in topic_ids:
            errors.append(f"{qid}: неизвестная тема {q.get('topic')}")
        for s in [q.get('subtopic')] + q.get('topics2', []):
            if s and s not in sub_ids and s not in topic_ids:
                errors.append(f'{qid}: неизвестная подтема {s}')
        if q.get('lecture') and q['lecture'] not in lecture_ids:
            errors.append(f"{qid}: неизвестная лекция {q['lecture']}")
        if q.get('difficulty') not in (1, 2, 3):
            errors.append(f'{qid}: difficulty 1..3')
        if not q.get('solution') and q.get('type') != 'interactive':
            warnings.append(f'{qid}: нет решения')
        t = q.get('type')
        if t in ('single', 'multi'):
            oids = [o['id'] for o in q.get('options', [])]
            if len(oids) != len(set(oids)) or len(oids) < 2:
                errors.append(f'{qid}: некорректные options')
            if not q.get('correct'):
                errors.append(f'{qid}: нет correct')
            for c in q.get('correct', []):
                if c not in oids:
                    errors.append(f'{qid}: correct «{c}» отсутствует в options')
            if t == 'single' and len(q.get('correct', [])) != 1:
                errors.append(f'{qid}: single должен иметь один correct')
        if t in ('numeric', 'multi_numeric') or (t == 'interactive' and q.get('parts')):
            for p in q.get('parts', []):
                if 'id' not in p or 'answer' not in p:
                    errors.append(f'{qid}: часть без id/answer')
            if t in ('numeric', 'multi_numeric') and not q.get('parts'):
                errors.append(f'{qid}: нет parts')
        if t in ('open', 'case') and not q.get('rubric'):
            errors.append(f'{qid}: нет rubric')
        if t == 'table_fill' and not q.get('tableFill'):
            errors.append(f'{qid}: нет tableFill')
        if t == 'match':
            cats = {c['id'] for c in q.get('categories', [])}
            for it in q.get('items', []):
                if it.get('target') not in cats:
                    errors.append(f"{qid}: элемент {it.get('id')} ссылается на неизвестную категорию")
        if t == 'interactive':
            w = (q.get('interactive') or {}).get('widget')
            if w not in ('pareto', 'bottleneck', 'takt', 'vsm'):
                errors.append(f'{qid}: неизвестный widget {w}')
        texts[' '.join(q.get('text', '').split()).lower()] += 1
        if q.get('origin') == 'new' and q.get('verification') == 'lecture' and not q.get('slides'):
            warnings.append(f'{qid}: «Проверено по лекции» без номеров слайдов')
    for k, v in texts.items():
        if v > 1:
            warnings.append(f'возможный полный дубликат формулировки ({v}×): {k[:80]}…')

    sec_topics = set()
    for s in theory['sections']:
        if s['topic'] not in topic_ids:
            errors.append(f"theory: неизвестная тема {s['topic']}")
        sec_topics.add(s['topic'])
        for lvl in ('cheat', 'full'):
            for b in s.get(lvl, []):
                if b.get('t') not in ('p', 'h', 'ul', 'ol', 'def', 'formula', 'table', 'example', 'warn', 'note', 'svg'):
                    errors.append(f"theory {s['id']}: неизвестный блок {b.get('t')}")
                if b.get('sub') and b['sub'] not in sub_ids:
                    warnings.append(f"theory {s['id']}: неизвестная подтема {b['sub']}")
    for t in topic_ids:
        if t not in sec_topics:
            warnings.append(f'theory: нет секции для темы {t}')
    for coll, name in ((cards['cards'], 'flashcards'), (gloss['terms'], 'glossary'), (forms['formulas'], 'formulas')):
        c = Counter(x['id'] for x in coll)
        for k, v in c.items():
            if v > 1:
                errors.append(f'{name}: дубликат id {k}')
        for x in coll:
            if x.get('topic') and x['topic'] not in topic_ids:
                errors.append(f"{name} {x['id']}: неизвестная тема {x['topic']}")
    return report()


def report():
    for w in warnings:
        print('⚠ ', w)
    for e in errors:
        print('✘ ', e)
    print(f'\nОшибок: {len(errors)}, предупреждений: {len(warnings)}')
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
