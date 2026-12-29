interface Env {
  FANOUTRELAY_API_KEY: string;
}

const BASE = "https://hooks.fanoutrelay.com";

async function api(env: Env, path: string, init: RequestInit = {}, auth = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (auth) headers.set("Authorization", `Bearer ${env.FANOUTRELAY_API_KEY}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(`${BASE}${path}`, { ...init, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "GET") {
      return Response.json({
        ok: true,
        docs: "https://fanoutrelay.com/docs",
        pricing: "https://fanoutrelay.com/pricing",
      });
    }

    const endpointRes = await api(env, "/v1/endpoints", {
      method: "POST",
      body: JSON.stringify({ test_inbox: true }),
    });
    const endpoint = (await endpointRes.json()) as { id: string; signing_secret: string };

    const sourceRes = await api(env, "/v1/sources", {
      method: "POST",
      body: JSON.stringify({ name: "worker-quickstart", provider: "generic" }),
    });
    const source = (await sourceRes.json()) as { public_id: string };

    const ingestRes = await api(
      env,
      `/v1/ingest/${source.public_id}`,
      {
        method: "POST",
        body: JSON.stringify({ type: "invoice.paid", id: "evt_worker" }),
      },
      false,
    );
    const accepted = await ingestRes.json();

    const auditRes = await api(env, "/v1/audit/events", {
      method: "POST",
      body: JSON.stringify({ tenant_id: "t1", action: "invoice.export", actor_id: "user_42" }),
    });
    const audit = await auditRes.json();

    const pdfRes = await api(env, "/v1/pdf", {
      method: "POST",
      body: JSON.stringify({ html: "<h1>Invoice</h1><p>Paid</p>" }),
    });
    const pdf = await pdfRes.json();

    return Response.json({
      endpoint_id: endpoint.id,
      source_public_id: source.public_id,
      event: accepted,
      audit,
      pdf,
    });
  },
};
