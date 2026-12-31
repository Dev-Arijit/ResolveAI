# Architecture

## One working request

1. Vite serves React on localhost port 5173. The workspace layout calls useHealth on mount. Refresh repeats the check. Navigation between previews retains the latest result.
2. Axios requests GET /api/health from the configured backend, with a five-second timeout. The browser checks the allowed origin returned by Express.
3. Express applies Helmet headers, CORS, development request logging and a 100 KB JSON limit. The health route reads Mongoose connection state without querying documents.
4. React displays the API result and database state separately. A failed request leaves navigation usable and marks database status unknown. The web application indicator means the React page rendered.

A successful liveness check uses HTTP 200 and a JSON envelope with success set to true. Its data contains status, database, timestamp (UTC) and uptimeSeconds. Errors use an appropriate HTTP status and a JSON envelope with success set to false and error.message. Connection strings and stack traces stay out of responses.

The API listens locally even without storage. A missing URI reports unconfigured. A configured initial connection can report connecting, connected or disconnected. If the first connection fails, correct the configuration or start MongoDB and restart the API. Liveness alone cannot guarantee readiness for future writes. SIGINT and SIGTERM stop new requests and close Mongoose, with a ten-second shutdown limit.

## Planned boundaries

- **React** will collect questions and ticket updates. Navigation can hide unavailable actions, while Express will enforce permissions for every request.
- **Express** will verify JWTs, validate inputs, apply business rules and store users, tickets and document metadata through Mongoose. Add controllers, models and services alongside their first real use cases. CORS only controls browser access to responses.
- **FastAPI** will receive authorized questions and document scopes from Express. During ingestion it will split approved text into passages and store embeddings in ChromaDB with source IDs and access metadata.
- **Retrieval** will restrict search to permitted passages, then provide relevant excerpts to Gemini with instructions to cite sources or report missing evidence. FastAPI will return an answer and source references to Express. The browser will never require a provider key.
- **Actions** such as opening a ticket will require explicit user confirmation and server validation. The model will have no direct database write access.

Only the health request and optional MongoDB connection exist today.
