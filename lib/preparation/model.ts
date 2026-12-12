import { z } from "zod";
export const answerStatus = z.enum(["done", "partial", "todo", "unknown"]);
export type AnswerStatus = z.infer<typeof answerStatus>;
export const labels: Record<AnswerStatus, string> = {
  done: "できている",
  partial: "一部できている",
  todo: "できていない",
  unknown: "わからない",
};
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
export const documentKinds = ["policy", "procedure", "consultation"] as const;
export type DocumentKind = (typeof documentKinds)[number];
export const documentNames: Record<DocumentKind, string> = {
  policy: "情報セキュリティ基本方針",
  procedure: "対策の実施手順書",
  consultation: "専門家への相談用まとめ",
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
    { done: 0, partial: 0, todo: 0, unknown: 0, unanswered: 0 },
  );
}
