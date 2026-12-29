import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFile } from "node:fs/promises";

describe("cloudflare worker example", () => {
  it("keeps the API base and avoids hardcoded keys", async () => {
    const source = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
    assert.equal(source.includes("https://hooks.fanoutrelay.com"), true);
    assert.equal(source.includes("FANOUTRELAY_API_KEY"), true);
    assert.equal(/rk_live_[A-Za-z0-9]{8,}/.test(source), false);
  });
});
