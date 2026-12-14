import { z } from "zod";
export const answerStatus = z.enum([
  "done",
  "partial",
  "todo",
  "unknown",
  "na",
]);
export type AnswerStatus = z.infer<typeof answerStatus>;
/** ★1・★2（SECURITY ACTION 自社診断）の言い方。公式に「一部実施」がある。 */
export const labels: Record<AnswerStatus, string> = {
  done: "できている",
  partial: "一部できている",
  todo: "できていない",
  unknown: "わからない",
  na: "うちは関係ない",
};
/** ★3・★4の言い方。公式（SCS-410）の 適合／不適合／対象外 に対応する。「一部」はない。 */
export const starThreeLabels: Record<AnswerStatus, string> = {
  done: "できている",
  partial: "一部できている",
  todo: "まだ",
  unknown: "わからない",
  na: "うちは関係ない",
};
export const officialLabels: Partial<Record<AnswerStatus, string>> = {
  done: "適合",
  todo: "不適合",
  na: "対象外",
};
/** その基準で選べる回答。★3・★4は公式の形、★1・★2は今までどおり。 */
export function statusesFor(level: number | undefined): AnswerStatus[] {
  return (level || 0) >= 3
    ? ["done", "todo", "na", "unknown"]
    : ["done", "partial", "todo", "unknown"];
}
export function statusLabel(status: AnswerStatus, level: number | undefined) {
  return ((level || 0) >= 3 ? starThreeLabels : labels)[status];
}
/** アセスメントシートの回答欄。質問事項ごとの答えと、点検の頻度・直近日、対象外の理由。 */
export const answerDetails = z
  .object({
    texts: z.array(z.string().max(2000)).max(4).optional(),
    frequency: z.string().max(100).optional(),
    lastDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    reason: z.string().max(1000).optional(),
  })
  .strict();
export type AnswerDetails = z.infer<typeof answerDetails>;
export type ChecklistItem = {
  id: string;
  level: number;
  category: string;
  title: string;
  description: string;
};
export type Answer = {
  itemId: string;
  status: AnswerStatus;
  /** DB変更（20261213120000_answer_fields）前のデータには無い */
  details?: AnswerDetails;
  /** 自動で付いたメモ（例：前は「一部できている」だった） */
  note?: string | null;
  updatedAt: string;
};
export type DocumentJob = {
  id: string;
  kind: DocumentKind;
  status: "creating" | "ready" | "failed" | "deleting" | "deleted";
  createdAt: string;
  expiresAt: string;
  deletedAt: string | null;
};
export type Preparation = {
  assessmentId: string;
  target: number | null;
  revision: number;
  canEdit: boolean;
  items: ChecklistItem[];
  answers: Answer[];
  documents: DocumentJob[];
};
/** ★1〜★4どれでも使う、もとからある3種類 */
export const generalDocumentKinds = [
  "policy",
  "procedure",
  "consultation",
] as const;
/** ★3の「必要な書類」ごとの下書き（papers.ts の key と同じ） */
export const paperDocumentKinds = [
  "roles",
  "contacts",
  "confidentiality",
  "partners",
  "devices",
  "cloud",
  "information",
  "access",
  "password",
  "training",
  "backup",
  "network",
  "incident",
  // ★4だけで要る書類
  "plan",
  "netmap",
  "remote",
  "vuln",
  "serverroom",
  "media",
  "crypto",
  "logs",
] as const;
export const documentKinds = [
  ...generalDocumentKinds,
  ...paperDocumentKinds,
] as const;
export type DocumentKind = (typeof documentKinds)[number];
export const documentNames: Record<DocumentKind, string> = {
  policy: "情報セキュリティ基本方針",
  procedure: "対策の実施手順書",
  consultation: "専門家への相談用まとめ",
  roles: "体制と役割・責任",
  contacts: "連絡先リスト",
  confidentiality: "守秘義務のルール",
  partners: "取引先・委託先との取り決め",
  devices: "機器・ソフトの管理ルール",
  cloud: "外部サービスの利用ルール",
  information: "情報の管理ルール",
  access: "ID・アクセス権の管理ルール",
  password: "パスワードのルール",
  training: "教育・訓練の記録",
  backup: "バックアップと復旧の手順",
  network: "サーバ・ネットワーク機器のルール",
  incident: "事故（インシデント）対応手順",
  plan: "対策推進計画と役員の指示の記録",
  netmap: "ネットワーク図",
  remote: "リモートワークのルール",
  vuln: "脆弱性管理の手順",
  serverroom: "サーバ室の管理ルール",
  media: "持込み・持出しのルール",
  crypto: "暗号化のルール",
  logs: "ログ管理のルール",
};
export const documentFields = z
  .object({
    contact: z.string().trim().max(80),
    business: z.string().trim().max(500),
    practices: z.string().trim().max(2000),
  })
  .strict();
export const draftSchema = z
  .object({
    title: z.string().min(1).max(120),
    sections: z
      .array(
        z
          .object({
            heading: z.string().min(1).max(120),
            text: z.string().min(1).max(5000),
          })
          .strict(),
      )
      .min(1)
      .max(12),
  })
  .strict();
export type Draft = z.infer<typeof draftSchema>;
export const retentionMs = 7 * 24 * 60 * 60 * 1000;
export function isAvailable(
  job: Pick<DocumentJob, "status" | "expiresAt">,
  now = Date.now(),
) {
  return (
    job.status === "ready" &&
    Number.isFinite(Date.parse(job.expiresAt)) &&
    Date.parse(job.expiresAt) > now
  );
}
export function summarize(items: ChecklistItem[], answers: Answer[]) {
  const byId = new Map(answers.map((a) => [a.itemId, a.status]));
  return items.reduce(
    (count, item) => {
      const status = byId.get(item.id);
      count[status || "unanswered"]++;
      return count;
    },
    { done: 0, partial: 0, todo: 0, unknown: 0, na: 0, unanswered: 0 },
  );
}
