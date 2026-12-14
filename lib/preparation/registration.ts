import { z } from "zod";

/**
 * ★3・★4の宣言・登録の記録（SCS-410 3.3「アセスメントシート記入後のエビデンス保持」）。
 * PDF本体は会社で保管する。milqa.には照合に必要なハッシュ値と日付・氏名だけを残す。
 */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s &&
      s >= "2000-01-01" &&
      s <= "2099-12-31",
  );
const person = z.string().trim().min(1).max(80);

export const registrationRecord = z
  .object({
    target: z.union([z.literal(3), z.literal(4)]),
    /** ★3確認責任者（★4は評価機関） */
    reviewer: person,
    reviewerOrg: z.string().trim().max(120).optional(),
    reviewedOn: isoDate,
    declarerTitle: person,
    declarer: person,
    declaredOn: isoDate,
    /** 制度運営機関の登録日。登録の通知が来てから入れる */
    registeredOn: isoDate.optional(),
    /** 署名済みアセスメントシート全体のPDFのSHA-256（小文字16進64桁） */
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    fileName: z.string().trim().max(200).optional(),
  })
  .strict();
export type RegistrationRecord = z.infer<typeof registrationRecord>;

export const registrationSchema = z
  .object({ records: z.array(registrationRecord).max(20) })
  .strict();

/** 有効期間（SCS-620 表1）：★3は1年、★4は3年 */
export const validYears: Record<3 | 4, number> = { 3: 1, 4: 3 };

function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function addYears(day: string, years: number) {
  const [y, m, d] = day.split("-").map(Number);
  const next = new Date(Date.UTC(y + years, m - 1, d));
  // 2/29 の翌年などは月末にそろえる
  if (next.getUTCMonth() !== m - 1) next.setUTCDate(0);
  return next.toISOString().slice(0, 10);
}

/** 有効期限の目安（登録日から有効期間）。登録日がなければ出さない */
export function expiryOf(r: RegistrationRecord) {
  return r.registeredOn
    ? addYears(r.registeredOn, validYears[r.target])
    : undefined;
}

/**
 * 次に手続が必要になる日の目安。
 * ★3：有効期限（1年）。そのときに★3確認責任者の確認を受けて更新する。
 * ★4：登録日から1年後・2年後の自己評価結果の提出（前後3か月以内）と、3年後の有効期限。
 *     today 以降で一番近いもの（全部過ぎていれば有効期限）。
 */
export function nextDueOf(r: RegistrationRecord, today?: string) {
  if (!r.registeredOn) return undefined;
  if (r.target === 3) return expiryOf(r);
  const dues = [1, 2, 3].map((n) => addYears(r.registeredOn!, n));
  return (today && dues.find((d) => d >= today)) || dues[0];
}

/** 準備を始める目安：次の手続の2か月前（60日前） */
export function renewalStartOf(r: RegistrationRecord, today?: string) {
  const due = nextDueOf(r, today);
  return due ? addDays(due, -60) : undefined;
}

/** 一番新しい記録（宣言日の新しい順） */
export function latestRecord(records: RegistrationRecord[]) {
  return [...records].sort((a, b) =>
    b.declaredOn.localeCompare(a.declaredOn),
  )[0];
}

export function normalizeHash(text: string) {
  return text.trim().toLowerCase().replace(/\s+/g, "");
}
