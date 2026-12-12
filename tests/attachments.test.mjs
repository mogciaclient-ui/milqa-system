import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import JSZip from "jszip";
import xlsx from "../.test-build/lib/preparation/xlsx.js";
import files from "../.test-build/lib/preparation/files.js";
const input = await fs.readFile(
  new URL("./fixtures/questionnaire.xlsx", import.meta.url),
);
const mapping = {
  fileId: "11111111-1111-4111-8111-111111111111",
  sheet: "調査票",
  questionColumn: "B",
  answerColumn: "C",
  startRow: 2,
  endRow: 4,
};
test("Excel imports selected rows, exports only approved cells and preserves all unrelated parts and formulas", async () => {
  const rows = await xlsx.importQuestions(input, mapping);
  assert.equal(rows.length, 3);
  assert.equal(rows[1].answer, "未確認");
  assert.equal(rows[0].row, 2);
  rows[0] = {
    ...rows[0],
    answer: "確認済み & <文字>\n=SUM(A1:A2)",
    approved: true,
  };
  rows[1].answer = "これは未承認";
  const output = await xlsx.writeAnswers(input, mapping, rows);
  const result = await xlsx.importQuestions(output, mapping);
  assert.equal(result[0].answer, rows[0].answer);
  assert.equal(result[1].answer, "未確認");
  const resultingSheet = await (await xlsx.loadXlsx(output)).sheet("調査票");
  assert.equal(resultingSheet.cells.get("D2").text, "確認用の架空の質問");
  const before = await JSZip.loadAsync(input),
    after = await JSZip.loadAsync(output),
    book = await xlsx.loadXlsx(input),
    sheet = await book.sheet(mapping.sheet);
  for (const [name, entry] of Object.entries(before.files)) {
    if (entry.dir || name === sheet.path) continue;
    assert.deepEqual(
      await after.file(name).async("nodebuffer"),
      await entry.async("nodebuffer"),
      name,
    );
  }
  const original = sheet.source,
    changed = await after.file(sheet.path).async("string");
  const strip = (s) =>
    s.replace(
      /<(?:\w+:)?c\b[^>]*\br="C2"[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?c>)/,
      "",
    );
  assert.equal(strip(original), strip(changed));
  await fs.writeFile("/private/tmp/milqa-export-verified.xlsx", output);
});
async function changedSheet(transform) {
  const b = await xlsx.loadXlsx(input),
    s = await b.sheet(mapping.sheet);
  b.zip.file(s.path, transform(s.source));
  return b.zip.generateAsync({ type: "nodebuffer" });
}
test("Excel rejects formulas, merged interiors, protected sheets, invalid XML and unapproved writeback", async () => {
  const rows = await xlsx.importQuestions(input, mapping);
  await assert.rejects(
    () => xlsx.writeAnswers(input, mapping, rows),
    /確認済み/,
  );
  await assert.rejects(
    () => xlsx.importQuestions(input, { ...mapping, answerColumn: "B" }),
    /質問列/,
  );
  const formula = await changedSheet((s) =>
    s.replace(
      /<(?:\w+:)?c\b[^>]*\br="C2"[^>]*?(?:\/>|>[\s\S]*?<\/(?:\w+:)?c>)/,
      '<c r="C2"><f>1+1</f><v>2</v></c>',
    ),
  );
  await assert.rejects(() => xlsx.importQuestions(formula, mapping), /数式/);
  const merged = await changedSheet((s) =>
    s.replace(
      "</x:worksheet>",
      '<mergeCells count="1"><mergeCell ref="B2:C2"/></mergeCells></x:worksheet>',
    ),
  );
  await assert.rejects(
    () =>
      xlsx.writeAnswers(merged, mapping, [
        { ...rows[0], approved: true, answer: "yes" },
      ]),
    /結合セル/,
  );
  const protectedFile = await changedSheet((s) =>
    s.replace("</x:worksheet>", '<sheetProtection sheet="1"/></x:worksheet>'),
  );
  await assert.rejects(
    () => xlsx.importQuestions(protectedFile, mapping),
    /保護/,
  );
  await assert.rejects(
    () =>
      xlsx.writeAnswers(input, mapping, [
        { ...rows[0], approved: true, answer: "bad\u0001" },
      ]),
    /文字/,
  );
  await assert.rejects(
    () =>
      xlsx.writeAnswers(input, mapping, [
        { ...rows[0], approved: true, question: "改ざん" },
      ]),
    /一致/,
  );
});
test("Excel preserves and enforces list input validation", async () => {
  const b = await changedSheet((s) =>
    s.replace(
      "</x:worksheet>",
      '<dataValidations count="1"><dataValidation type="list" sqref="C2:C4"><formula1>"はい,いいえ,要確認"</formula1></dataValidation></dataValidations></x:worksheet>',
    ),
  );
  const rows = await xlsx.importQuestions(b, mapping);
  await assert.rejects(
    () =>
      xlsx.writeAnswers(b, mapping, [
        { ...rows[0], approved: true, answer: "架空の回答" },
      ]),
    /選択肢/,
  );
  assert.ok(
    (
      await xlsx.writeAnswers(b, mapping, [
        { ...rows[0], approved: true, answer: "はい" },
      ])
    ).length,
  );
});
test("uploads reject unsafe file types, oversized data, traversal and compressed bombs", async () => {
  assert.equal(
    await files.detectFile("調査票.xlsx", input, "questionnaire"),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  await assert.rejects(
    () => files.detectFile("../a.txt", Buffer.from("a"), "evidence"),
    /ファイル名/,
  );
  await assert.rejects(
    () => files.detectFile("a.xls", input, "questionnaire"),
    /xlsx/,
  );
  await assert.rejects(() =>
    files.detectFile("a.pdf", Buffer.from("html"), "evidence"),
  );
  await assert.rejects(() =>
    files.detectFile("a.txt", Buffer.alloc(10485761), "evidence"),
  );
  const zip = new JSZip();
  zip.file("bomb", Buffer.alloc(13 * 1024 * 1024));
  const bomb = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
  });
  assert.throws(() => xlsx.validateZip(bomb), /大きすぎる/);
});
