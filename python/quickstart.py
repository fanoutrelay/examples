#!/usr/bin/env python3
import hashlib
import hmac
import json
import os
import time
import urllib.request

BASE = os.environ.get("FANOUTRELAY_BASE_URL", "https://hooks.fanoutrelay.com")
KEY = os.environ.get("FANOUTRELAY_API_KEY")
if not KEY:
    raise SystemExit("Set FANOUTRELAY_API_KEY to rk_live_... or rk_test_...")


def api(path, method="GET", body=None, auth=True, raw=False):
    data = None if body is None else json.dumps(body).encode()
    headers = {}
    if auth:
        headers["Authorization"] = "Bearer {0}".format(KEY)
    if body is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(request) as response:
        payload = response.read()
        if raw:
            return payload
        return json.loads(payload.decode())


def verify_signature(secret, header, body, now_sec=None):
    parts = dict(item.strip().split("=", 1) for item in header.split(",") if "=" in item)
    ts, v1 = parts.get("t"), parts.get("v1")
    if not ts or not v1:
        return False
    now = int(time.time()) if now_sec is None else now_sec
    if abs(now - int(ts)) > 300:
        return False
    expected = hmac.new(secret.encode(), "{0}.{1}".format(ts, body).encode(), hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, v1)


endpoint = api("/v1/endpoints", method="POST", body={"test_inbox": True})
source = api("/v1/sources", method="POST", body={"name": "quickstart", "provider": "generic"})
accepted = api(
    "/v1/ingest/{0}".format(source["public_id"]),
    method="POST",
    body={"type": "invoice.paid", "id": "evt_123"},
    auth=False,
)

attempts = None
for _ in range(20):
    attempts = api("/v1/events/{0}/attempts".format(accepted["id"]))
    if any(item.get("http_status") == 200 for item in attempts.get("attempts", [])):
        break
    time.sleep(1)

inbox = api("/v1/test-inbox")
receipt = (inbox.get("data") or [None])[0]
signature_valid = None
if receipt:
    headers = receipt.get("headers") or {}
    header = headers.get("x-relay-signature") or headers.get("X-Relay-Signature") or receipt.get("signature") or ""
    raw = receipt.get("body")
    if not isinstance(raw, str):
        raw = json.dumps(raw or {}, separators=(",", ":"))
    signature_valid = verify_signature(endpoint["signing_secret"], header, raw)

audit = api(
    "/v1/audit/events",
    method="POST",
    body={"tenant_id": "t1", "action": "invoice.export", "actor_id": "user_42"},
)

job = api("/v1/pdf", method="POST", body={"html": "<h1>Invoice</h1><p>Paid</p>"})
for _ in range(30):
    status = api("/v1/pdf/{0}".format(job["id"]))
    if status.get("status") == "ready":
        break
    if status.get("status") == "failed":
        raise SystemExit(status.get("error") or "PDF job failed")
    time.sleep(1)
pdf = api("/v1/pdf/{0}/file".format(job["id"]), raw=True)
with open("out.pdf", "wb") as handle:
    handle.write(pdf)

print(
    json.dumps(
        {
            "endpoint_id": endpoint["id"],
            "source_public_id": source["public_id"],
            "event_id": accepted["id"],
            "attempts": attempts,
            "signature_valid": signature_valid,
            "audit_id": audit.get("id"),
            "pdf_id": job["id"],
            "pdf_bytes": len(pdf),
        },
        indent=2,
    )
)
