import { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { session, failure, body, json } from "../../../lib/preparation/auth";
import { AppError } from "../../../lib/preparation/errors";
import { aiStatus } from "../../../lib/preparation/ai-config";
import { documentFields, documentKinds } from "../../../lib/preparation/model";
import { PreparationRepository } from "../../../lib/preparation/repository";
import { TemporaryStorage } from "../../../lib/preparation/storage";
import { generateDraft } from "../../../lib/preparation/documents";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 180;
export async function GET(req: NextRequest) {
  try {
    await session(req);
    return json(aiStatus());
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true);
    if (!aiStatus().enabled)
      throw new AppError(503, "AI文書作成は一時停止中です。");
    const input = documentFields
      .extend({ kind: z.enum(documentKinds) })
      .strict()
      .parse(await body(req, 15000));
    const repo = new PreparationRepository(s.token),
      preparation = await repo.read();
    if (!preparation.target)
      throw new AppError(400, "先に目標の星を選んでください。");
    const storage = new TemporaryStorage(),
      id = randomUUID();
    const job = await repo.createDocument(id, input.kind);
    try {
      const draft = await generateDraft(
        preparation,
        input.kind,
        s.identity.companies[0].name,
        input,
        req.signal,
      );
      await storage.save(
        job.companyId,
        id,
        "draft.json",
        Buffer.from(JSON.stringify(draft)),
        "application/json",
        job.expiresAt,
      );
      await repo.finish(id, true);
      return json({ job: await repo.document(id), draft });
    } catch (error) {
      await storage.delete(job.companyId, id).catch(() => {});
      await repo.finish(id, false).catch(() => {});
      throw error;
    }
  } catch (error) {
    return failure(error);
  }
}
