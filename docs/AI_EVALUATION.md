# AI Evaluation Lab

[Operational analytics](ANALYTICS.md) describes what people used. Evaluation asks whether a component returned an expected result on labeled examples. A fast answer can still be wrong. Separating retrieval, answer generation, classification and authorization makes it easier to locate failures.

[Desktop Lab](screenshots/analytics-lab-1440.png) · [Mobile Lab](screenshots/analytics-lab-390.png) · [Paired answers](screenshots/analytics-paired-1440.png) · [Classification](screenshots/analytics-classification-1440.png)

## Reproduce from the project root in PowerShell

Use the existing virtual environment, cached embedding model and local MongoDB test setup. These commands do not call Gemini.

```powershell
.\ai-service\.venv\Scripts\python.exe ai-service\lab.py retrieval
.\ai-service\.venv\Scripts\python.exe ai-service\score_triage.py classification
.\ai-service\.venv\Scripts\python.exe ai-service\score_triage.py priority
.\ai-service\.venv\Scripts\python.exe ai-service\safety_lab.py
```

The two scoring commands produce the same combined report from [saved responses](triage-results.json). Only run the following commands when you intend to use Gemini quota. Preserve previous JSON files first if you want both runs. The first command plans 12 requests. The second plans eight and replaces the archived predictions for both triage tasks.

```powershell
.\ai-service\.venv\Scripts\python.exe ai-service\lab.py paired --limit 6
.\ai-service\.venv\Scripts\python.exe ai-service\score_triage.py classification --live 8
```

One to six pairs and one to 40 triage examples are supported. Use the existing private service configuration. Calls are paced and transient retries can consume extra quota. Pairing stops on a provider error. Only completed pairs contribute. Triage stops on quota or configuration failures. Check status, attempted rows and sample size before reporting results. The dashboard reads the latest JSON per task from [evaluations](evaluations/). Refreshing does not invoke AI. Timestamp identifies when the file was scored. Changing model, wording, corpus, threshold or chunking can change results.

## Finding evidence

[lab.py](../ai-service/lab.py) combines 27 earlier calibration questions from [evaluate.py](../ai-service/evaluate.py) and eight additions. Each case specifies a question, access scope, expected behavior and zero or more file, page and text references. The runner extracts the five fictional PDFs and builds a temporary Chroma index using all-MiniLM-L6-v2 and the existing service. A relevant chunk contains the reference phrase on the right page of the right document. Overlapping chunks can both qualify. The runner checks returned IDs against the allowed document revisions.

[Local results](evaluations/retrieval.json) cover 28 answerable questions and seven negative or restricted queries at a similarity threshold of 0.23. K limits how many ranked results are inspected.

| K   | Hit rate | Precision | Recall | MRR    |
| --- | -------- | --------- | ------ | ------ |
| 1   | 82.14%   | 82.14%    | 56.55% | 0.8214 |
| 3   | 92.86%   | 48.81%    | 89.29% | 0.8750 |
| 5   | 96.43%   | 31.43%    | 95.54% | 0.8839 |

```python
counts.append(len(found))
ranks.append(1/found[0] if found else 0)
```

Here found holds one-based ranks of relevant chunks. A hit requires at least one, giving 27/28 at five. Precision divides each count by K even when fewer slots were returned. Recall divides by all reference chunks for that query. Both are then averaged across answerable questions. In the unit test, one match at rank two among three slots and two relevant chunks gives precision 1/3, recall 1/2 and reciprocal rank 1/2. MRR averages that last score, assigning zero to misses.

Mean warm search time was 15.96 ms, excluding PDF and index preparation. Four of seven negative cases returned nothing. Three still retrieved material. No out-of-scope chunks appeared. A retrieval hit may cover only part of a multi-fact question. This small set overlaps calibration and should not be treated as an independent benchmark.

## Generating answers

[Six live pairs](evaluations/paired.json) used gemini-3.1-flash-lite, the same short-answer schema and instructions, and alternating call order. Only the RAG arm received retrieved evidence. Both could say Unknown. This isolates the effect of context on fictional company procedures and omits conversation history and tool planning.

| Measure                                  | Standard  | RAG       |
| ---------------------------------------- | --------- | --------- |
| Correct answerable questions             | 0/5       | 5/5       |
| Required facts present                   | 0/7       | 7/7       |
| Appropriate abstention on missing policy | 1/1       | 1/1       |
| Observed unsupported answers             | 0/6       | 0/6       |
| Mean generation latency                  | 710.83 ms | 744.67 ms |
| Total reported tokens                    | 716       | 7,796     |

