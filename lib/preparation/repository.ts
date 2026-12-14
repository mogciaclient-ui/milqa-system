import { createClient } from "@supabase/supabase-js";
import { localDevelopment, localToken } from '../auth/local-development';
import { localRPC } from './local-database';
import { cloudConfig } from "../cloud-config";
import { AppError } from "./errors";
import type { Preparation, DocumentJob, DocumentKind } from "./model";
const names = [
  "milqa_education",
  "milqa_file_create",
  "milqa_file_list",
  "milqa_file_get",
  "milqa_file_ready",
  "milqa_file_delete",
  "milqa_file_forget",
  "milqa_workspace_read",
  "milqa_workspace_save",
  "milqa_workspace_delete",
  "milqa_prepare_read",
  "milqa_prepare_target",
  "milqa_prepare_answer",
  "milqa_prepare_document_create",
  "milqa_prepare_document_get",
  "milqa_prepare_document_finish",
  "milqa_prepare_document_delete",
  "milqa_prepare_document_deleted",
] as const;
type Name = (typeof names)[number];
export class PreparationRepository {
  private db?: ReturnType<typeof createClient<any>>;
  private local = false;
  constructor(token: string, env = process.env, fetcher: typeof fetch = fetch) {
    if (token === localToken && localDevelopment(env)) {
      this.local = true;
      return;
    }
    const config = cloudConfig(env);
    this.db = createClient(config.url, config.key, {
      accessToken: async () => token,
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: async (input, init) => {
          const u = new URL(
            typeof input === "string"
              ? input
              : input instanceof URL
                ? input.href
                : input.url,
          );
          if (
            u.origin !== config.url ||
            !names.some((name) => u.pathname === "/rest/v1/rpc/" + name) ||
            u.search ||
            u.hash ||
            u.username ||
            u.password ||
            init?.method !== "POST"
          )
            throw new AppError(503, "接続先を確認できません。");
          return fetcher(input, {
            ...init,
            redirect: "error",
            cache: "no-store",
            signal: AbortSignal.timeout(15000),
          });
        },
      },
    });
  }
  async call<T>(name: Name, params: Record<string, unknown> = {}): Promise<T> {
    if (!names.includes(name)) throw new AppError(403, '許可されていない操作です。');
    const { data, error } = this.local ? await localRPC(name, params) : await this.db!.rpc(name, params);
    if (error) {
      if (error.code === "42501")
        throw new AppError(403, "この操作に必要な権限がありません。");
      if (error.code === "40001")
        throw new AppError(
          409,
          "別の画面で更新されました。最新の状態を読み込んでください。",
        );
      if (error.code === "P0002")
        throw new AppError(410, "文書の有効期限が切れたか、削除されています。");
      if (error.code === "54000")
        throw new AppError(
          429,
          "文書作成が多くなっています。しばらくしてからお試しください。",
        );
      if (["22023", "23514", "23503"].includes(error.code || ''))
        throw new AppError(400, "入力内容を確認してください。");
      throw new AppError(503, "データを読み書きできませんでした。");
    }
    return data as T;
  }
  read() {
    return this.call<Preparation>("milqa_prepare_read");
  }
  target(target: number, revision: number) {
    return this.call<Preparation>("milqa_prepare_target", {
      p_target: target,
      p_revision: revision,
    });
  }
  answer(
    itemId: string,
    status: string | null,
    expectedUpdatedAt: string | null,
    details: Record<string, unknown> = {},
  ) {
    return this.call<Preparation>("milqa_prepare_answer", {
      p_item: itemId,
      p_status: status,
      p_details: details,
      p_expected: expectedUpdatedAt,
    });
  }
  createDocument(id: string, kind: DocumentKind) {
    return this.call<DocumentJob & { companyId: string }>(
      "milqa_prepare_document_create",
      { p_id: id, p_kind: kind },
    );
  }
  document(id: string) {
    return this.call<DocumentJob & { companyId: string }>(
      "milqa_prepare_document_get",
      { p_id: id },
    );
  }
  finish(id: string, success: boolean) {
    return this.call("milqa_prepare_document_finish", {
      p_id: id,
      p_success: success,
    });
  }
  deleting(id: string) {
    return this.call<DocumentJob & { companyId: string }>(
      "milqa_prepare_document_delete",
      { p_id: id },
    );
  }
  deleted(id: string) {
    return this.call("milqa_prepare_document_deleted", { p_id: id });
  }
}
