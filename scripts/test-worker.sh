#!/usr/bin/env bash
set -euo pipefail

BASE="${ACA_API_BASE_URL:-https://restless-wind-ba5aaca-ai-proxy.ltfcreativeproduction.workers.dev}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "== GET /health =="
curl --fail-with-body --silent --show-error --include "$BASE/health"

echo
echo "== POST /chat/stream =="
curl --fail-with-body --silent --show-error --no-buffer \
  -X POST "$BASE/chat/stream" \
  -H "Content-Type: application/json" \
  -H "Accept: text/event-stream, application/json" \
  -d '{"prompt":"Halo ACA.AI, tes streaming","message":"Halo ACA.AI, tes streaming","mode":"chat","stream":true,"history":[],"attachments":[]}' \
  | tee "$TMP_DIR/chat-stream.txt"

echo
echo "== POST /image/generate =="
curl --fail-with-body --silent --show-error \
  -X POST "$BASE/image/generate" \
  -H "Content-Type: application/json" \
  -H "Accept: image/*, application/json" \
  -d '{"prompt":"minimalist matte black studio microphone"}' \
  --output "$TMP_DIR/image-response"

python3 - "$TMP_DIR/image-response" "$TMP_DIR/test-aca-image" <<'PY'
import base64, json, pathlib, sys
src, out = map(pathlib.Path, sys.argv[1:])
raw = src.read_bytes()
mime = "application/octet-stream"
try:
    obj = json.loads(raw.decode("utf-8"))
    value = obj.get("imageUrl") or obj.get("image") or obj.get("data")
    if not isinstance(value, str):
        raise SystemExit("Worker JSON response has no imageUrl/image/data field.")
    if value.startswith("data:"):
        mime = value[5:].split(";", 1)[0]
        value = value.split(",", 1)[1]
    mime = obj.get("mimeType") or mime
    raw = base64.b64decode(value)
except UnicodeDecodeError:
    pass
except json.JSONDecodeError:
    pass
if not raw:
    raise SystemExit("Worker returned an empty image.")
suffix = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}.get(mime, ".bin")
target = out.with_suffix(suffix)
target.write_bytes(raw)
print(f"Image saved: {target} ({len(raw)} bytes, {mime})")
PY

if command -v file >/dev/null 2>&1; then
  file "$TMP_DIR"/test-aca-image.*
fi

echo
echo "== Optional legacy aliases (404 means alias not configured) =="
for route in /api/health /api/chat/stream /api/image/generate /api/chat /api/generate-image; do
  code="$(curl --silent --show-error -o /dev/null -w '%{http_code}' "$BASE$route" || true)"
  printf '%s -> HTTP %s\n' "$route" "$code"
done
