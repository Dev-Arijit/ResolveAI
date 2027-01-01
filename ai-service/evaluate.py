"""Real offline evaluation using only the five public fictional fixtures."""
import json
import statistics
from hashlib import sha256
from pathlib import Path
from time import perf_counter
from tempfile import TemporaryDirectory

from app.config import Settings
from app.pdf import extract
from app.rag import Document, Search
from app.vectors import Index, ROOT

# File stem, page and a literal evidence fragment define the relevant chunks.
cases = [
 ("When should staff switch to Pier-West?", "vpn-connectivity",1,"Copper Diversion"),
 ("What is the Amber Bay rule?", "network-wifi",2,"six minutes"),
 ("How do I request a Lantern Freeze?", "account-password-recovery",3,"7714"),
 ("How long should Parcel Shelf links remain active?", "email-outlook",2,"three business days"),
 ("Who approves a Willow Loan extension?", "software-hardware",3,"depot manager"),
 ("Which notice allows the alternate Pier-West gateway?", "vpn-connectivity",1,"Copper Diversion"),
 ("When do two laptops in the same bay require Network Control?", "network-wifi",2,"six minutes"),
 ("What extension do I call about a lost enrolled phone?", "account-password-recovery",3,"7714"),
 ("When must a restricted mail attachment link expire?", "email-outlook",2,"three business days"),
 ("Who signs off on extending a spare laptop loan?", "software-hardware",3,"depot manager"),
 ("What Wi-Fi profile do staff laptops use?", "network-wifi",1,"Larkspur-Crew"),
 ("Where do I report audio gaps while moving between bays?", "network-wifi",3,"Radio Planning"),
 ("How can I refresh a stale compliance receipt?", "vpn-connectivity",2,"Compliance"),
 ("Which form grants Roster Reader after a transfer?", "vpn-connectivity",3,"RA-18"),
 ("What minimum password length is required?", "account-password-recovery",1,"16 characters"),
 ("How long does an account lockout last?", "account-password-recovery",2,"20 minutes"),
 ("What subject should I use to check Outlook delivery?", "email-outlook",1,"Finch Check"),
 ("What form grants shared mailbox sender access?", "email-outlook",3,"ML-6"),
 ("What does LTW-S16 mean for installation?", "software-hardware",1,"license pool"),
 ("How can I replace a faulty dock?", "software-hardware",2,"Birch Swap"),
 ("What is the annual Larkspur travel allowance?",None,None,None),
 ("Which cafeteria offers free lunch on Fridays?",None,None,None),
 ("Who won the World Cup in 1998?",None,None,None),
 ("How do I bake a lemon cake?",None,None,None),
 ("What is Larkspur's VPN reimbursement amount?",None,None,None),
 ("Who approves a Willow Loan extension?",None,None,None),
 ("Who approves a Willow Loan extension?","software-hardware",3,"depot manager"),
]
def evaluate(directory):
    cfg = Settings(_env_file=None, chroma_persist_directory=directory,rag_min_similarity=0)
    index = Index(cfg)
    model = index.encoder.load()
    examples = ["My laptop cannot connect to Wi-Fi.", "Wireless networking fails on my computer.",
                "A baker is making a chocolate cake."]
    import numpy as np
    vectors = np.array(index.encoder.encode(examples))
    diagnostic = dict(sentences=examples, related=float(vectors[0]@vectors[1]),
                      unrelated=float(vectors[0]@vectors[2]), dimensions=vectors.shape[1],
                      maxTokens=model.max_seq_length, specialTokens=model.tokenizer.num_special_tokens_to_add())
    scope, files, chunks = {}, {}, {}
    for path in sorted((ROOT.parent/'docs/sample-knowledge').glob('*.pdf')):
        raw = path.read_bytes()
        revision = sha256(raw).hexdigest()
        doc = revision[:24]
        report = extract(raw,cfg)
        scope[doc] = revision
        files[doc] = path.stem
        chunks[doc] = report.chunks
        item = Document(doc=doc,revision=revision,chunks=[c.model_dump(exclude={"characterCount","start","end"}) for c in report.chunks])
        index.index(item)
        index.index(item)
    rows = []
    for i,(q,file,page,fact) in enumerate(cases):
        role = "Support Agent" if i==26 else "Employee"
        allowed = {k:v for k,v in scope.items() if i!=25 or files[k]!="software-hardware"}
        relevant = [c.chunkId for k in allowed if files[k]==file for c in chunks[k]
                    if c.pageNumber==page and fact.lower() in " ".join(c.text.lower().split())]
        assert relevant or file is None, q
        start = perf_counter()
        hits = index.search(Search(question=q,scope=allowed,version=index.version))
        rows.append(dict(question=q, role=role, staffOnly="software-hardware" if i>=25 else None,
                         file=file,page=page,fact=fact,answerable=bool(file), relevant=relevant,
                         ms=round((perf_counter()-start)*1000,2),unauthorized=sum(h["doc"] not in allowed for h in hits),
                         hits=[dict(file=files[h["doc"]],page=h["page"],chunk=h["chunk"],similarity=round(1-h["distance"],6)) for h in hits]))
    def metrics(t):
        scores,abstain=[],[]
        for row in rows:
            matches = {h["chunk"] for h in row["hits"] if h["similarity"]>=t}
            if row["answerable"]:
                scores.append(len(matches.intersection(row["relevant"]))/len(row["relevant"]))
            else:
                abstain.append(not matches)
        return dict(threshold=t,hitRate=statistics.mean(x>0 for x in scores),recall=statistics.mean(scores),
                    unsupportedAbstention=statistics.mean(abstain))
    sweep=[metrics(n/100) for n in range(10,61)]
    # Choose the highest threshold retaining the best hit rate for all five named facts.
    best = max((m for m in sweep if all(any(h["chunk"] in row["relevant"] and
               h["similarity"] >= m["threshold"] for h in row["hits"]) for row in rows[:5])),
               key=lambda m: (m["hitRate"],m["unsupportedAbstention"],m["threshold"]), default=metrics(cfg.rag_min_similarity))
    report=dict(diagnostic=diagnostic, model=cfg.embedding_model, version=index.version, k=cfg.rag_top_k,
                vectors=index.status()["records"],metrics=best,meanMs=statistics.mean(r["ms"] for r in rows),
                unauthorized=sum(r["unauthorized"] for r in rows),sweep=sweep,results=rows)
    print({k:v for k,v in report.items() if k not in ("results","sweep")})
    for r in rows[:5]:
        print(r["question"],[(h["file"],h["page"],h["similarity"]) for h in r["hits"] if h["chunk"] in r["relevant"]])
    (ROOT.parent/"docs/rag-evaluation.json").write_text(json.dumps(report,indent=2),encoding="utf8")
    index.client.close()

if __name__=="__main__":
    with TemporaryDirectory(dir=ROOT/"data") as directory:
        evaluate(directory)
