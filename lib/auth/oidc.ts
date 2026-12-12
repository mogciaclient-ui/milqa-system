import * as oidc from "openid-client";
import { EncryptJWT, jwtDecrypt } from "jose";
import { verifiedMilqaAccess, type CompanyAccess } from "./access";
import type { AuthConfig } from "./config";
export type Identity = {
  subject: string;
  name: string;
  email: string;
  authTime: number;
  mfaVerified: true;
  companies: CompanyAccess[];
};
export type IdentitySession = {
  identity: Pick<Identity, "subject" | "authTime" | "mfaVerified">;
  accessToken: string;
  idToken: string;
};
type Flow = { state: string; nonce: string; verifier: string };
const maxAge = 600; // Login flow still requires a fresh MFA ceremony.
const sessionAge = 3600;
export async function seal(
  config: AuthConfig,
  purpose: "flow" | "identity",
  data: Flow | IdentitySession,
  ttl: number,
) {
  const value = await new EncryptJWT({ data, purpose })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM", typ: "JWT" })
    .setIssuedAt()
    .setIssuer(config.origin)
    .setAudience(`${config.clientId}:${purpose}`)
    .setExpirationTime(Math.floor(Date.now() / 1000) + Math.min(ttl, purpose === "flow" ? maxAge : sessionAge))
    .encrypt(config.secret);
  if (value.length > 3800) throw Error("ログイン結果が大きすぎます。");
  return value;
}
export async function unseal(
  config: AuthConfig,
  purpose: "flow" | "identity",
  token: string,
) {
  if (token.length > 3800) throw Error("ログイン情報を確認できません。");
  const { payload } = await jwtDecrypt(token, config.secret, {
    issuer: config.origin,
    audience: `${config.clientId}:${purpose}`,
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
  });
  if (
    payload.purpose !== purpose ||
    !payload.data ||
    typeof payload.data !== "object"
  )
    throw Error("ログイン情報を確認できません。");
  return payload.data;
}
// Pin every provider request to the reviewed issuer and endpoints. Never follow redirects.
export function providerFetch(fetcher: typeof fetch = fetch): oidc.CustomFetch {
  const paths = new Set([
    "/.well-known/openid-configuration",
    "/oidc/token",
    "/oidc/jwks",
    "/oidc/me",
    "/oidc/token/revocation",
  ]);
  return async (input, options) => {
    const url = new URL(input);
    if (
      url.origin !== "https://www.kagimo.app" ||
      !paths.has(url.pathname) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      throw Error("認証先を確認できません。");
    const response = await fetcher(input, {
      ...options,
      body:
        options.body instanceof Uint8Array
          ? new Uint8Array(options.body).buffer
          : options.body,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    const reader = response.body?.getReader();
    if (!reader) return response;
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.length;
        if (length > 128 * 1024) {
          await reader.cancel();
          throw Error("認証応答が大きすぎます。");
        }
        chunks.push(part.value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = Buffer.concat(chunks);
    return new Response(bytes, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  };
}
export class KagimoClient {
  constructor(
    readonly config: AuthConfig,
    private fetcher: typeof fetch = fetch,
  ) {}
  private async provider() {
    const c = this.config;
    const provider = await oidc.discovery(
      new URL(c.issuer),
      c.clientId,
      {
        token_endpoint_auth_method: c.clientSecret
          ? "client_secret_basic"
          : "none",
        id_token_signed_response_alg: "RS256",
      },
      c.clientSecret ? oidc.ClientSecretBasic(c.clientSecret) : oidc.None(),
      {
        [oidc.customFetch]: providerFetch(this.fetcher),
        execute: [oidc.enableNonRepudiationChecks],
        timeout: 10,
      },
    );
    const m = provider.serverMetadata();
    for (const [field, path] of Object.entries({
      authorization_endpoint: "/oidc/auth",
      token_endpoint: "/oidc/token",
      jwks_uri: "/oidc/jwks",
      userinfo_endpoint: "/oidc/me",
    }))
      if (m[field] !== c.issuer + path)
        throw Error("kagimo.の認証先が確認した設定と異なります。");
    return provider;
  }
  async begin() {
    const provider = await this.provider();
    const flow: Flow = {
      state: oidc.randomState(),
      nonce: oidc.randomNonce(),
      verifier: oidc.randomPKCECodeVerifier(),
    };
    const url = oidc.buildAuthorizationUrl(provider, {
      redirect_uri: this.config.callback,
      response_type: "code",
      scope: "openid profile email milqa",
      claims: JSON.stringify({
        id_token: { milqa: { essential: true }, role: { essential: true } },
        userinfo: { milqa: { essential: true }, role: { essential: true } },
      }),
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier),
      code_challenge_method: "S256",
      max_age: String(maxAge),
      prompt: "login",
    });
    return { url, cookie: await seal(this.config, "flow", flow, maxAge) };
  }
  async finish(url: URL, cookie: string) {
    if (
      url.origin + url.pathname !== this.config.callback ||
      url.href.length > 8192
    )
      throw Error("ログインの戻り先を確認できません。");
    for (const key of ["code", "state", "error", "iss"])
      if (url.searchParams.getAll(key).length > 1)
        throw Error("ログイン応答が重複しています。");
    const flow = (await unseal(this.config, "flow", cookie)) as Flow;
    if (
      typeof flow.state !== "string" ||
      typeof flow.nonce !== "string" ||
      typeof flow.verifier !== "string"
    )
      throw Error("ログインをやり直してください。");
    const provider = await this.provider();
    const tokens = await oidc.authorizationCodeGrant(provider, url, {
      expectedState: flow.state,
      expectedNonce: flow.nonce,
      pkceCodeVerifier: flow.verifier,
      idTokenExpected: true,
      maxAge,
    });
    const claims = tokens.claims();
    if (
      !claims ||
      typeof claims.sub !== "string" ||
      claims.sub.length > 128 ||
      !claims.sub ||
      !Number.isSafeInteger(claims.auth_time) ||
      Number(claims.auth_time) > Date.now() / 1000 + 30
    )
      throw Error("本人確認の日時を確認できません。");
    const user = await oidc.fetchUserInfo(
      provider,
      tokens.access_token,
      claims.sub,
    );
    if (claims.role !== "authenticated" || typeof tokens.id_token !== "string")
      throw Error("認証の権限を確認できません。");
    verifiedMilqaAccess(
      claims.milqa,
      this.config.clientId,
      Number(claims.auth_time),
    );
    const identity = identityFromUser(
      user,
      claims.sub,
      Number(claims.auth_time),
      this.config.clientId,
    );
    // Authentication alone grants no company/admin/employee access. Ignore Signal roles.
    const ttl = Math.floor(
      Math.min(
        sessionAge,
        Number(claims.auth_time) + sessionAge - Date.now() / 1000,
        Number(tokens.expires_in) || sessionAge,
        claims.exp - Date.now() / 1000,
      ),
    );
    if (ttl <= 0) throw Error("ログインの期限が切れています。");
    const session: IdentitySession = {
      identity: {
        subject: identity.subject,
        authTime: identity.authTime,
        mfaVerified: true,
      },
      accessToken: tokens.access_token,
      idToken: tokens.id_token!,
    };
    return {
      identity,
      ttl,
      cookie: await seal(this.config, "identity", session, ttl),
    };
  }
  async read(cookie: string): Promise<Identity> {
    return (await this.databaseSession(cookie)).identity;
  }
  async databaseSession(
    cookie: string,
  ): Promise<{ identity: Identity; token: string }> {
    const s = (await unseal(
      this.config,
      "identity",
      cookie,
    )) as IdentitySession;
    if (
      !s.identity ||
      typeof s.identity.subject !== "string" ||
      typeof s.accessToken !== "string" ||
      typeof s.idToken !== "string" ||
      s.identity.mfaVerified !== true
    )
      throw Error("ログインをやり直してください。");
    const user = await oidc.fetchUserInfo(
      await this.provider(),
      s.accessToken,
      s.identity.subject,
    );
    return {
      identity: identityFromUser(
        user,
        s.identity.subject,
        s.identity.authTime,
        this.config.clientId,
      ),
      token: s.idToken,
    };
  }
  async revoke(cookie: string) {
    const s = (await unseal(
      this.config,
      "identity",
      cookie,
    )) as IdentitySession;
    await oidc.tokenRevocation(await this.provider(), s.accessToken, {
      token_type_hint: "access_token",
    });
  }
}
function identityFromUser(
  user: oidc.UserInfoResponse,
  subject: string,
  authTime: number,
  clientId: string,
): Identity {
  if (
    user.sub !== subject ||
    user.role !== "authenticated" ||
    user.email_verified !== true ||
    typeof user.email !== "string" ||
    user.email.length > 254 ||
    !user.email.includes("@")
  )
    throw Error("アカウントを確認できません。");
  return {
    subject,
    name: typeof user.name === "string" ? user.name.slice(0, 120) : "",
    email: user.email,
    authTime,
    mfaVerified: true,
    companies: verifiedMilqaAccess(user.milqa, clientId, authTime),
  };
}
