import { NextRequest, NextResponse } from "next/server";
import { authConfig, cookieName, requestMatches } from "../auth/config";
import { KagimoClient } from "../auth/oidc";
import { authHeaders } from "../auth/routes";
import { AppError } from "./errors";
import { PreparationRepository } from "./repository";
import { ZodError } from "zod";
import { localRequest, localIdentity, localToken } from '../auth/local-development';
export async function session(
  req: NextRequest,
  write = false,
  education = false,
) {
  if (localRequest(req, write)) return {identity:localIdentity(), token:localToken};
  const config = authConfig(process.env);
  if (
    !requestMatches(
      req.nextUrl,
      req.headers.get("host"),
      req.headers.get("origin"),
      config,
      write,
    )
  )
    throw new AppError(403, "設定したmilqa.のURLから操作してください。");
  const cookie = req.cookies.get(cookieName(config, "identity"))?.value;
  if (!cookie) throw new AppError(401, "ログインしてください。");
  let current;
  try {
    current = await new KagimoClient(config).databaseSession(cookie);
  } catch {
    throw new AppError(
      401,
      "ログインの期限が切れました。もう一度本人確認してください。",
    );
  }
  if (current.identity.companies.length !== 1)
    throw new AppError(403, "アカウントの所属会社を確認してください。");
  const context = await new PreparationRepository(current.token).call<{
    blocked: boolean;
  }>("milqa_education", { p_action: "identity" });
  if (context.blocked && !education)
    throw new AppError(
      423,
      "社長・担当者への報告確認待ちです。研修ページで案内を確認してください。",
    );
  return current;
}
export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: authHeaders });
}
export function failure(error: unknown) {
  if (error instanceof AppError)
    return json({ error: error.message }, error.status);
  if (error instanceof ZodError || error instanceof SyntaxError)
    return json({ error: "入力内容を確認してください。" }, 400);
  return json(
    { error: "処理できませんでした。時間をおいて再度お試しください。" },
    503,
  );
}
export async function body(req: NextRequest, limit = 80000): Promise<unknown> {
  if (Number(req.headers.get("content-length")) > limit)
    throw new AppError(413, "入力が長すぎます。");
  const reader = req.body?.getReader();
  if (!reader) throw new AppError(400, "入力内容を確認してください。");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > limit) {
        await reader.cancel();
        throw new AppError(413, "入力が長すぎます。");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
