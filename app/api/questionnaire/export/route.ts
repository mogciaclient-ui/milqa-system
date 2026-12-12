import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { session, body, failure } from "../../../../lib/preparation/auth";
import { authHeaders } from "../../../../lib/auth/routes";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import {
  readAttachment,
  fileDisposition,
} from "../../../../lib/preparation/files";
import { writeAnswers } from "../../../../lib/preparation/xlsx";
import {
  workspaceSchemas,
  type WorkspaceState,
} from "../../../../lib/preparation/workspace";
import { AppError } from "../../../../lib/preparation/errors";
export const runtime = "nodejs";
export const maxDuration = 120;
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true),
      input = z
        .object({ revision: z.number().int().min(1) })
        .strict()
        .parse(await body(req, 1000)),
      repo = new PreparationRepository(s.token),
      state = await repo.call<WorkspaceState>("milqa_workspace_read");
    if (state.questionnaire?.revision !== input.revision)
      throw new AppError(
        409,
        "回答内容が更新されています。保存後にもう一度実行してください。",
      );
    const value = workspaceSchemas.questionnaire.parse(
      state.questionnaire.data,
    );
    if (!value.workbook)
      throw new AppError(
        410,
        "元Excelがないか保存期限が切れています。Excelを取り込み直してください。",
      );
    const { meta, buffer } = await readAttachment(
        repo,
        value.workbook.fileId,
        "questionnaire",
      ),
      output = await writeAnswers(buffer, value.workbook, value.entries);
    return new NextResponse(new Uint8Array(output), {
      headers: {
        ...authHeaders,
        "Content-Type": meta.mime,
        "Content-Disposition": fileDisposition(
          meta.name.replace(/\.xlsx$/i, "_回答済み.xlsx"),
        ),
      },
    });
  } catch (error) {
    return failure(error);
  }
}
