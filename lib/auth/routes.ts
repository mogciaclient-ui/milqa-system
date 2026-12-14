import {popupResult} from "./native-login";
import { localRequest, localIdentity } from './local-development';
import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import {
  authConfig,
  authStatus,
  cookieName,
  cookieOptions,
  requestMatches,
  type AuthConfig,
} from "./config";
import { KagimoClient, type Identity } from "./oidc";
export const authHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};
function audit(action: string, identity?: Identity) {
  console.info(
    JSON.stringify({
      event: "milqa.auth",
      action,
      at: new Date().toISOString(),
      ...(identity
        ? {
            subjectHash: createHash("sha256")
              .update(identity.subject)
              .digest("hex"),
          }
        : {}),
    }),
  );
}
function redirect(path: string, c: AuthConfig) {
  return NextResponse.redirect(new URL(path, c.origin), {
    status: 303,
    headers: authHeaders,
  });
}
export async function login(req: NextRequest) {
  let c: AuthConfig;
  try {
    c = authConfig(process.env);
  } catch {
    return NextResponse.json(
      { error: "ログイン連携の設定が未完了です。" },
      { status: 503, headers: authHeaders },
    );
  }
  if (
    !requestMatches(
      req.nextUrl,
      req.headers.get("host"),
      req.headers.get("origin"),
      c,
      true,
    )
  )
    return NextResponse.json(
      { error: "送信元を確認してください。" },
      { status: 403, headers: authHeaders },
    );
  try {
    const start = await new KagimoClient(c).begin();
    const response = NextResponse.redirect(start.url, {
      status: 303,
      headers: authHeaders,
    });
    response.cookies.set(
      cookieName(c, "flow"),
      start.cookie,
      cookieOptions(c, 600),
    );
    audit("login_started");
    return response;
  } catch {
    audit("login_unavailable");
    return redirect("/?login=unavailable", c);
  }
}
export async function callback(req: NextRequest) {
  let c: AuthConfig;
  try {
    c = authConfig(process.env);
  } catch {
    return NextResponse.json(
      { error: "ログイン連携の設定が未完了です。" },
      { status: 503, headers: authHeaders },
    );
  }
  if (!requestMatches(req.nextUrl, req.headers.get("host"), null, c))
    return NextResponse.json(
      { error: "戻り先を確認してください。" },
      { status: 403, headers: authHeaders },
    );
  let response: NextResponse;
  const popupName=`${c.secure?"__Host-":""}milqa_popup`;
  const popupState=req.nextUrl.searchParams.get("state");
  const isPopup=Boolean(popupState&&req.cookies.get(popupName)?.value===popupState);
  try {
    const flow = req.cookies.get(cookieName(c, "flow"))?.value;
    if (!flow) throw Error("missing_flow");
    // Use the configured callback origin, never forwarding headers or arbitrary returnTo.
    const url = new URL(c.callback);
    url.search = req.nextUrl.search;
    const result = await new KagimoClient(c).finish(url, flow);
    response = isPopup?await popupNext(c.origin,popupState!,true):redirect("/workspace", c);
    response.cookies.set(
      cookieName(c, "identity"),
      result.cookie,
      cookieOptions(c, result.ttl),
    );
    audit("identity_verified", result.identity);
  } catch {
    audit("login_rejected");
    response = isPopup?await popupNext(c.origin,popupState!,false):redirect("/?login=failed", c);
  }
  if(isPopup)response.cookies.set(popupName,"",cookieOptions(c,0));
  response.cookies.set(cookieName(c, "flow"), "", cookieOptions(c, 0));
  return response;
}
export async function session(req: NextRequest) {
  if (localRequest(req)) return NextResponse.json({enabled:true, authenticated:true, development:true, identity:localIdentity()}, {headers:authHeaders});
  const status = authStatus(process.env);
  if (!status.enabled)
    return NextResponse.json(
      { ...status, authenticated: false },
      { headers: authHeaders },
    );
  const c = authConfig(process.env);
  if (!requestMatches(req.nextUrl, req.headers.get("host"), null, c))
    return NextResponse.json(
      {
        enabled: true,
        authenticated: false,
        error: "設定したURLで開いてください。",
      },
      { status: 403, headers: authHeaders },
    );
  const cookie = req.cookies.get(cookieName(c, "identity"))?.value;
  if (!cookie)
    return NextResponse.json(
      { ...status, authenticated: false },
      { headers: authHeaders },
    );
  try {
    const identity = await new KagimoClient(c).read(cookie);
    return NextResponse.json(
      { ...status, authenticated: true, identity, expiresAt: (identity.authTime + 3600) * 1000 },
      { headers: authHeaders },
    );
  } catch {
    const response = NextResponse.json(
      {
        ...status,
        authenticated: false,
        error: "ログインの期限が切れたか、アカウントを確認できませんでした。",
      },
      { status: 401, headers: authHeaders },
    );
    response.cookies.set(cookieName(c, "identity"), "", cookieOptions(c, 0));
    return response;
  }
}
export async function logout(req: NextRequest) {
  let c: AuthConfig;
  try {
    c = authConfig(process.env);
  } catch {
    return NextResponse.json(
      { error: "ログイン設定を確認してください。" },
      { status: 503, headers: authHeaders },
    );
  }
  if (
    !requestMatches(
      req.nextUrl,
      req.headers.get("host"),
      req.headers.get("origin"),
      c,
      true,
    )
  )
    return NextResponse.json(
      { error: "送信元を確認してください。" },
      { status: 403, headers: authHeaders },
    );
  const cookie = req.cookies.get(cookieName(c, "identity"))?.value;
  let revoked = true;
  if (cookie)
    try {
      await new KagimoClient(c).revoke(cookie);
    } catch {
      revoked = false;
    }
  const response = redirect(
    revoked ? "/?login=signedout" : "/?login=signedout_local",
    c,
  );
  for (const type of ["identity", "flow"] as const)
    response.cookies.set(cookieName(c, type), "", cookieOptions(c, 0));
  audit(revoked ? "logout" : "local_logout_revocation_unconfirmed");
  return response;
}

async function popupNext(origin:string,state:string,ok:boolean){const reply=popupResult(origin,state,ok,ok?"/workspace":"/");return new NextResponse(await reply.text(),{headers:reply.headers});}