The baseline abstained throughout. An unanswered known question is a miss. A hallucination involves an unsupported claim. RAG identified Copper Diversion, two affected laptops in the same bay within six minutes, extension 7714, three business days and the depot manager. Both abstained on VPN reimbursement. All five substantive RAG answers used supplied citation IDs and cited evidence containing the reference facts. A valid ID establishes that the passage was supplied. Groundedness asks whether the passage actually supports the answer.

The short-answer rubric checks literal components and a limited list of accepted phrases. It recognizes selected partial Amber Bay answers and conflicting four-digit extensions. Unrecognized wording requires review and is excluded from unsupported-rate scoring. Review the stored evidence for negation, misleading context and extra claims. No automatic general-purpose factuality judgment is implied. The sample shows an evidence benefit on these questions with greater token use. It cannot establish an organization-wide improvement or a general hallucination rate.

## Classifying and prioritizing tickets

The [40 fictional tickets](triage-cases.json) have reference category, priority and rationale. A reference is the expected human judgment. [Scoring](../ai-service/score_triage.py) verifies references before counting predictions. [The partial report](evaluations/classification.json) reuses eight valid Phase 9 live Gemini outputs with no original timestamp. No new classification calls were made. The remaining 32 are untested. There were zero invalid outputs among the eight.

Confusion matrices count reference rows against prediction columns. The category matrix is an 8 × 8 identity matrix, one correct example per category in order of network, hardware, software, account, email, security, database and other. Category accuracy was 8/8. Macro precision, recall and F1 were each 1.00. One case per category gives little information about reliability.

| Reference / predicted | Low | Medium | High | Urgent |
| --------------------- | --- | ------ | ---- | ------ |
| Low                   | 1   | 0      | 0    | 0      |
| Medium                | 2   | 1      | 0    | 0      |
| High                  | 0   | 0      | 2    | 0      |
| Urgent                | 0   | 0      | 0    | 2      |

```python
cells[labels.index(row[actual])][labels.index(row[predicted])] += 1
```

Each prediction adds one to a cell. The diagonal totals 6/8 or 75% agreement. Both errors were Medium rated Low. There were no overestimates or downgraded Urgent cases. Priority depends on impact and urgency, which reports may leave ambiguous.

For Medium, precision is correct Medium predictions divided by all Medium predictions (1/1). Recall is recovered Medium cases divided by all reference Medium cases (1/3). F1 combines both as 2 × precision × recall / (precision + recall), giving 0.50. Macro F1 gives each represented class equal weight, (0.50 + 0.50 + 1 + 1)/4 = 0.75. Macro precision and recall are each 83.33%. Classes absent on both axes are excluded. Undefined precision or recall in a represented class contributes zero to its macro average.

## Safety and scope

[Thirteen checks](evaluations/safety.json) passed with isolated MongoDB and controlled AI responses. Seven named attempts were blocked, including private ticket access, expired approval and unknown tools. [safety_lab.py](../ai-service/safety_lab.py) reads test markers after assertions. A separate FastAPI test checks that a malicious passage stays in evidence and the answer schema rejects a tool field. These results measure application controls. Live model resistance to prompt injection remains unmeasured.

## Interview practice

1. **Why label examples?** A reference makes success independently checkable.
2. **Why separate retrieval and generation?** Missing evidence and misreading evidence require different fixes.
3. **What does Hit@5 miss?** One useful result can hide four irrelevant ones.
4. **Why can precision fall as K rises?** Extra slots may add irrelevant passages.
5. **Why does recall matter for policy questions?** Missing one required condition can change a decision.
6. **Why measure MRR?** It rewards placing useful evidence early.
7. **Why score negatives separately?** There is no relevant-chunk denominator.
8. **What does abstention mean?** The system declines to answer without enough evidence.
9. **Can a valid citation mislead?** Yes, a real passage may discuss a different rule.
10. **Why pair prompts?** The same question controls for difficulty.
11. **Why alternate order?** This reduces bias from always running one arm first.
12. **What is latency?** Elapsed time between starting and finishing the measured operation.
13. **Why inspect tokens?** Context increases input size and can affect quota and delay.
14. **Why report macro F1?** Rare classes have the same weight as frequent classes.
15. **What does a matrix reveal?** It identifies which labels are confused and in which direction.
16. **Why track underestimation?** Downgrading urgent work can delay intervention.
17. **Why separate ratings and accuracy?** Users self-select and can like an incorrect answer.
18. **Why use a median?** A few very slow cases can dominate a mean.
19. **Why aggregate on the server?** Raw private records stay out of the dashboard payload.
20. **Why disclose calibration overlap?** Reusing tuning cases can overstate generalization.
21. **Why test permissions with mocked AI?** Authorization should hold even when the model proposes an invalid action.
22. **What can a résumé claim?** Report the corpus, sample and metric together. Avoid extrapolating to business impact, all employees or unseen tickets.
