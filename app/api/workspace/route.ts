import { NextRequest } from "next/server";
import { z } from "zod";
import { session, body, json, failure } from "../../../lib/preparation/auth";
import { PreparationRepository } from "../../../lib/preparation/repository";
import {
  sectionName,
  validateSection,
} from "../../../lib/preparation/workspace";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  try {
    const s = await session(req);
    return json(
      await new PreparationRepository(s.token).call("milqa_workspace_read"),
    );
  } catch (error) {
    return failure(error);
  }
}
const input = z
  .object({
    section: sectionName,
    data: z.unknown(),
    revision: z.number().int().min(0),
  })
  .strict();
export async function PUT(req: NextRequest) {
  try {
    const s = await session(req, true),
      p = input.parse(await body(req, 1000000));
    const data = validateSection(p.section, p.data);
    return json(
      await new PreparationRepository(s.token).call("milqa_workspace_save", {
        p_section: p.section,
        p_data: data,
        p_revision: p.revision,
      }),
    );
  } catch (error) {
    return failure(error);
  }
}
export async function DELETE(req: NextRequest) {
  try {
    const s = await session(req, true),
      p = z
        .object({ section: sectionName, revision: z.number().int().min(1) })
        .strict()
        .parse(await body(req, 2000));
    return json(
      await new PreparationRepository(s.token).call("milqa_workspace_delete", {
        p_section: p.section,
        p_revision: p.revision,
      }),
    );
  } catch (error) {
    return failure(error);
  }
}
