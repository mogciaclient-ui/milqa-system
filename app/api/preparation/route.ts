import { NextRequest } from "next/server";
import { z } from "zod";
import { session, body, json, failure } from "../../../lib/preparation/auth";
import { PreparationRepository } from "../../../lib/preparation/repository";
import { answerStatus, answerDetails } from "../../../lib/preparation/model";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const s = await session(req);
    return json(await new PreparationRepository(s.token).read());
  } catch (e) {
    return failure(e);
  }
}
const input = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("target"),
      target: z.number().int().min(1).max(4),
      revision: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      action: z.literal("answer"),
      itemId: z.string().min(1).max(60),
      status: answerStatus.nullable(),
      details: answerDetails.optional(),
      expectedUpdatedAt: z.string().datetime({ offset: true }).nullable(),
    })
    .strict(),
]);
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true),
      p = input.parse(await body(req)),
      repo = new PreparationRepository(s.token);
    return json(
      p.action === "target"
        ? await repo.target(p.target, p.revision)
        : await repo.answer(
            p.itemId,
            p.status,
            p.expectedUpdatedAt,
            p.details || {},
          ),
    );
  } catch (e) {
    return failure(e);
  }
}
