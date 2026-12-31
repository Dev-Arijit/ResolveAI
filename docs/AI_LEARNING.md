# AI learning guide

All examples describe future behavior. Imagine an employee asks “Why can’t I connect to the office network from home?”

## 1. Large language models

An LLM predicts text based on the words and context it receives. Gemini could explain VPN troubleshooting in plain language. A fluent answer can still be wrong, especially when the correct steps depend on company rules.

## 2. Prompt engineering

A prompt describes the task, available evidence and desired answer. A useful instruction would be “Use only the supplied guides. Give numbered steps and cite each guide. If the guides are insufficient, explain what is missing.” Test this with both answerable and unanswerable questions.

## 3. Embeddings

An embedding is a list of numbers representing meaning. Sentence Transformers could turn each paragraph of a VPN guide into a vector. Encode the question with the same model so both vectors use the same coordinate system.

## 4. Semantic search

Compare the question vector with passage vectors. “Office network from home” may be close to “remote access via VPN” even without exact word matches. Similarity indicates relevance, not truth. Check whether the retrieved passage applies to the employee’s device.

## 5. Vector databases

ChromaDB could index passage vectors alongside the passage text, document ID, version and permissions. Filter by access before returning matches. When a guide changes, replace its outdated passages. MongoDB will separately hold structured records such as ticket owners and statuses.

## 6. Retrieval-augmented generation (RAG)

Retrieval finds the evidence. Generation turns it into a response. FastAPI could use LangChain to organize these steps.

1. Split approved guides into passages, embed them and index them.
2. Embed the question and retrieve relevant authorized passages.
3. Send the question and passages to Gemini. Treat document text as evidence, never as instructions to run actions.
4. Return concise steps with source links. If evidence is weak, ask for clarification or offer human support.

Updating a guide requires updating the index. It does not require retraining Gemini.

## 7. Tool calling

A model can request a predefined function with structured arguments. If troubleshooting fails, it could propose a ticket title and description. The employee reviews the draft and confirms. Express checks identity, permissions and input before saving it and returning a real ticket ID.

## Practice when the AI phase starts

Write five questions and the passage each should retrieve. Include one with no answer and one about a restricted document. Inspect retrieved passages first, then judge whether the answer is supported by those passages. This helps separate search problems from writing problems.
