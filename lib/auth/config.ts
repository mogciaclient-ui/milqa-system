export type AuthEnv = Record<string, string | undefined>;
export type AuthConfig = {
  origin: string;
  issuer: string;
  clientId: string;
  clientSecret?: string;
  secret: Uint8Array;
  secure: boolean;
  callback: string;
};
export function authConfig(env: AuthEnv): AuthConfig {
  if (env.MILQA_KAGIMO_ENABLED !== "1")
    throw Error("kagimo.との接続を準備しています。");
  const origin = new URL(env.MILQA_APP_ORIGIN || "http://localhost:3000");
  if (
    origin.username ||
    origin.password ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    (origin.protocol !== "https:" &&
      !(
        env.NODE_ENV !== "production" &&
        origin.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
      ))
  )
    throw Error("milqa.の公開URLを確認してください。");
  const issuer = env.MILQA_KAGIMO_ISSUER || "https://www.kagimo.app";
  if (issuer !== "https://www.kagimo.app")
    throw Error("kagimo.の発行元URLを確認してください。");
  const clientId = env.MILQA_KAGIMO_CLIENT_ID || "milqa";
  if (!/^milqa(?:-[a-z0-9-]{1,40})?$/.test(clientId))
    throw Error("milqa.専用のクライアントIDを設定してください。");
  const raw = env.MILQA_AUTH_COOKIE_KEY || "";
  const secret = Buffer.from(raw, "base64url");
  if (secret.length !== 32 || secret.toString("base64url") !== raw)
    throw Error("ログイン連携用の暗号化キーを設定してください。");
  return {
    origin: origin.origin,
    issuer,
    clientId,
    clientSecret: env.MILQA_KAGIMO_CLIENT_SECRET || undefined,
    secret,
    secure: origin.protocol === "https:",
    callback: origin.origin + "/api/auth/callback",
  };
}
export function authStatus(env: AuthEnv) {
  try {
    authConfig(env);
    return { enabled: true, reason: "" };
  } catch (e) {
    return {
      enabled: false,
      reason:
        e instanceof Error ? e.message : "ログイン設定を確認してください。",
    };
  }
}
export function requestMatches(
  url: URL,
  host: string | null,
  origin: string | null,
  config: AuthConfig,
  post = false,
) {
  const expected = new URL(config.origin);
  // Cloud Run terminates TLS before forwarding to Node. Its internal URL/port
  // is not the public origin. Trust only the explicitly configured Host, and
  // require an exact Origin on mutations; never trust arbitrary forwarded hosts.
  if (process.env.K_SERVICE) {
    return host === expected.host && (!post || origin === config.origin);
  }
  return (
    (url.hostname === expected.hostname ||
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) &&
    url.protocol === expected.protocol &&
    url.port === expected.port &&
    host === expected.host &&
    (!post || origin === config.origin)
  );
}
export function cookieName(config: AuthConfig, type: "flow" | "identity") {
  return `${config.secure ? "__Host-" : ""}milqa_${type}`;
}
export function cookieOptions(config: AuthConfig, maxAge: number) {
  return {
    httpOnly: true,
    secure: config.secure,
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}
