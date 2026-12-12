import { NextRequest } from "next/server";
import { z } from "zod";
import { session, body, json, failure } from "../../../../lib/preparation/auth";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import { readAttachment } from "../../../../lib/preparation/files";
import { importQuestions, previewXlsx } from "../../../../lib/preparation/xlsx";
import {
  workbookSchema,
  workspaceSchemas,
} from "../../../../lib/preparation/workspace";
export const runtime = "nodejs";
export const maxDuration = 120;
const input = z.discriminatedUnion("action", [
  z
    .object({ action: z.literal("preview"), fileId: z.string().uuid() })
    .strict(),
  z
    .object({
      action: z.literal("import"),
      mapping: workbookSchema,
      revision: z.number().int().min(0),
    })
    .strict(),
]);
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true),
      p = input.parse(await body(req, 4000)),
      repo = new PreparationRepository(s.token),
      id = p.action === "preview" ? p.fileId : p.mapping.fileId,
      { buffer } = await readAttachment(repo, id, "questionnaire");
    if (p.action === "preview") return json(await previewXlsx(buffer));
    const entries = await importQuestions(buffer, p.mapping);
    return json(
      await repo.call("milqa_workspace_save", {
        p_section: "questionnaire",
        p_data: workspaceSchemas.questionnaire.parse({
          entries,
          workbook: p.mapping,
        }),
        p_revision: p.revision,
      }),
    );
  } catch (error) {
    return failure(error);
  }
}
