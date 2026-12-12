import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import {
  authConfig,
  authStatus,
  requestMatches,
  cookieName,
  cookieOptions,
} from "../.test-build/lib/auth/config.js";
import {
  KagimoClient,
  seal,
  unseal,
  providerFetch,
} from "../.test-build/lib/auth/oidc.js";
const issuer = "https://www.kagimo.app";
const env = {
  NODE_ENV: "development",
  MILQA_KAGIMO_ENABLED: "1",
  MILQA_APP_ORIGIN: "http://localhost:3000",
  MILQA_KAGIMO_CLIENT_ID: "milqa",
  MILQA_AUTH_COOKIE_KEY: randomBytes(32).toString("base64url"),
};
const config = () => authConfig(env);
const pair = await generateKeyPair("RS256");
const jwk = {
  ...(await exportJWK(pair.publicKey)),
  kid: "test",
  use: "sig",
  alg: "RS256",
};
async function setup(options = {}) {
  const authTime = Math.floor(Date.now() / 1000);
  const access = {
    version: 1,
    client_id: "milqa",
    organizations: [
      {
        id: "11111111-1111-4111-8111-111111111111",
        name: "milqa確認会社",
        role: "viewer",
      },
    ],
    assurance: {
      acr: "urn:kagimo:acr:webauthn-uv",
      amr: ["webauthn", "user_verification"],
      auth_time: authTime,
    },
  };
  let nonce,
    challenge,
    tokenCalls = 0,
    userCalls = 0,
    used = false;
  const mock = async (input, init = {}) => {
    const url = String(input);
    if (url === issuer + "/.well-known/openid-configuration")
      return Response.json({
        issuer,
        authorization_endpoint: issuer + "/oidc/auth",
        token_endpoint: issuer + "/oidc/token",
        jwks_uri: issuer + "/oidc/jwks",
        userinfo_endpoint: issuer + "/oidc/me",
        revocation_endpoint: issuer + "/oidc/token/revocation",
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        token_endpoint_auth_methods_supported: ["none", "client_secret_basic"],
        code_challenge_methods_supported: ["S256"],
        ...options.metadata,
      });
    if (url === issuer + "/oidc/jwks") return Response.json({ keys: [jwk] });
    if (url === issuer + "/oidc/token") {
      tokenCalls++;
      const body = new URLSearchParams(init.body);
      assert.equal(
        createHash("sha256")
          .update(body.get("code_verifier"))
          .digest("base64url"),
        challenge,
      );
      assert.equal(body.get("redirect_uri"), config().callback);
      if (used)
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      used = true;
      const now = Math.floor(Date.now() / 1000);
      let token = await new SignJWT({
        nonce,
        role: "authenticated",
        auth_time: authTime,
        milqa: access,
        email: "owner@example.jp",
        email_verified: true,
        ...options.claims,
      })
        .setProtectedHeader({ alg: "RS256", kid: "test" })
        .setIssuer(issuer)
        .setAudience(options.audience || "milqa")
        .setSubject("test-user")
        .setIssuedAt()
        .setExpirationTime(now + (options.tokenTtl || 600))
        .sign(pair.privateKey);
      if (options.badSignature) {
        const parts = token.split(".");
        parts[2] = randomBytes(256).toString("base64url");
        token = parts.join(".");
      }
      return Response.json({
        access_token: "opaque-test-token",
        token_type: "Bearer",
        expires_in: options.tokenTtl || 600,
        id_token: token,
      });
    }
    if (url === issuer + "/oidc/me") {
      userCalls++;
      if (options.suspended)
        return Response.json({ error: "invalid_token" }, { status: 401 });
      return Response.json({
        sub: "test-user",
        role: "authenticated",
        name: "確認担当",
        email: "owner@example.jp",
        email_verified: true,
        organizations: [{ id: "signal-company", role: "owner" }],
        platform_role: "owner",
        milqa: access,
        ...options.user,
      });
    }
    if (url === issuer + "/oidc/token/revocation")
      return new Response("", { status: 200 });
    throw Error("Unexpected URL " + url);
  };
  const client = new KagimoClient(config(), mock),
    start = await client.begin();
  nonce = start.url.searchParams.get("nonce");
  challenge = start.url.searchParams.get("code_challenge");
  const callback = new URL(config().callback);
  callback.searchParams.set("code", "one-time-code");
  callback.searchParams.set("state", start.url.searchParams.get("state"));
  return { client, start, callback, counts: () => ({ tokenCalls, userCalls }) };
}
test("auth defaults off, requires milqa client and canonical HTTPS issuer, and uses host-only secure cookies", () => {
  assert.equal(authStatus({}).enabled, false);
  assert.throws(() => authConfig({ ...env, MILQA_KAGIMO_CLIENT_ID: "signal" }));
  assert.throws(() =>
    authConfig({ ...env, MILQA_KAGIMO_ISSUER: "https://evil.example" }),
  );
  assert.throws(() => authConfig({ ...env, MILQA_AUTH_COOKIE_KEY: "short" }));
  assert.throws(() => authConfig({ ...env, NODE_ENV: "production" }));
  const c = authConfig({
    ...env,
    NODE_ENV: "production",
    MILQA_APP_ORIGIN: "https://milqa.example",
  });
  assert.match(cookieName(c, "identity"), /^__Host-/);
  assert.deepEqual(cookieOptions(c, 600), {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  assert.equal(
    requestMatches(
      new URL("http://localhost:3000/api/auth/login"),
      "evil.example",
      null,
      config(),
      true,
    ),
    false,
  );
  assert.equal(
    requestMatches(
      new URL("http://localhost:3000/api/auth/login"),
      "localhost:3000",
      "https://evil.example",
      config(),
      true,
    ),
    false,
  );
});
test("OIDC performs S256/state/nonce and signed token validation; only dedicated milqa claims confer company access; Signal owner is ignored", async () => {
  const { client, start, callback } = await setup();
  assert.equal(start.url.searchParams.get("client_id"), "milqa");
  assert.equal(start.url.searchParams.get("code_challenge_method"), "S256");
  assert.equal(
    start.url.searchParams.get("scope"),
    "openid profile email milqa",
  );
  const done = await client.finish(callback, start.cookie);
  assert.equal(done.identity.subject, "test-user");
  assert.equal("token" in done.identity, false);
  assert.equal("idToken" in done.identity, false);
  assert.equal(
    (await client.databaseSession(done.cookie)).token.split(".").length,
    3,
  );
  assert.equal(done.identity.mfaVerified, true);
  assert.equal("role" in done.identity, false);
  assert.equal("organizations" in done.identity, false);
  assert.equal(JSON.stringify(done.identity).includes("signal-company"), false);
  assert.equal(done.identity.companies[0].role, "viewer");
  assert.ok(done.ttl > 0 && done.ttl <= 600);
  assert.equal(done.cookie.includes("opaque-test-token"), false);
  assert.equal((await client.read(done.cookie)).email, "owner@example.jp");
  await assert.rejects(client.finish(callback, start.cookie));
});
test("invalid state is rejected before token exchange; missing and duplicate callbacks fail", async () => {
  const { client, start, callback, counts } = await setup();
  callback.searchParams.set("state", "wrong");
  await assert.rejects(client.finish(callback, start.cookie));
  assert.equal(counts().tokenCalls, 0);
  callback.searchParams.append("code", "duplicate");
  await assert.rejects(client.finish(callback, start.cookie));
  await assert.rejects(
    client.finish(
      new URL("https://evil.example/api/auth/callback"),
      start.cookie,
    ),
  );
});
test("wrong nonce, audience and cryptographic signature never establish a session", async () => {
  for (const options of [
    { claims: { nonce: "wrong" } },
    { claims: { role: "service_role" } },
    { user: { role: "service_role" } },
    { audience: "signal" },
    { badSignature: true },
  ]) {
    const s = await setup(options);
    await assert.rejects(s.client.finish(s.callback, s.start.cookie));
  }
});
test("stale/future authentication and unverified or mismatched userinfo are rejected", async () => {
  for (const options of [
    { claims: { auth_time: Math.floor(Date.now() / 1000) - 1000 } },
    { claims: { auth_time: Math.floor(Date.now() / 1000) + 300 } },
    { user: { email_verified: false } },
    { user: { sub: "other-user" } },
  ]) {
    const s = await setup(options);
    await assert.rejects(s.client.finish(s.callback, s.start.cookie));
  }
});
test("encrypted cookies reject tampering, expired values, other clients/origins and flow/session substitution", async () => {
  const token = await seal(
    config(),
    "flow",
    { state: "s", nonce: "n", verifier: "v" },
    600,
  );
  const parts = token.split(".");
  parts[3] = (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);
  await assert.rejects(unseal(config(), "flow", parts.join(".")));
  await assert.rejects(unseal(config(), "identity", token));
  await assert.rejects(
    unseal({ ...config(), clientId: "milqa-other" }, "flow", token),
  );
  await assert.rejects(
    unseal({ ...config(), origin: "https://other.example" }, "flow", token),
  );
  const expired = await seal(
    config(),
    "flow",
    { state: "s", nonce: "n", verifier: "v" },
    -1,
  );
  await assert.rejects(unseal(config(), "flow", expired));
});
test("userinfo is rechecked for every session read, and suspended accounts fail closed", async () => {
  const s = await setup();
  const done = await s.client.finish(s.callback, s.start.cookie);
  const unavailable = await setup({ suspended: true });
  await assert.rejects(unavailable.client.read(done.cookie));
  await s.client.read(done.cookie);
  await s.client.read(done.cookie);
  assert.equal(s.counts().userCalls, 3);
});
test("provider endpoints are pinned, redirects disabled and oversized discovery rejected", async () => {
  let calls = 0;
  const limited = providerFetch(async () => {
    calls++;
    return Response.json({});
  });
  await assert.rejects(limited("https://evil.example/oidc/token", {}));
  assert.equal(calls, 0);
  const large = providerFetch(
    async () => new Response("a".repeat(128 * 1024 + 1)),
  );
  await assert.rejects(large(issuer + "/.well-known/openid-configuration", {}));
  await assert.rejects(
    setup({ metadata: { jwks_uri: "https://evil.example/keys" } }),
  );
});

test("missing dedicated company/MFA claims and Signal-only identity cannot establish a milqa session", async () => {
  for (const options of [
    { claims: { milqa: undefined } },
    { user: { milqa: undefined } },
    { user: { milqa: { version: 1, client_id: "signal", organizations: [] } } },
  ]) {
    const s = await setup(options);
    await assert.rejects(s.client.finish(s.callback, s.start.cookie));
  }
});

test("one-hour milqa session is sealed without exposing tokens and preserves fresh-login limit", async () => {
  const { client, start, callback } = await setup({ tokenTtl: 3600 });
  assert.equal(start.url.searchParams.get("max_age"), "600");
  const done = await client.finish(callback, start.cookie);
  assert.ok(done.ttl > 3500 && done.ttl <= 3600);
  assert.equal((await client.read(done.cookie)).mfaVerified, true);
});

test("Cloud Run validates canonical Host and mutation Origin despite internal HTTP forwarding", () => {
  const old = process.env.K_SERVICE;
  process.env.K_SERVICE = "milqa";
  try {
    const c = { origin: "https://www.milqa.me" };
    assert.equal(
      requestMatches(
        new URL("http://0.0.0.0:8080/api/preparation"),
        "www.milqa.me",
        null,
        c,
      ),
      true,
    );
    assert.equal(
      requestMatches(
        new URL("http://0.0.0.0:8080/api/preparation"),
        "other.example",
        null,
        c,
      ),
      false,
    );
    assert.equal(
      requestMatches(
        new URL("http://0.0.0.0:8080/api/preparation"),
        "www.milqa.me",
        "https://other.example",
        c,
        true,
      ),
      false,
    );
    assert.equal(
      requestMatches(
        new URL("http://0.0.0.0:8080/api/preparation"),
        "www.milqa.me",
        "https://www.milqa.me",
        c,
        true,
      ),
      true,
    );
  } finally {
    if (old === undefined) delete process.env.K_SERVICE;
    else process.env.K_SERVICE = old;
  }
});
