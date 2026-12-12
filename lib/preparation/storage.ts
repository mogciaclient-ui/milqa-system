import { Storage } from "@google-cloud/storage";
import { AppError } from "./errors";
import { z } from "zod";
const uuid = z.string().uuid();
export function objectPrefix(companyId: string, jobId: string) {
  return `temporary/${uuid.parse(companyId)}/${uuid.parse(jobId)}/`;
}
export class TemporaryStorage {
  private bucket;
  constructor(env = process.env) {
    if (!env.MILQA_GCS_BUCKET)
      throw new AppError(503, "文書の一時保存先を準備しています。");
    this.bucket = new Storage({ projectId: env.GOOGLE_CLOUD_PROJECT }).bucket(
      env.MILQA_GCS_BUCKET,
    );
  }
  async save(
    companyId: string,
    jobId: string,
    name: "draft.json" | "document.docx" | "document.pdf" | "attachment.bin",
    data: Buffer,
    contentType: string,
    expiresAt: string,
    replace = false,
  ) {
    const expiry = new Date(expiresAt);
    if (!Number.isFinite(expiry.getTime()) || expiry.getTime() <= Date.now())
      throw new AppError(410, "文書の有効期限が切れています。");
    const file = this.bucket.file(objectPrefix(companyId, jobId) + name);
    const generation = replace ? (await file.getMetadata())[0].generation : 0;
    await file.save(data, {
      preconditionOpts: { ifGenerationMatch: generation },
      resumable: false,
      metadata: {
        contentType,
        cacheControl: "private, no-store, max-age=0",
        customTime: expiry.toISOString(),
        metadata: { expiresAt: expiry.toISOString() },
      },
    });
  }
  async read(
    companyId: string,
    jobId: string,
    name: "draft.json" | "document.docx" | "document.pdf" | "attachment.bin",
  ) {
    const file = this.bucket.file(objectPrefix(companyId, jobId) + name);
    try {
      const [meta] = await file.getMetadata();
      if (
        !meta.metadata?.expiresAt ||
        Date.parse(String(meta.metadata.expiresAt)) <= Date.now()
      )
        throw new AppError(410, "文書の有効期限が切れています。");
      const [data] = await file.download({ validation: "crc32c" });
      return data;
    } catch (error) {
      if (error instanceof AppError) throw error;
      if ((error as { code?: number }).code === 404)
        throw new AppError(410, "文書は削除されています。");
      throw error;
    }
  }
  async delete(companyId: string, jobId: string) {
    await this.bucket.deleteFiles({
      prefix: objectPrefix(companyId, jobId),
      force: false,
    });
  }
}
