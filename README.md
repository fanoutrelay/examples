# FanoutRelay examples

Runnable quickstarts for [FanoutRelay](https://fanoutrelay.com): create a test inbox endpoint, send an event, verify a delivery signature, append an audit log, and render a PDF.

- Docs: [https://fanoutrelay.com/docs](https://fanoutrelay.com/docs)
- Pricing: [https://fanoutrelay.com/pricing](https://fanoutrelay.com/pricing)
- Support: [https://fanoutrelay.com/contact](https://fanoutrelay.com/contact)

Set `FANOUTRELAY_API_KEY` to an `rk_live_` or `rk_test_` key from [https://fanoutrelay.com/app/keys](https://fanoutrelay.com/app/keys). These examples call the live API.

## curl

```bash
export FANOUTRELAY_API_KEY="rk_live_xxx"
bash curl/quickstart.sh
```

## Node.js

```bash
export FANOUTRELAY_API_KEY="rk_live_xxx"
node node/quickstart.mjs
```

## Python

```bash
export FANOUTRELAY_API_KEY="rk_live_xxx"
python3 python/quickstart.py
```

## Cloudflare Worker

```bash
cd cloudflare-worker
npx wrangler secret put FANOUTRELAY_API_KEY
npx wrangler dev
```

Then `POST` to the Worker to ingest a sample event.

## Español

Ejemplos del quickstart de FanoutRelay. Define `FANOUTRELAY_API_KEY` y ejecuta el script de curl, Node.js o Python. Documentación: [https://fanoutrelay.com/docs](https://fanoutrelay.com/docs). Precios: [https://fanoutrelay.com/pricing](https://fanoutrelay.com/pricing).

## License

MIT © FanoutRelay
