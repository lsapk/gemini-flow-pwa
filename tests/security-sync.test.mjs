import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("https://esm.sh/@supabase/supabase-js@")) {
      return { url: new URL("./support/supabase-mock.mjs", import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const env = new Map(Object.entries({
  SUPABASE_URL: "https://db.example",
  SUPABASE_ANON_KEY: "public-key",
  APP_URL: "https://app.example",
}));
let handler;
let calls = [];
globalThis.Deno = { env: { get: (key) => env.get(key) }, serve: (value) => { handler = value; } };
globalThis.__supabaseMock = (_url, key, options) => {
  assert.equal(key, "public-key");
  assert.equal(options.global.headers.Authorization, "Bearer user-token");
  return {
    auth: { getUser: async () => ({ data: { user: { id: "alice" } }, error: null }) },
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data: { success: true, count: args.p_tasks.length }, error: null };
    },
  };
};
await import("../supabase/functions/sync-offline-data/index.ts");
const request = (body, origin = "https://app.example") => new Request("https://db.example/functions/v1/sync-offline-data", {
  method: "POST",
  headers: { authorization: "Bearer user-token", "content-type": "application/json", origin },
  body: JSON.stringify(body),
});

test("offline sync keeps the verified user token for the RPC and supports canonical-origin CORS", async () => {
  calls = [];
  const result = await handler(request({ tasks: [{ offline_id: "task-one", title: "Cours" }] }));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("access-control-allow-origin"), "https://app.example");
  assert.deepEqual(calls, [{ name: "batch_sync_offline_data", args: {
    p_user_id: "alice", p_tasks: [{ offline_id: "task-one", title: "Cours" }],
    p_habits: [], p_goals: [], p_journal: [], p_focus: [],
  } }]);
});

test("offline sync rejects forged owners and origins before any write", async () => {
  calls = [];
  assert.equal((await handler(request({ user_id: "bob" }))).status, 403);
  assert.equal((await handler(request({ tasks: [{ offline_id: "x", user_id: "bob" }] }))).status, 403);
  assert.equal((await handler(request({}, "https://app.example.evil.test"))).status, 403);
  assert.equal(calls.length, 0);
});

test("an explicit origin allowlist overrides the canonical-origin fallback", async () => {
  env.set("ALLOWED_ORIGINS", "https://other.example");
  try {
    calls = [];
    assert.equal((await handler(request({}))).status, 403);
    assert.equal((await handler(request({}, "https://other.example"))).status, 200);
    assert.equal(calls.length, 1);
  } finally {
    env.delete("ALLOWED_ORIGINS");
  }
});
