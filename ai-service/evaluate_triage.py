"""Opt-in live zero-shot evaluation. Reference labels never enter the model input."""
import argparse
import asyncio
from datetime import datetime, timezone
import json
from pathlib import Path
from statistics import mean, median
from time import perf_counter
from app.automation import Issue, prepare
from app.config import load_settings
from app.errors import ServiceError
from app.gemini import GeminiService

DOCS = Path(__file__).resolve().parents[1] / "docs"


def metrics(rows):
    valid = [r for r in rows if "category" in r]
    scores = dict(attempts=len(rows), valid=len(valid),
                  invalidRate=sum(r.get("error") == "invalid_output" for r in rows)/len(rows))
    if not valid:
        return scores
    def ratio(a, b):
        return a/b if b else 0
    labels = {r[k] for r in valid for k in ("expected", "category")}
    totals = []
    for label in labels:
        tp = sum(r["category"] == r["expected"] == label for r in valid)
        p = ratio(tp, sum(r["category"] == label for r in valid))
        r = ratio(tp, sum(r["expected"] == label for r in valid))
        totals.append((p, r, ratio(2*p*r, p+r)))
    scores.update(categoryAccuracy=mean(r["category"] == r["expected"] for r in valid),
                  priorityAgreement=mean(r["priority"] == r["referencePriority"] for r in valid),
                  medianMs=median(r["ms"] for r in valid))
    scores.update(zip(["macroPrecision", "macroRecall", "macroF1"], map(mean, zip(*totals))))
    return scores


async def main(limit):
    cases = json.loads((DOCS/"triage-cases.json").read_text(encoding="utf8"))
    service = GeminiService(load_settings())
    rows = []
    print("Planned Gemini requests:", limit, flush=True)
    try:
        for i, case in enumerate(cases[:limit]):
            row = dict(case=i+1, expected=case["category"], referencePriority=case["priority"])
            start = perf_counter()
            try:
                result = await prepare(service, Issue(reports=[case["issue"]], mode="manual"))
                d = result["draft"]
                row.update(category=d.category, priority=d.priority, clarify=d.needsClarification,
                           categoryReason=d.categoryReason, priorityReason=d.priorityReason)
            except ServiceError as exc:
                row.update(error=exc.code)
            row["ms"] = round((perf_counter()-start)*1000)
            rows.append(row)
            report = dict(model=service.settings.gemini_model, metrics=metrics(rows), results=rows,runAt=datetime.now(timezone.utc).isoformat())
            (DOCS/"triage-results.json").write_text(json.dumps(report, indent=2)+"\n", encoding="utf8")
            if row.get("error") in {"quota", "credentials", "missing_key", "model"}:
                break
            if i+1 < limit:
                await asyncio.sleep(6)
        print(metrics(rows))
    finally:
        await service.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=8, choices=range(1, 41))
    asyncio.run(main(parser.parse_args().limit))
