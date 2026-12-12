import { AppError } from "../preparation/errors";
export async function inviteEmployee(
  token: string,
  name: string,
  email: string,
) {
  let r: Response;
  try {
    r = await fetch("https://www.kagimo.app/api/milqa/invitations", {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ name, email }),
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new AppError(
      503,
      "社員の登録は保存しましたが、kagimoの招待を完了できませんでした。再送してください。",
    );
  }
  if (!r.ok)
    throw new AppError(
      [403, 409].includes(r.status) ? r.status : 503,
      "社員の登録は保存しましたが、本人確認の招待を送れませんでした。kagimoの契約・同社の利用登録・送信設定を確認して再送してください。",
    );
  return { ok: true };
}
