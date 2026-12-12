import { z } from "zod";
const id = z.string().uuid();
export const materialSchema = z
  .object({
    kind: z.enum(["quiz", "phishing"]),
    category: z.string().trim().min(1).max(80),
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(4000),
    correct: z.boolean().nullable(),
    explanation: z.string().trim().min(1).max(4000),
    sourceUrl: z
      .url()
      .max(2000)
      .refine((s) => s.startsWith("https://")),
  })
  .strict()
  .refine((v) => (v.kind === "quiz" ? v.correct !== null : v.correct === null))
  .refine(
    (v) => v.kind !== "phishing" || !/(?:https?:\/\/|www\.)/i.test(v.body),
    "訓練メール内のリンクはmilqaが発行します。URLを本文に書かないでください。",
  );
export const educationInput = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("person"),
      data: z
        .object({
          name: z.string().trim().min(1).max(120),
          email: z
            .email()
            .max(254)
            .transform((s) => s.toLowerCase()),
          consent: z.literal(true),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.enum([
        "person_disable",
        "drill",
        "acknowledge",
        "start",
        "invite",
      ]),
      data: z.object({ id }).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("settings"),
      data: z
        .object({
          automatic: z.boolean(),
          windowDays: z.number().int().min(1).max(30),
          passPercent: z.number().int().min(1).max(100),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("contract"),
      data: z.object({ companyId: id, enabled: z.boolean() }).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("operator_campaign"),
      data: z
        .object({
          companyId: id,
          kind: z.enum(["quiz", "phishing"]),
          windowDays: z.number().int().min(0).max(30),
        })
        .strict(),
    })
    .strict(),
  z.object({ action: z.literal("material"), data: materialSchema }).strict(),
  z
    .object({
      action: z.literal("publish"),
      data: z.object({ id, published: z.boolean() }).strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("campaign"),
      data: z
        .object({
          kind: z.enum(["quiz", "phishing"]),
          windowDays: z.number().int().min(0).max(30),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("draft"),
      data: z
        .object({ id, answers: z.array(z.boolean().nullable()).length(30) })
        .strict(),
    })
    .strict(),
  z
    .object({
      action: z.literal("submit"),
      data: z.object({ id, answers: z.array(z.boolean()).length(30) }).strict(),
    })
    .strict(),
]);
export type Material = z.infer<typeof materialSchema>;
export type Question = {
  id: string;
  body: string;
  category: string;
  correct?: boolean;
  explanation?: string;
  source_url?: string;
};
export type EducationState = {
  companyId: string;
  memberId: string;
  personId: string | null;
  manager: boolean;
  operator: boolean;
  blocked: boolean;
  companyName: string;
  settings: {
    enabled?: boolean;
    automatic?: boolean;
    window_days?: number;
    pass_percent?: number;
    next_cycle_at?: string;
  };
  people: {
    id: string;
    name: string;
    email: string;
    active: boolean;
    consent: boolean;
    member_id: string | null;
  }[];
  deliveries: {
    id: string;
    kind: "quiz" | "phishing";
    title: string;
    personId: string;
    scheduledAt: string;
    status: string;
    sentAt: string | null;
    error: string | null;
    explanation: string | null;
  }[];
  incidents: {
    id: string;
    person_id: string;
    delivery_id: string;
    occurred_at: string;
    acknowledged_at: string | null;
  }[];
  attempts: {
    id: string;
    personId: string;
    deliveryId: string;
    number: number;
    score: number | null;
    passed: boolean | null;
    submittedAt: string | null;
    questions: Question[];
    answers: (boolean | null)[] | null;
  }[];
  materials: ({ id: string; published: boolean; source_url: string } & Omit<
    Material,
    "sourceUrl"
  >)[];
  companies: { id: string; name: string; enabled: boolean }[];
  deliveryConfigured: boolean;
};
