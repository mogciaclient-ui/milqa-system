import JSZip from "jszip";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { inflateRawSync } from "node:zlib";
import path from "node:path";
import { AppError } from "./errors";
const maxZip = 10 * 1024 * 1024,
  maxExpanded = 32 * 1024 * 1024;
export function validateZip(data: Buffer) {
  if (data.length > maxZip || data.length < 22)
    throw new AppError(400, "ファイルのサイズまたは形式を確認してください。");
  let end = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--)
    if (
      data.readUInt32LE(i) === 0x06054b50 &&
      i + 22 + data.readUInt16LE(i + 20) === data.length
    ) {
      end = i;
      break;
    }
  if (end < 0 || data.readUInt16LE(end + 4) || data.readUInt16LE(end + 6))
    throw new AppError(400, "対応していないZIP形式です。");
  const count = data.readUInt16LE(end + 10),
    start = data.readUInt32LE(end + 16),
    centralSize = data.readUInt32LE(end + 12);
  if (
    count < 1 ||
    count > 2000 ||
    count !== data.readUInt16LE(end + 8) ||
    start + centralSize !== end
  )
    throw new AppError(400, "ファイルの内部構造を確認できません。");
  let pos = start,
    total = 0;
  const names = new Set<string>();
  for (let n = 0; n < count; n++) {
    if (pos + 46 > end || data.readUInt32LE(pos) !== 0x02014b50)
      throw new AppError(400, "ファイルが破損しています。");
    const flags = data.readUInt16LE(pos + 8),
      method = data.readUInt16LE(pos + 10),
      compressed = data.readUInt32LE(pos + 20),
      size = data.readUInt32LE(pos + 24),
      nameLength = data.readUInt16LE(pos + 28),
      extra = data.readUInt16LE(pos + 30),
      comment = data.readUInt16LE(pos + 32),
      local = data.readUInt32LE(pos + 42);
    const name = data
      .subarray(pos + 46, pos + 46 + nameLength)
      .toString("utf8");
    pos += 46 + nameLength + extra + comment;
    total += size;
    if (
      pos > end ||
      flags & 1 ||
      ![0, 8].includes(method) ||
      size > 12 * 1024 * 1024 ||
      total > maxExpanded ||
      !name ||
      names.has(name) ||
      name.startsWith("/") ||
      name.includes("\\") ||
      name.split("/").includes("..")
    )
      throw new AppError(
        400,
        "暗号化されたファイルや大きすぎるExcelには対応していません。",
      );
    names.add(name);
    if (
      local + 30 > start ||
      data.readUInt32LE(local) !== 0x04034b50 ||
      data.readUInt16LE(local + 8) !== method ||
      data.readUInt16LE(local + 6) & 1
    )
      throw new AppError(400, "ファイルが破損しています。");
    const payload =
      local +
      30 +
      data.readUInt16LE(local + 26) +
      data.readUInt16LE(local + 28);
    if (payload + compressed > start)
      throw new AppError(400, "ファイルが破損しています。");
    try {
      const decoded =
        method === 0
          ? data.subarray(payload, payload + compressed)
          : inflateRawSync(data.subarray(payload, payload + compressed), {
              maxOutputLength: Math.min(size + 1, 12 * 1024 * 1024),
            });
      if (decoded.length !== size) throw Error();
    } catch {
      throw new AppError(400, "ファイルを安全に展開できません。");
    }
  }
  return names;
}
const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  parseTagValue: false,
  trimValues: false,
  removeNSPrefix: true,
});
function xml(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw new AppError(400, "このXML形式には対応していません。");
  if (XMLValidator.validate(text) !== true)
    throw new AppError(400, "ExcelのXMLが破損しています。");
  return parser.parse(text);
}
const array = (v: any): any[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];
function richText(value: any): string {
  if (typeof value === "string" || typeof value === "number")
    return String(value);
  if (!value) return "";
  return (
    array(value.t)
      .map((v) => (typeof v === "object" ? v["#text"] || "" : String(v)))
      .join("") +
    array(value.r)
      .map((r) => richText(r))
      .join("")
  );
}
export type ExcelMapping = {
  fileId: string;
  sheet: string;
  questionColumn: string;
  answerColumn: string;
  startRow: number;
  endRow: number;
};
export type ExcelEntry = {
  question: string;
  answer: string;
  row?: number;
  approved?: boolean;
  basis?: string[];
};
export function columnNumber(column: string) {
  if (!/^[A-Z]{1,3}$/.test(column))
    throw new AppError(400, "列はA〜XFDで指定してください。");
  const value = [...column].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  if (value > 16384) throw new AppError(400, "列の指定が大きすぎます。");
  return value;
}
export function columnName(value: number) {
  let s = "";
  for (; value > 0; value = Math.floor((value - 1) / 26))
    s = String.fromCharCode(65 + ((value - 1) % 26)) + s;
  return s;
}
export async function loadXlsx(buffer: Buffer) {
  const names = validateZip(buffer);
  if (
    !names.has("xl/workbook.xml") ||
    !names.has("xl/_rels/workbook.xml.rels") ||
    [...names].some((n) =>
      /vbaProject|activeX|embeddings|digital-signature|_xmlsignatures/i.test(n),
    )
  )
    throw new AppError(
      400,
      "通常の.xlsxを指定してください。マクロ付き・署名付きExcelには対応していません。",
    );
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer, { checkCRC32: true });
  } catch {
    throw new AppError(400, "Excelが破損しているか、暗号化されています。");
  }
  const read = async (name: string) => {
    const f = zip.file(name);
    if (!f) throw new AppError(400, "Excelの構成を確認できません。");
    return f.async("string");
  };
  const book = xml(await read("xl/workbook.xml")).workbook;
  const rels = array(
    xml(await read("xl/_rels/workbook.xml.rels")).Relationships?.Relationship,
  );
  const strings = names.has("xl/sharedStrings.xml")
    ? array(xml(await read("xl/sharedStrings.xml")).sst?.si).map(richText)
    : [];
  const sheets = array(book.sheets?.sheet)
    .map((sheet: any) => {
      const rel = rels.find((r) => r["@_Id"] === sheet["@_id"]);
      if (!rel || rel["@_TargetMode"] === "External")
        throw new AppError(400, "シートの参照を確認できません。");
      const target = String(rel["@_Target"]);
      const sheetPath = target.startsWith("/")
        ? target.slice(1)
        : path.posix.normalize("xl/" + target);
      if (
        !/^xl\/worksheets\/[^/]+\.xml$/.test(sheetPath) ||
        !names.has(sheetPath)
      )
        return null;
      return {
        name: String(sheet["@_name"]),
        path: sheetPath,
        hidden:
          sheet["@_state"] === "hidden" || sheet["@_state"] === "veryHidden",
      };
    })
    .filter(Boolean) as { name: string; path: string; hidden: boolean }[];
  async function sheet(name: string) {
    const found = sheets.find((s) => s.name === name);
    if (!found) throw new AppError(400, "シートが見つかりません。");
    const source = await read(found.path),
      doc = xml(source).worksheet;
    if (!doc) throw new AppError(400, "シート形式に対応していません。");
    const cells = new Map<
      string,
      { text: string; formula: boolean; style?: string }
    >();
    for (const row of array(doc.sheetData?.row))
      for (const c of array(row.c)) {
        const ref = c["@_r"];
        if (!/^[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref || ""))
          throw new AppError(400, "セルの位置を確認できません。");
        const type = c["@_t"];
        let text =
          type === "s"
            ? strings[Number(c.v)] || ""
            : type === "inlineStr"
              ? richText(c.is)
              : String(c.v ?? "");
        if (text.length > 32767)
          throw new AppError(400, "長すぎるセルがあります。");
        cells.set(ref, { text, formula: c.f !== undefined, style: c["@_s"] });
      }
    return { ...found, source, doc, cells };
  }
  return {
    zip,
    sheets,
    sheet,
    definedNames: array(book.definedNames?.definedName),
  };
}
export async function previewXlsx(buffer: Buffer) {
  const book = await loadXlsx(buffer);
  return {
    sheets: await Promise.all(
      book.sheets
        .filter((s) => !s.hidden)
        .map(async (s) => {
          const parsed = await book.sheet(s.name);
          const rows = new Map<
            number,
            { row: number; cells: { column: string; text: string }[] }
          >();
          let maxRow = 0;
          for (const [ref, cell] of parsed.cells) {
            const match = /^([A-Z]+)(\d+)$/.exec(ref)!;
            const row = Number(match[2]);
            maxRow = Math.max(maxRow, row);
            if ((cell.text && rows.size < 30) || rows.has(row)) {
              const current = rows.get(row) || { row, cells: [] };
              if (cell.text && current.cells.length < 40)
                current.cells.push({
                  column: match[1],
                  text: cell.text.slice(0, 300),
                });
              rows.set(row, current);
            }
          }
          return {
            name: s.name,
            maxRow,
            rows: [...rows.values()].filter((r) => r.cells.length).slice(0, 20),
          };
        }),
    ),
  };
}
export async function importQuestions(buffer: Buffer, mapping: ExcelMapping) {
  columnNumber(mapping.questionColumn);
  columnNumber(mapping.answerColumn);
  if (
    mapping.questionColumn === mapping.answerColumn ||
    mapping.startRow < 1 ||
    mapping.endRow < mapping.startRow ||
    mapping.endRow > 1048576 ||
    mapping.endRow - mapping.startRow >= 200
  )
    throw new AppError(
      400,
      "質問列と回答列を分け、200行以内の範囲を指定してください。",
    );
  const book = await loadXlsx(buffer),
    sheet = await book.sheet(mapping.sheet);
  if (sheet.hidden || sheet.doc.sheetProtection !== undefined)
    throw new AppError(400, "非表示・保護されたシートは取り込めません。");
  const entries: ExcelEntry[] = [];
  for (let row = mapping.startRow; row <= mapping.endRow; row++) {
    const question = sheet.cells.get(mapping.questionColumn + row)?.text.trim();
    if (!question) continue;
    if (question.length > 2000)
      throw new AppError(400, `${row}行目の質問が長すぎます。`);
    const answer = sheet.cells.get(mapping.answerColumn + row);
    if (answer?.formula)
      throw new AppError(
        400,
        `${mapping.answerColumn + row}には数式があるため回答を書き込めません。`,
      );
    if ((answer?.text.length || 0) > 4000)
      throw new AppError(400, `${row}行目の回答が長すぎます。`);
    entries.push({
      question,
      answer: answer?.text || "",
      row,
      approved: false,
    });
  }
  if (!entries.length) throw new AppError(400, "指定範囲に質問がありません。");
  return entries;
}
function containsCell(range: string, ref: string) {
  const target = /^([A-Z]+)(\d+)$/.exec(ref)!;
  return range.split(/\s+/).some((part) => {
    const m = /^\$?([A-Z]+)\$?(\d+)(?::\$?([A-Z]+)\$?(\d+))?$/.exec(part);
    return (
      !!m &&
      columnNumber(target[1]) >= columnNumber(m[1]) &&
      columnNumber(target[1]) <= columnNumber(m[3] || m[1]) &&
      +target[2] >= +m[2] &&
      +target[2] <= +(m[4] || m[2])
    );
  });
}
async function validateAnswer(
  book: Awaited<ReturnType<typeof loadXlsx>>,
  sheet: Awaited<ReturnType<typeof book.sheet>>,
  ref: string,
  answer: string,
) {
  if (
    /[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/u.test(answer) ||
    /[\ud800-\udfff]/u.test(answer)
  )
    throw new AppError(
      400,
      `${ref}の回答にExcelで使用できない文字があります。`,
    );
  for (const rule of array(sheet.doc.dataValidations?.dataValidation)) {
    if (
      !containsCell(String(rule["@_sqref"] || ""), ref) ||
      rule["@_type"] === "none"
    )
      continue;
    if (!answer && ["1", "true"].includes(String(rule["@_allowBlank"])))
      continue;
    if (rule["@_type"] !== "list")
      throw new AppError(
        400,
        `${ref}に入力規則があります。このセルは元Excelで入力してください。`,
      );
    let formula = String(rule.formula1 || "").replace(/^=/, "");
    let allowed: string[] = [];
    if (/^".*"$/.test(formula)) allowed = formula.slice(1, -1).split(",");
    else {
      const named = book.definedNames.find((n) => n["@_name"] === formula);
      if (named)
        formula = String(
          typeof named === "object" ? named["#text"] : named,
        ).replace(/^=/, "");
      const m =
        /^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?(\$?[A-Z]+\$?\d+)(?::(\$?[A-Z]+\$?\d+))?$/.exec(
          formula,
        );
      if (!m)
        throw new AppError(
          400,
          `${ref}の入力規則を自動検証できません。元Excelで入力してください。`,
        );
      const source =
        m[1] || m[2]
          ? await book.sheet((m[1] || m[2]).replace(/''/g, "'"))
          : sheet;
      const range = (m[3] + (m[4] ? ":" + m[4] : "")).replace(/\$/g, "");
      allowed = [...source.cells]
        .filter(([cell]) => containsCell(range, cell))
        .map(([, v]) => v.text);
    }
    if (!allowed.includes(answer))
      throw new AppError(
        400,
        `${ref}は選択肢（${allowed.slice(0, 10).join("、")}）から回答してください。`,
      );
  }
}
const escapeXML = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
/**
 * シートXMLの1セルを文字列（inlineStr）で書き換える。セルがなければ行の中の正しい位置に足す。
 * 数式のセルは上書きしない。
 */
export function setInlineCell(source: string, ref: string, text: string) {
  const m = /^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref);
  if (!m) throw new AppError(400, "セルの位置を確認できません。");
  const column = m[1],
    rowNumber = Number(m[2]);
  const cellPattern = new RegExp(
    `<((?:[\\w]+:)?c)\\b([^>]*\\br=["']${ref}["'][^>]*?)(?:\\/>|>([\\s\\S]*?)<\\/\\1>)`,
  );
  const old = cellPattern.exec(source);
  if (old && /<(?:\w+:)?f\b/.test(old[3] || ""))
    throw new AppError(400, `${ref}の数式は上書きできません。`);
  const tag = old?.[1] || (/<([\w]+:)row\b/.exec(source)?.[1] || "") + "c";
  let attributes = old?.[2] || ` r="${ref}"`;
  attributes = attributes
    .replace(/\/\s*$/, "")
    .replace(/\s+t\s*=\s*["'][^"']*["']/g, "");
  const ns = tag.includes(":") ? tag.split(":")[0] + ":" : "";
  const replacement = `<${tag}${attributes} t="inlineStr"><${ns}is><${ns}t xml:space="preserve">${escapeXML(text)}</${ns}t></${ns}is></${tag}>`;
  if (old) return source.replace(cellPattern, () => replacement);
  const rowPattern = new RegExp(
    `(<((?:[\\w]+:)?row)\\b[^>]*\\br=["']${rowNumber}["'][^>]*>)([\\s\\S]*?)(<\\/\\2>)`,
  );
  const rowMatch = rowPattern.exec(source);
  if (!rowMatch) throw new AppError(400, "回答の行が見つかりません。");
  let cells = rowMatch[3],
    inserted = false;
  cells = cells.replace(
    /<(?:\w+:)?c\b[^>]*\br=["']([A-Z]+)\d+["'][^>]*(?:\/>|>[\s\S]*?<\/(?:\w+:)?c>)/g,
    (cell, col) => {
      if (!inserted && columnNumber(col) > columnNumber(column)) {
        inserted = true;
        return replacement + cell;
      }
      return cell;
    },
  );
  if (!inserted) cells += replacement;
  return source.replace(rowPattern, () => rowMatch[1] + cells + rowMatch[4]);
}
export async function writeAnswers(
  buffer: Buffer,
  mapping: ExcelMapping,
  entries: ExcelEntry[],
) {
  const original = await importQuestions(buffer, mapping),
    book = await loadXlsx(buffer),
    sheet = await book.sheet(mapping.sheet);
  let source = sheet.source;
  const used = new Set<number>();
  let count = 0;
  for (const entry of entries) {
    if (entry.row === undefined || !entry.approved) continue;
    const match = original.find((q) => q.row === entry.row);
    if (!match || match.question !== entry.question || used.has(entry.row))
      throw new AppError(
        409,
        "質問と元Excelの行が一致しません。取り込み直してください。",
      );
    used.add(entry.row);
    const ref = mapping.answerColumn + entry.row;
    await validateAnswer(book, sheet, ref, entry.answer);
    for (const merged of array(sheet.doc.mergeCells?.mergeCell)) {
      const range = String(merged["@_ref"] || "");
      const m = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/.exec(range);
      if (
        m &&
        columnNumber(mapping.answerColumn) >= columnNumber(m[1]) &&
        columnNumber(mapping.answerColumn) <= columnNumber(m[3]) &&
        entry.row >= Number(m[2]) &&
        entry.row <= Number(m[4]) &&
        ref !== m[1] + m[2]
      )
        throw new AppError(
          400,
          `${ref}は結合セルの途中です。回答列を確認してください。`,
        );
    }
    source = setInlineCell(source, ref, entry.answer);
    count++;
  }
  if (!count)
    throw new AppError(400, "書き戻す回答に「確認済み」を付けてください。");
  book.zip.file(sheet.path, source);
  return book.zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
