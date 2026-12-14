import official from "../../data/guidance/official.json";
import plain from "../../data/guidance/plain.json";

/** 公式（SCS-410AP）の適合基準・自己評価方法・質問事項。文言は書き換えない。 */
export type OfficialGuidance = {
  id: string;
  requirementId: string;
  conditions: string[];
  methods: string[];
  questions: string[];
};

/** milqa.が書いたやさしい説明。未作成の基準は undefined。 */
export type PlainGuidance = {
  id: string;
  question: string;
  why: string;
  answerLabel: string;
  /** 回答欄が複数ある基準は、欄ごとの記入例（公式の質問事項と同じ順） */
  answerExample: string | string[];
  evidence: string[];
  clause: string;
  hint: string;
  period: string | null;
};

export type CriterionGuidance = {
  official?: OfficialGuidance;
  plain?: PlainGuidance;
};

const officialById = new Map(
  (official.criteria as OfficialGuidance[]).map((c) => [c.id, c]),
);
const plainById = new Map(
  (plain.items as PlainGuidance[]).map((c) => [c.id, c]),
);

/** k番目の回答欄の記入例 */
export function exampleFor(plain: PlainGuidance | undefined, k: number) {
  if (!plain) return "";
  const ex = plain.answerExample;
  return Array.isArray(ex) ? ex[k] || "" : k === 0 ? ex : "";
}

export function guidanceFor(id: string): CriterionGuidance {
  return { official: officialById.get(id), plain: plainById.get(id) };
}

/** 公式の適合基準は「①…」で始まるので、番号と本文に分ける。 */
export function splitNumbered(text: string): { mark: string; body: string } {
  const m = text.match(/^([①-⑳])\s*/);
  return m
    ? { mark: m[1], body: text.slice(m[0].length) }
    : { mark: "", body: text };
}

const asksSchedule = (q: string) =>
  q.includes("実施頻度") && q.includes("直近の実施日");

/**
 * 公式の質問事項ごとの回答欄の形。
 * - schedule：実施頻度と直近の実施日の欄（最初に出てくる「頻度・日付」の質問だけ）
 * - scheduleWithText：上に加えて、同じ質問の中で聞かれている他の項目（取組の内容・記録の文書名など）を書く欄
 * - text：文章で書く欄（2つ目以降の「頻度・日付」の質問もここ。値は texts[k] に入る）
 */
export function answerFieldKind(
  questions: string[],
  k: number,
): { kind: "schedule" | "scheduleWithText" | "text"; extra?: string } {
  const q = questions[k] || "";
  if (!asksSchedule(q) || questions.findIndex(asksSchedule) !== k)
    return { kind: "text" };
  const extra = q
    .split("\n")
    .map((line) => line.replace(/^\s*-\s*/, "").trim())
    .filter(
      (line, n) =>
        n > 0 && line && !["実施頻度", "直近の実施日"].includes(line),
    );
  return extra.length
    ? { kind: "scheduleWithText", extra: extra.join("・") }
    : { kind: "schedule" };
}

/** 回答欄1つ分を、公式シートに書く文字列にする */
export function answerFieldValue(
  questions: string[],
  k: number,
  details:
    | { texts?: string[]; frequency?: string; lastDate?: string }
    | undefined,
) {
  if (!details) return "";
  const { kind } = answerFieldKind(questions, k);
  const text = details.texts?.[k]?.trim() || "";
  if (kind === "text") return text;
  return [
    kind === "scheduleWithText" ? text : "",
    details.frequency?.trim() ? `実施頻度：${details.frequency.trim()}` : "",
    details.lastDate ? `直近の実施日：${details.lastDate}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
