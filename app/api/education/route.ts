import { NextRequest } from "next/server";
import { session, json, failure, body } from "../../../lib/preparation/auth";
import { PreparationRepository } from "../../../lib/preparation/repository";
import {
  educationInput,
  type EducationState,
} from "../../../lib/education/model";
import { inviteEmployee } from "../../../lib/education/invitations";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function configured() {
  return process.env.MILQA_EDUCATION_DELIVERY_ENABLED === "1";
}
export async function GET(req: NextRequest) {
  try {
    const s = await session(req, false, true);
    const state = await new PreparationRepository(s.token).call<EducationState>(
      "milqa_education",
      { p_action: "read" },
    );
    return json({ ...state, deliveryConfigured: configured() });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    const s = await session(req, true, true),
      p = educationInput.parse(await body(req, 16000)),
      repo = new PreparationRepository(s.token);
    if (
      (p.action === "campaign" ||
        p.action === "operator_campaign" ||
        (p.action === "settings" && p.data.automatic)) &&
      !configured()
    )
      return json({ error: "Resendの送信設定が完了していません。" }, 503);
    if (p.action === "invite") {
      const current = await repo.call<EducationState>("milqa_education", {
        p_action: "read",
      });
      const person = current.manager
        ? current.people.find((v) => v.id === p.data.id && v.active)
        : undefined;
      if (!person)
        return json({ error: "この社員を招待する権限がありません。" }, 403);
      await inviteEmployee(s.token, person.name, person.email);
      return json({ ...current, deliveryConfigured: configured() });
    }
    const state = await repo.call<EducationState>("milqa_education", {
      p_action: p.action,
      p_data: p.data,
    });
    if (p.action === "person")
      await inviteEmployee(s.token, p.data.name, p.data.email);
    return json({ ...state, deliveryConfigured: configured() });
  } catch (e) {
    return failure(e);
  }
}
