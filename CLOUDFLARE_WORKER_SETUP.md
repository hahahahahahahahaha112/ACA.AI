# ACA.AI Cloudflare Worker setup

## Worker source
Deploy `worker.js` as the Worker entry point. `wrangler.toml` declares the Workers AI binding named `AI`.

## Required dashboard configuration
In Cloudflare Dashboard -> Workers & Pages -> your Worker -> Settings -> Bindings:
- Add a Workers AI binding with variable name `AI`.

Optional variable:
- `ACA_AI_MODEL` (default: `@cf/meta/llama-3.1-8b-instruct`).

No Gemini API key is required by this Worker implementation. It uses the Cloudflare Workers AI binding for chat. Image generation is proxied to Pollinations and depends on that external service's availability and terms.

## Routes
- `GET /` and `GET /health`
- `POST /chat/stream`
- `POST /image/generate`
- `/api/*` aliases are normalized; legacy `/api/chat` and `/api/generate-image` are also supported.

## Important behavior
The chat route calls Workers AI for a real model response. It then emits the completed response as SSE deltas. This preserves the Android client's incremental rendering, although token generation itself is not streamed from the model upstream.
The image route returns raw `image/*` bytes. The Android client accepts raw image bytes and Base64 JSON.

## Smoke test
Run:
```bash
ACA_API_BASE_URL="https://restless-wind-ba5aaca-ai-proxy.ltfcreativeproduction.workers.dev" ./scripts/test-worker.sh
```
The script requires network access from the machine where it runs.
