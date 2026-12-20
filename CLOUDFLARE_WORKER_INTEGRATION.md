# ACA.AI Cloudflare Worker integration

Base URL: `https://restless-wind-ba5aaca-ai-proxy.ltfcreativeproduction.workers.dev`

## Routes confirmed by owner-provided browser screenshots
- `GET /health` returns JSON with `status: "ok"` and `service: "aca-ai-proxy"`.
- `POST /chat/stream` is advertised by the Worker root route listing.
- `POST /image/generate` is advertised by the Worker root route listing.

The Android client now calls `/chat/stream` and `/image/generate` (not `/api/chat` or `/api/generate-image`). Chat requests include both `prompt` and `message` fields to support the Worker test payload and the bundled Node server contract. The client accepts common SSE delta shapes and either raw image bytes or JSON Base64/data-URL image responses.

## Run smoke tests

```bash
ACA_API_BASE_URL="https://restless-wind-ba5aaca-ai-proxy.ltfcreativeproduction.workers.dev" ./scripts/test-worker.sh
```

The script performs a health GET, a streaming chat POST, an image POST, checks whether an image file was returned, and reports the optional `/api/*` aliases.

## Important verification boundary
The source archive supplied to this task does not contain the deployed Cloudflare `worker.js` / `src/index.js` implementation. Therefore its internal upstream mapping, alias routes, provider secret binding, SSE event schema, and image response schema cannot be independently audited or changed from this archive. The Android client is tolerant of several response formats, but a successful end-to-end smoke test against the live Worker is still required before release.
