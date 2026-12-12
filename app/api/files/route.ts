import { NextRequest } from "next/server";
import { session, json, failure } from "../../../lib/preparation/auth";
import { PreparationRepository } from "../../../lib/preparation/repository";
import { uploadedForm, saveUpload } from "../../../lib/preparation/files";
import { AppError } from "../../../lib/preparation/errors";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export async function GET(req: NextRequest) {
  try {
    const s = await session(req);
    return json(
      await new PreparationRepository(s.token).call("milqa_file_list"),
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true),
      form = await uploadedForm(req),
      file = form.get("file"),
      kind = form.get("kind");
    if (
      !(file instanceof File) ||
      (kind !== "evidence" && kind !== "questionnaire")
    )
      throw new AppError(400, "ファイルと用途を確認してください。");
    return json(
      await saveUpload(
        s.token,
        file.name,
        kind,
        Buffer.from(await file.arrayBuffer()),
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
