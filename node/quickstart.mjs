const BASE = process.env.FANOUTRELAY_BASE_URL ?? "https://hooks.fanoutrelay.com";
const KEY = process.env.FANOUTRELAY_API_KEY;
if (!KEY) {
  throw new Error("Set FANOUTRELAY_API_KEY to rk_live_... or rk_test_...");
}

async function api(path, { method = "GET", body, auth = true } = {}) {
  const headers = {};
  if (auth) headers.Authorization = `Bearer ${KEY}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/pdf")) {
    if (!response.ok) throw new Error(`PDF download failed: ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }
  const data = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(data));
  return data;
}

async function verifySignature(secret, header, body, nowSec = Math.floor(Date.now() / 1000)) {
  const { createHmac, timingSafeEqual } = await import("node:crypto");
  const parts = Object.fromEntries(
    header.split(",").map((item) => {
      const [k, ...rest] = item.trim().split("=");
      return [k, rest.join("=")];
    }),
  );
  if (!parts.t || !parts.v1) return false;
  if (Math.abs(nowSec - Number(parts.t)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.${body}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(parts.v1);
  return a.length === b.length && timingSafeEqual(a, b);
}

const endpoint = await api("/v1/endpoints", { method: "POST", body: { test_inbox: true } });
const source = await api("/v1/sources", { method: "POST", body: { name: "quickstart", provider: "generic" } });
const accepted = await api(`/v1/ingest/${source.public_id}`, {
  method: "POST",
  auth: false,
  body: { type: "invoice.paid", id: "evt_123" },
});

let attempts;
for (let i = 0; i < 20; i += 1) {
  attempts = await api(`/v1/events/${accepted.id}/attempts`);
  if ((attempts.attempts ?? []).some((item) => item.http_status === 200)) break;
  await new Promise((resolve) => setTimeout(resolve, 1000));
}

const inbox = await api("/v1/test-inbox");
const receipt = (inbox.data ?? [])[0];
let signatureValid = null;
if (receipt) {
  const headers = receipt.headers ?? {};
  const header = headers["x-relay-signature"] ?? headers["X-Relay-Signature"] ?? receipt.signature ?? "";
  const raw = typeof receipt.body === "string" ? receipt.body : JSON.stringify(receipt.body ?? {});
  signatureValid = await verifySignature(endpoint.signing_secret, header, raw);
}

const audit = await api("/v1/audit/events", {
  method: "POST",
  body: { tenant_id: "t1", action: "invoice.export", actor_id: "user_42" },
});

const job = await api("/v1/pdf", { method: "POST", body: { html: "<h1>Invoice</h1><p>Paid</p>" } });
for (let i = 0; i < 30; i += 1) {
  const status = await api(`/v1/pdf/${job.id}`);
  if (status.status === "ready") break;
  if (status.status === "failed") throw new Error(status.error ?? "PDF job failed");
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
const pdf = await api(`/v1/pdf/${job.id}/file`);
await import("node:fs/promises").then((fs) => fs.writeFile("out.pdf", pdf));

console.log(
  JSON.stringify(
    {
      endpoint_id: endpoint.id,
      source_public_id: source.public_id,
      event_id: accepted.id,
      attempts,
      signature_valid: signatureValid,
      audit_id: audit.id,
      pdf_id: job.id,
      pdf_bytes: pdf.length,
    },
    null,
    2,
  ),
);
