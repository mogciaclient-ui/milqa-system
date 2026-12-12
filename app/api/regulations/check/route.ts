import { NextRequest } from "next/server";
import { z } from "zod";
import { session, body, json, failure } from "../../../../lib/preparation/auth";
import { AppError } from "../../../../lib/preparation/errors";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import {
  workspaceSchemas,
  type WorkspaceState,
} from "../../../../lib/preparation/workspace";
import { checkRegulation } from "../../../../lib/preparation/regulations";
export const runtime = "nodejs";
export const maxDuration = 120;
const locks = new Set<string>();
export async function POST(req: NextRequest) {
  let key: string | undefined;
  let acquired = false;
  try {
    const s = await session(req, true),
      input = z
        .object({
          itemId: z.string().min(1).max(60),
          revision: z.number().int().min(1),
        })
        .strict()
        .parse(await body(req, 2000));
    key = s.identity.companies[0].id;
    if (locks.has(key!))
      throw new AppError(429, "前の照合が終わるまでお待ちください。");
    locks.add(key!);
    acquired = true;
    const repo = new PreparationRepository(s.token);
    const [preparation, state] = await Promise.all([
      repo.read(),
      repo.call<WorkspaceState>("milqa_workspace_read"),
    ]);
    const record = state.regulations;
    if (!record || record.revision !== input.revision)
      throw new AppError(
        409,
        "規程の内容が変わりました。保存してから再度照合してください。",
      );
    const source = workspaceSchemas.regulations.parse(record.data);
    if (!source.text.trim())
      throw new AppError(400, "先に規程の本文を保存してください。");
    const item = preparation.items.find((i) => i.id === input.itemId);
    if (!item)
      throw new AppError(400, "目標の星に含まれる基準を選択してください。");
    const result = await checkRegulation(
      source.text,
      item,
      s.identity.companies[0].name,
      req.signal,
    );
    const data = {
      ...source,
      results: [...source.results.filter((r) => r.itemId !== item.id), result],
    };
    return json(
      await repo.call("milqa_workspace_save", {
        p_section: "regulations",
        p_data: workspaceSchemas.regulations.parse(data),
        p_revision: record.revision,
      }),
    );
  } catch (error) {
    return failure(error);
  } finally {
    if (key && acquired) locks.delete(key);
  }
}
