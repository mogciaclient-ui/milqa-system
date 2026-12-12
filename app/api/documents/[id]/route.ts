import { NextRequest } from "next/server";
import { z } from "zod";
import { session, body, json, failure } from "../../../../lib/preparation/auth";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import { draftSchema, isAvailable } from "../../../../lib/preparation/model";
import { TemporaryStorage } from "../../../../lib/preparation/storage";
import { renderWord, renderPdf } from "../../../../lib/preparation/documents";
import { AppError } from "../../../../lib/preparation/errors";
import { authHeaders } from "../../../../lib/auth/routes";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function GET(req: NextRequest, ctx: Context) {
  try {
    const s = await session(req),
      id = z
        .string()
        .uuid()
        .parse((await ctx.params).id),
      repo = new PreparationRepository(s.token),
      job = await repo.document(id);
    if (!isAvailable(job))
      throw new AppError(
        410,
        "文書を取得できません。有効期限と作成状態を確認してください。",
      );
    const storage = new TemporaryStorage();
    const draft = draftSchema.parse(
      JSON.parse(
        (await storage.read(job.companyId, id, "draft.json")).toString("utf8"),
      ),
    );
    const format = req.nextUrl.searchParams.get("format");
    if (!format) return json({ job, draft });
    if (format !== "docx" && format !== "pdf")
      throw new AppError(400, "出力形式を確認してください。");
    const data =
      format === "docx" ? await renderWord(draft) : await renderPdf(draft);
    return new Response(new Uint8Array(data), {
      headers: {
        ...authHeaders,
        "Content-Type":
          format === "docx"
            ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            : "application/pdf",
        "Content-Disposition": `attachment; filename="milqa-document.${format}"; filename*=UTF-8''${encodeURIComponent(draft.title)}.${format}`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
export async function PUT(req: NextRequest, ctx: Context) {
  try {
    const s = await session(req, true),
      id = z
        .string()
        .uuid()
        .parse((await ctx.params).id),
      draft = draftSchema.parse(await body(req)),
      repo = new PreparationRepository(s.token),
      job = await repo.document(id);
    if (!isAvailable(job))
      throw new AppError(410, "文書の有効期限が切れています。");
    await new TemporaryStorage().save(
      job.companyId,
      id,
      "draft.json",
      Buffer.from(JSON.stringify(draft)),
      "application/json",
      job.expiresAt,
      true,
    );
    return json({ saved: true });
  } catch (e) {
    return failure(e);
  }
}
export async function DELETE(req: NextRequest, ctx: Context) {
  try {
    const s = await session(req, true),
      id = z
        .string()
        .uuid()
        .parse((await ctx.params).id),
      repo = new PreparationRepository(s.token),
      job = await repo.deleting(id);
    await new TemporaryStorage().delete(job.companyId, id);
    await repo.deleted(id);
    return json({ deleted: true });
  } catch (e) {
    return failure(e);
  }
}
