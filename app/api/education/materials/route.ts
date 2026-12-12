import { NextRequest } from "next/server";
import { z } from "zod";
import { session, json, failure, body } from "../../../../lib/preparation/auth";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import { AppError } from "../../../../lib/preparation/errors";
import { educationMaterials } from "../../../../lib/education/materials";
export const runtime = "nodejs";
export const maxDuration = 180;
const pending = new Set<string>();
export async function POST(req: NextRequest) {
  let key: string | undefined;
  let acquired = false;
  try {
    const s = await session(req, true, true),
      repo = new PreparationRepository(s.token),
      ctx = await repo.call<{ operator: boolean; memberId: string }>(
        "milqa_education",
        { p_action: "identity" },
      );
    if (!ctx.operator)
      throw new AppError(403, "運営管理者だけが教材を作成できます。");
    const p = z
      .object({ topic: z.string().trim().min(1).max(500) })
      .strict()
      .parse(await body(req, 2000));
    key = ctx.memberId;
    if (pending.has(key))
      throw new AppError(429, "教材を作成しています。完了までお待ちください。");
    pending.add(key);
    acquired = true;
    return json(await educationMaterials(p.topic, req.signal));
  } catch (e) {
    return failure(e);
  } finally {
    if (key && acquired) pending.delete(key);
  }
}
