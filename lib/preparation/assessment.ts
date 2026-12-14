import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadXlsx, setInlineCell } from "./xlsx";
import { AppError } from "./errors";
import type { AnswerDetails, Preparation } from "./model";
import type { ScopeData } from "./workspace";
import { scopeQuestionIds, type ScopeUnit } from "./scope";
import { answerFieldValue, guidanceFor } from "./guidance";

/**
 * 公式「★3・★4 自己評価等ガイド」アセスメントシート（SCS-410AP）に、
 * milqa.の回答・回答欄・適用範囲を書き込む。署名・記名・確認日・宣言日の欄は空けておく
 * （★3確認責任者と経営層が自分で書く欄のため）。
 */
export const assessmentTemplatePath = path.join(
  process.cwd(),
  "templates",
  "scs-410ap-v1.0.1.xlsx",
);
const scopeSheetName = "【★3・★4共通】適用範囲に関する質問事項";
/**
 * ★ごとのアセスメントシートと、上の組織情報欄の位置。
 * ★3は確認責任者の欄（P7〜P10）、★4は第三者評価ガイドの欄（P10）があるため、版数の行がずれる。
 * ★4の「参照した第三者評価ガイドのバージョン」は、milqa.に元の文書がないので空けておく。
 */
const layouts = {
  3: {
    sheet: "【★3用】アセスメントシート",
    criteriaVersion: "P13",
    guideVersion: "P14",
  },
  4: {
    sheet: "【★4用】アセスメントシート",
    criteriaVersion: "P8",
    guideVersion: "P9",
  },
} as const;
/** 公式シートの入力規則（ドロップダウン）と同じ文字列 */
export const unitChoices: Record<ScopeUnit, string> = {
  corporation: "a.法人全体",
  division: "b.法人のうち一部(事業部等)",
  group: "c.複数法人を含む企業グループ",
};
export const referencedVersions = {
  criteria: "★3・★4要求事項・評価基準 Ver.1.1（2026年10月28日）",
  guide: "★3・★4自己評価等ガイド Ver.1.0.1（2026年12月1日）",
};

/**
 * 公式の質問事項1つ分の回答欄の文字列。
 * questions はその基準の質問事項すべて（2つ目以降の「頻度・日付」の質問は文章欄として扱うため）。
 */
export function answerFieldText(
  questions: string | string[],
  index: number,
  details: AnswerDetails | undefined,
) {
  // 質問1つだけ渡されたときは、その質問を index の位置に置いて扱う
  const list = Array.isArray(questions)
    ? questions
    : [...Array<string>(index).fill(""), questions];
  return answerFieldValue(list, index, details);
}

export async function buildAssessmentSheet(input: {
  template: Buffer;
  companyName: string;
  preparation: Preparation;
  scope?: ScopeData;
}) {
  const { template, companyName, preparation, scope } = input;
  if (preparation.target !== 3 && preparation.target !== 4)
    throw new AppError(
      400,
      "公式アセスメントシートの書き出しは、目標が★3か★4のときに使えます。",
    );
  const layout = layouts[preparation.target];
  const book = await loadXlsx(template);
  const scopeSheet = await book.sheet(scopeSheetName),
    sheet = await book.sheet(layout.sheet);
  const answers = new Map(preparation.answers.map((a) => [a.itemId, a]));

  // 適用範囲に関する質問事項：A列の番号（「1.」「1-1.」…）を見て D列（回答欄）に書く
  let scopeSource = scopeSheet.source;
  for (const [ref, cell] of scopeSheet.cells) {
    const m = /^A(\d+)$/.exec(ref);
    if (!m) continue;
    const no = cell.text.trim().replace(/\.$/, "");
    const value =
      no === "1"
        ? scope?.unit
          ? unitChoices[scope.unit]
          : ""
        : (scopeQuestionIds as readonly string[]).includes(no)
          ? scope?.answers[no as (typeof scopeQuestionIds)[number]]?.trim() ||
            ""
          : "";
    if (value) scopeSource = setInlineCell(scopeSource, "D" + m[1], value);
  }

  // ★3用・★4用アセスメントシート：上の組織情報欄（P列）
  let source = sheet.source;
  const header: [string, string][] = [
    ["P2", companyName],
    ["P4", scope?.unit ? unitChoices[scope.unit] : ""],
    ["P5", scope?.answers["2"]?.trim() || ""],
    [layout.criteriaVersion, referencedVersions.criteria],
    [layout.guideVersion, referencedVersions.guide],
  ];
  for (const [ref, value] of header)
    if (value) source = setInlineCell(source, ref, value);

  // 基準ごとの行：I列が評価基準No.。1つの基準が適合基準の数だけ複数行にまたがる
  const rows = [...sheet.cells]
    .map(([ref, cell]) => ({ m: /^I(\d+)$/.exec(ref), text: cell.text.trim() }))
    .filter((r) => r.m && /^\d-\d-\d+-\d+$/.test(r.text))
    .map((r) => ({ row: Number(r.m![1]), id: r.text }))
    .sort((a, b) => a.row - b.row);
  const firstRow = new Set<string>();
  const seenQuestions = new Map<string, string[]>();
  let written = 0;
  for (const { row, id } of rows) {
    const answer = answers.get(id);
    const isFirst = !firstRow.has(id);
    firstRow.add(id);
    if (answer?.status === "done")
      source = setInlineCell(source, "P" + row, "適合");
    if (answer?.status === "todo")
      source = setInlineCell(source, "P" + row, "不適合");
    if (answer?.status === "na" && isFirst) {
      source = setInlineCell(source, "L" + row, "○");
      if (answer.details?.reason?.trim())
        source = setInlineCell(source, "M" + row, answer.details.reason.trim());
    }
    const question = sheet.cells.get("Q" + row)?.text.trim();
    if (question && answer && answer.status !== "na") {
      const seen = seenQuestions.get(id) || [];
      if (!seen.includes(question)) {
        const official = guidanceFor(id).official?.questions || [];
        const text = official.length
          ? answerFieldText(official, seen.length, answer.details)
          : answerFieldText(question, seen.length, answer.details);
        seen.push(question);
        seenQuestions.set(id, seen);
        if (text) {
          source = setInlineCell(source, "R" + row, text);
          written++;
        }
      }
    }
  }
  if (!rows.length)
    throw new AppError(500, "公式シートの基準の行が見つかりません。");
  book.zip.file(scopeSheet.path, scopeSource);
  book.zip.file(sheet.path, source);
  return {
    buffer: await book.zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    }),
    written,
  };
}

export async function readAssessmentTemplate() {
  return readFile(assessmentTemplatePath);
}
