#!/usr/bin/env bash
set -euo pipefail
: "${FANOUTRELAY_API_KEY:?Set FANOUTRELAY_API_KEY to rk_live_... or rk_test_...}"
BASE="${FANOUTRELAY_BASE_URL:-https://hooks.fanoutrelay.com}"

echo "Creating test inbox endpoint"
ENDPOINT=$(curl -sS -X POST "$BASE/v1/endpoints" \
  -H "Authorization: Bearer $FANOUTRELAY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"test_inbox":true}')
echo "$ENDPOINT"
SIGNING_SECRET=$(printf '%s' "$ENDPOINT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["signing_secret"])')

echo "Creating source"
SOURCE=$(curl -sS -X POST "$BASE/v1/sources" \
  -H "Authorization: Bearer $FANOUTRELAY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"name":"quickstart","provider":"generic"}')
PUBLIC_ID=$(printf '%s' "$SOURCE" | python3 -c 'import json,sys; print(json.load(sys.stdin)["public_id"])')

echo "Ingesting event"
EVENT=$(curl -sS -X POST "$BASE/v1/ingest/$PUBLIC_ID" \
  -H "Content-Type: application/json" \
  -d '{"type":"invoice.paid","id":"evt_123"}')
EVENT_ID=$(printf '%s' "$EVENT" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
echo "$EVENT"

echo "Waiting for delivery"
for _ in $(seq 1 20); do
  ATTEMPTS=$(curl -sS "$BASE/v1/events/$EVENT_ID/attempts" -H "Authorization: Bearer $FANOUTRELAY_API_KEY")
  if printf '%s' "$ATTEMPTS" | python3 -c 'import json,sys; data=json.load(sys.stdin); raise SystemExit(0 if any(a.get("http_status")==200 for a in data.get("attempts",[])) else 1)'; then
    echo "$ATTEMPTS"
    break
  fi
  sleep 1
done

echo "Listing test inbox"
INBOX=$(curl -sS "$BASE/v1/test-inbox" -H "Authorization: Bearer $FANOUTRELAY_API_KEY")
echo "$INBOX"

echo "Verifying signature from the latest inbox receipt when present"
printf '%s' "$INBOX" | SIGNING_SECRET="$SIGNING_SECRET" python3 - <<'PY'
import hashlib, hmac, json, os, sys
secret = os.environ["SIGNING_SECRET"]
payload = json.load(sys.stdin)
rows = payload.get("data") or []
if not rows:
    print("No inbox receipts yet")
    raise SystemExit(0)
row = rows[0]
headers = row.get("headers") or {}
header = headers.get("x-relay-signature") or headers.get("X-Relay-Signature") or row.get("signature") or ""
body = row.get("body")
if isinstance(body, (dict, list)):
    body = json.dumps(body, separators=(",", ":"))
body = "" if body is None else str(body)
parts = dict(item.strip().split("=", 1) for item in header.split(",") if "=" in item)
ts, v1 = parts.get("t"), parts.get("v1")
if not ts or not v1:
    print("Inbox receipt did not include X-Relay-Signature")
    raise SystemExit(0)
expected = hmac.new(secret.encode(), f"{ts}.{body}".encode(), hashlib.sha256).hexdigest()
print("signature_valid=" + str(hmac.compare_digest(expected, v1)))
PY

echo "Appending audit event"
curl -sS -X POST "$BASE/v1/audit/events" \
  -H "Authorization: Bearer $FANOUTRELAY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"tenant_id":"t1","action":"invoice.export","actor_id":"user_42"}'
echo

echo "Rendering PDF"
JOB=$(curl -sS -X POST "$BASE/v1/pdf" \
  -H "Authorization: Bearer $FANOUTRELAY_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"html":"<h1>Invoice</h1><p>Paid</p>"}')
PDF_ID=$(printf '%s' "$JOB" | python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])')
for _ in $(seq 1 30); do
  STATUS=$(curl -sS "$BASE/v1/pdf/$PDF_ID" -H "Authorization: Bearer $FANOUTRELAY_API_KEY" \
    | python3 -c 'import json,sys; print(json.load(sys.stdin)["status"])')
  if [ "$STATUS" = "ready" ]; then
    break
  fi
  if [ "$STATUS" = "failed" ]; then
    echo "PDF job failed" >&2
    exit 1
  fi
  sleep 1
done
curl -sS "$BASE/v1/pdf/$PDF_ID/file" -H "Authorization: Bearer $FANOUTRELAY_API_KEY" -o out.pdf
echo "Wrote out.pdf"
