import { NextRequest } from "next/server";
import { z } from "zod";
import { session, body, json, failure } from "../../../../lib/preparation/auth";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import {
  workspaceSchemas,
  type WorkspaceState,
} from "../../../../lib/preparation/workspace";
import { draftQuestionAnswer } from "../../../../lib/preparation/questionnaire";
import { AppError } from "../../../../lib/preparation/errors";
export const runtime = "nodejs";
export const maxDuration = 120;
const pending = new Set<string>();
export async function POST(req: NextRequest) {
  let key: string | undefined;
  let acquired = false;
  try {
    const s = await session(req, true),
      p = z
        .object({
          index: z.number().int().min(0).max(199),
          revision: z.number().int().min(1),
        })
        .strict()
        .parse(await body(req, 1000));
    key = s.identity.companies[0].id;
    if (pending.has(key!))
      throw new AppError(429, "前の回答案の作成が終わるまでお待ちください。");
    pending.add(key!);
    acquired = true;
    const repo = new PreparationRepository(s.token),
      [state, preparation] = await Promise.all([
        repo.call<WorkspaceState>("milqa_workspace_read"),
        repo.read(),
      ]);
    if (state.questionnaire?.revision !== p.revision)
      throw new AppError(
        409,
        "調査票が変更されました。保存後に再実行してください。",
      );
    const value = workspaceSchemas.questionnaire.parse(
        state.questionnaire.data,
      ),
      entry = value.entries[p.index];
    if (!entry) throw new AppError(400, "質問を選択してください。");
    const answer = await draftQuestionAnswer(
      entry.question,
      preparation,
      s.identity.companies[0].name,
      req.signal,
    );
    value.entries[p.index] = { ...entry, ...answer, approved: false };
    return json(
      await repo.call("milqa_workspace_save", {
        p_section: "questionnaire",
        p_data: workspaceSchemas.questionnaire.parse(value),
        p_revision: p.revision,
      }),
    );
  } catch (error) {
    return failure(error);
  } finally {
    if (key && acquired) pending.delete(key);
  }
}
