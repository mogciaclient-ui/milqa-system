import { NextRequest, NextResponse } from "next/server";
import { session, failure } from "../../../../lib/preparation/auth";
import { authHeaders } from "../../../../lib/auth/routes";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import { fileDisposition } from "../../../../lib/preparation/files";
import {
  buildAssessmentSheet,
  readAssessmentTemplate,
} from "../../../../lib/preparation/assessment";
import {
  workspaceSchemas,
  type WorkspaceState,
} from "../../../../lib/preparation/workspace";
import type { Preparation } from "../../../../lib/preparation/model";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** 公式アセスメントシート（★3・★4）に回答を書き込んだExcelを返す */
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true),
      repo = new PreparationRepository(s.token);
    const [preparation, state] = await Promise.all([
      repo.read() as Promise<Preparation>,
      repo.call<WorkspaceState>("milqa_workspace_read"),
    ]);
    const scope = state.scope
      ? workspaceSchemas.scope.parse(state.scope.data)
      : undefined;
    const { buffer } = await buildAssessmentSheet({
      template: await readAssessmentTemplate(),
      companyName: s.identity.companies[0]?.name || "",
      preparation,
      scope,
    });
    const today = new Date()
      .toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" })
      .replaceAll("-", "");
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        ...authHeaders,
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": fileDisposition(
          `アセスメントシート_★${preparation.target}_${today}.xlsx`,
        ),
      },
    });
  } catch (error) {
    return failure(error);
  }
}
