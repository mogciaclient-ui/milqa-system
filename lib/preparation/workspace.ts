import { z } from "zod";
import { scopeQuestionIds, scopeUnits } from "./scope";
import { registrationSchema } from "./registration";
export const sectionNames = [
  "scope",
  "evidence",
  "schedule",
  "training",
  "questionnaire",
  "declaration",
  "regulations",
  "registration",
] as const;
export const sectionName = z.enum(sectionNames);
const title = z.string().trim().min(1).max(120);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (s) =>
      Number.isFinite(Date.parse(s)) &&
      new Date(s).toISOString().slice(0, 10) === s,
  );
export const regulationResult = z
  .object({
    itemId: z.string().min(1).max(60),
    status: z.enum(["covered", "partial", "missing"]),
    quote: z.string().max(4000),
    reason: z.string().min(1).max(3000),
    suggestion: z.string().max(4000),
  })
  .strict();
export const workbookSchema = z
  .object({
    fileId: z.string().uuid(),
    sheet: z.string().min(1).max(100),
    questionColumn: z.string().regex(/^[A-Z]{1,3}$/),
    answerColumn: z.string().regex(/^[A-Z]{1,3}$/),
    startRow: z.number().int().min(1).max(1048576),
    endRow: z.number().int().min(1).max(1048576),
  })
  .strict();
export const evidenceEntry = z
  .object({
    name: title,
    item: z.string().max(60),
    date: z.string().datetime({ offset: true }),
    fileId: z.string().uuid().optional(),
  })
  .strict();
export const questionEntry = z
  .object({
    question: z.string().trim().min(1).max(2000),
    answer: z.string().max(4000),
    row: z.number().int().min(1).max(1048576).optional(),
    approved: z.boolean().optional(),
    basis: z.array(z.string().min(1).max(60)).max(20).optional(),
  })
  .strict();
export type EvidenceEntry = z.infer<typeof evidenceEntry>;
export type QuestionEntry = z.infer<typeof questionEntry>;
export type WorkbookSource = z.infer<typeof workbookSchema>;
/** 適用範囲（はじめに）の答え。公式の質問番号ごとの文章 */
export const scopeSchema = z
  .object({
    unit: z.enum(scopeUnits).optional(),
    answers: z
      .object(
        Object.fromEntries(
          scopeQuestionIds.map((id) => [id, z.string().max(4000).optional()]),
        ) as Record<
          (typeof scopeQuestionIds)[number],
          z.ZodOptional<z.ZodString>
        >,
      )
      .strict(),
  })
  .strict();
export type ScopeData = z.infer<typeof scopeSchema>;
export const workspaceSchemas = {
  scope: scopeSchema,
  evidence: z.object({ entries: z.array(evidenceEntry).max(200) }).strict(),
  schedule: z
    .object({
      entries: z
        .array(z.object({ title, date: isoDate, done: z.boolean() }).strict())
        .max(200),
    })
    .strict(),
  training: z
    .object({
      entries: z
        .array(
          z
            .object({
              title,
              person: z.string().trim().min(1).max(80),
              done: z.boolean(),
            })
            .strict(),
        )
        .max(200),
    })
    .strict(),
  questionnaire: z
    .object({
      entries: z.array(questionEntry).max(200),
      workbook: workbookSchema.optional(),
    })
    .strict(),
  declaration: z
    .object({ checks: z.array(z.string().regex(/^[12]-[0-4]$/)).max(10) })
    .strict(),
  regulations: z
    .object({
      text: z.string().max(20000),
      results: z.array(regulationResult).max(184),
    })
    .strict(),
  registration: registrationSchema,
};
export type SectionName = z.infer<typeof sectionName>;
export type WorkspaceSection = {
  revision: number;
  data: unknown;
  expiresAt: string | null;
};
export type WorkspaceState = Partial<Record<SectionName, WorkspaceSection>>;
export function validateSection(name: SectionName, data: unknown) {
  return workspaceSchemas[name].parse(data);
}
