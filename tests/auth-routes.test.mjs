import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import nextServer from "next/server.js";
import routes from "../.test-build/lib/auth/routes.js";
const { NextRequest } = nextServer;
test("auth routes reject disabled login, foreign origins and callbacks without flow", async () => {
  const keys = ["MILQA_KAGIMO_ENABLED", "MILQA_APP_ORIGIN", "MILQA_KAGIMO_CLIENT_ID", "MILQA_AUTH_COOKIE_KEY"];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  const req = (path, method = "GET", origin) => new NextRequest(`http://localhost:3000${path}`, {method, headers: {host: "localhost:3000", ...(origin ? {origin} : {})}});
  try {
    process.env.MILQA_KAGIMO_ENABLED = "0";
    assert.equal((await routes.login(req("/api/auth/login", "POST"))).status, 503);
    const disabled = await routes.session(req("/api/auth/session"));
    assert.equal((await disabled.json()).enabled, false);
    assert.equal(disabled.headers.get("cache-control"), "no-store");
    Object.assign(process.env, {MILQA_KAGIMO_ENABLED: "1", MILQA_APP_ORIGIN: "http://localhost:3000", MILQA_KAGIMO_CLIENT_ID: "milqa", MILQA_AUTH_COOKIE_KEY: randomBytes(32).toString("base64url")});
    for (const action of ["login", "logout"]) {
      assert.equal((await routes[action](req(`/api/auth/${action}`, "POST", "https://other.example"))).status, 403);
      assert.equal((await routes[action](req(`/api/auth/${action}`, "POST"))).status, 403);
    }
    const callback = await routes.callback(req("/api/auth/callback?code=untrusted&state=untrusted"));
    assert.equal(callback.status, 303);
    assert.equal(callback.headers.get("location"), "http://localhost:3000/?login=failed");
    assert.match(callback.headers.get("set-cookie"), /Max-Age=0/);
    const signedOut = await routes.logout(req("/api/auth/logout", "POST", "http://localhost:3000"));
    assert.equal(signedOut.status, 303);
    assert.equal(signedOut.headers.get("location"), "http://localhost:3000/?login=signedout");
  } finally {
    for (const key of keys) if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
  }
});
