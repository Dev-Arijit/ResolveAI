"""Rescore the same stored predictions for both tasks, without spending quota."""
import argparse
import asyncio
import json
from typing import get_args
from evaluate_triage import main
from lab import DOCS, Priority, Category, save, average


def matrix(rows, labels, actual, predicted):
    cells = [[0 for _ in labels] for _ in labels]
    for row in rows:
        cells[labels.index(row[actual])][labels.index(row[predicted])] += 1
    scores = []
    for i, label in enumerate(labels):
        n = sum(cells[i])
        guesses = sum(r[i] for r in cells)
        tp = cells[i][i]
        scores.append(dict(label=label, n=n, precision=tp/guesses if guesses else None,
                           recall=tp/n if n else None, f1=2*tp/(n+guesses) if n+guesses else None))
    macro = {k: average([s[k] or 0 for s in scores if s['f1'] is not None]) for k in ['precision','recall','f1']}
    return dict(labels=labels, cells=cells, perClass=scores, macro=macro,
                accuracy=average([r[actual]==r[predicted] for r in rows]))


def score():
    cases = json.loads((DOCS/'triage-cases.json').read_text(encoding='utf8'))
    raw = json.loads((DOCS/'triage-results.json').read_text(encoding='utf8'))
    rows = raw['results']
    for row in rows:
        case = cases[row['case']-1]
        assert (row['expected'],row['referencePriority']) == (case['category'],case['priority'])
        row.update(question=case['issue'],reason=case['reason'])
    good = [r for r in rows if 'category' in r]
    priorities = get_args(Priority)
    delta = [priorities.index(r['priority'])-priorities.index(r['referencePriority']) for r in good]
    values = dict(category=matrix(good,get_args(Category),'expected','category'),
                  priority=matrix(good,priorities,'referencePriority','priority'),
                  under=sum(v<0 for v in delta),over=sum(v>0 for v in delta),
                  critical=[r['case'] for r in good if r['referencePriority']=='Urgent' and r['priority']!='Urgent'],
                  invalid=average([r.get('error')=='invalid_output' for r in rows]),attempts=len(rows))
    save('classification',dict(version='triage-10.1', model=raw['model'], size=len(cases),sample=len(good),
         config=dict(runAt=raw.get('runAt','Phase 9 archive · original timestamp unavailable'),method='Zero-shot'),
         mode='Saved live Gemini',status='complete' if len(good)==len(cases) else 'partial' if good else 'failed',
         metrics=values,rows=rows,definitions='Rows are reference labels. Columns are predicted labels. Rates exclude failed calls.',
         limitation='Small selected sample. Priority references reflect human judgment.'))
    print(len(good),'valid cases, category accuracy',values['category']['accuracy'],'priority agreement',values['priority']['accuracy'])


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('task',choices=['classification','priority'])
    cli.add_argument('--live',type=int,choices=range(1,41))
    args = cli.parse_args()
    if args.live:
        asyncio.run(main(args.live))
    score()
