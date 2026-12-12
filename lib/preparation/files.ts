import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { AppError } from "./errors";
import { PreparationRepository } from "./repository";
import { TemporaryStorage } from "./storage";
import { loadXlsx, validateZip } from "./xlsx";
export type WorkspaceFile = {
  id: string;
  companyId: string;
  kind: "evidence" | "questionnaire";
  name: string;
  mime: string;
  bytes: number;
  status: "uploading" | "ready" | "deleting";
  createdAt: string;
  expiresAt: string;
};
export const fileLimit = 10 * 1024 * 1024;
export function fileDisposition(name: string) {
  return `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase())}`;
}
export async function uploadedForm(req: NextRequest) {
  if (Number(req.headers.get("content-length")) > fileLimit + 32768)
    throw new AppError(413, "ファイルは10MB以内にしてください。");
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data;"))
    throw new AppError(400, "ファイルを選択してください。");
  const reader = req.body?.getReader();
  if (!reader) throw new AppError(400, "ファイルを選択してください。");
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.length;
      if (length > fileLimit + 32768) {
        await reader.cancel();
        throw new AppError(413, "ファイルは10MB以内にしてください。");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return await new Request(req.url, {
      method: "POST",
      headers: { "Content-Type": req.headers.get("content-type")! },
      body: Buffer.concat(chunks),
    }).formData();
  } catch {
    throw new AppError(400, "ファイルの送信形式を確認してください。");
  }
}
export async function detectFile(
  name: string,
  buffer: Buffer,
  kind: "evidence" | "questionnaire",
) {
  if (
    !name ||
    name.length > 200 ||
    /[\x00-\x1f\x7f/\\]/.test(name) ||
    buffer.length < 1 ||
    buffer.length > fileLimit
  )
    throw new AppError(
      400,
      "ファイル名とサイズ（10MB以内）を確認してください。",
    );
  const ext = name.split(".").at(-1)?.toLowerCase();
  if (kind === "questionnaire" && ext !== "xlsx")
    throw new AppError(400, "調査票には通常の.xlsxを指定してください。");
  if (ext === "xlsx") {
    await loadXlsx(buffer);
    return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  }
  if (ext === "docx") {
    const names = validateZip(buffer);
    if (
      !names.has("word/document.xml") ||
      [...names].some((n) => /vbaProject|activeX|embeddings/i.test(n))
    )
      throw new AppError(400, "通常の.docxを指定してください。");
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  }
  if (ext === "pdf" && buffer.subarray(0, 5).toString() === "%PDF-")
    return "application/pdf";
  if (
    ext === "png" &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (
    ["jpg", "jpeg"].includes(ext || "") &&
    buffer[0] === 255 &&
    buffer[1] === 216 &&
    buffer[2] === 255
  )
    return "image/jpeg";
  if (ext === "txt" || ext === "csv") {
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
      if (text.includes("\0")) throw Error();
      return ext === "csv" ? "text/csv" : "text/plain";
    } catch {
      throw new AppError(400, "テキストはUTF-8形式にしてください。");
    }
  }
  throw new AppError(
    400,
    "PDF・Word（.docx）・Excel（.xlsx）・PNG・JPEG・UTF-8のテキスト/CSVを選択してください。",
  );
}
export async function saveUpload(
  token: string,
  name: string,
  kind: "evidence" | "questionnaire",
  buffer: Buffer,
) {
  const mime = await detectFile(name, buffer, kind),
    repo = new PreparationRepository(token),
    storage = new TemporaryStorage(),
    id = randomUUID();
  const meta = await repo.call<WorkspaceFile>("milqa_file_create", {
    p_id: id,
    p_kind: kind,
    p_name: name,
    p_mime: mime,
    p_bytes: buffer.length,
  });
  try {
    await storage.save(
      meta.companyId,
      id,
      "attachment.bin",
      buffer,
      mime,
      meta.expiresAt,
    );
    return await repo.call<WorkspaceFile>("milqa_file_ready", { p_id: id });
  } catch (error) {
    await repo.call("milqa_file_delete", { p_id: id }).catch(() => {});
    await storage.delete(meta.companyId, id).catch(() => {});
    await repo.call("milqa_file_forget", { p_id: id }).catch(() => {});
    throw error;
  }
}
export async function readAttachment(
  repo: PreparationRepository,
  id: string,
  kind?: "evidence" | "questionnaire",
) {
  const meta = await repo.call<WorkspaceFile>("milqa_file_get", { p_id: id });
  if (meta.status !== "ready" || (kind && meta.kind !== kind))
    throw new AppError(410, "ファイルは削除されたか、利用できません。");
  const buffer = await new TemporaryStorage().read(
    meta.companyId,
    id,
    "attachment.bin",
  );
  if (buffer.length !== meta.bytes)
    throw new AppError(503, "ファイルのサイズを確認できません。");
  return { meta, buffer };
}
