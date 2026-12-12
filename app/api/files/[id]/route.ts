import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { session, json, failure } from "../../../../lib/preparation/auth";
import { authHeaders } from "../../../../lib/auth/routes";
import { PreparationRepository } from "../../../../lib/preparation/repository";
import {
  readAttachment,
  fileDisposition,
  type WorkspaceFile,
} from "../../../../lib/preparation/files";
import { TemporaryStorage } from "../../../../lib/preparation/storage";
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
      { meta, buffer } = await readAttachment(
        new PreparationRepository(s.token),
        id,
      );
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        ...authHeaders,
        "Content-Type": meta.mime,
        "Content-Disposition": fileDisposition(meta.name),
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return failure(error);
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
      meta = await repo.call<WorkspaceFile>("milqa_file_delete", { p_id: id });
    await new TemporaryStorage().delete(meta.companyId, id);
    return json(await repo.call("milqa_file_forget", { p_id: id }));
  } catch (error) {
    return failure(error);
  }
}
