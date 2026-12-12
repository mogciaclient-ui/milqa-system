export const milqaProject = "sviwrwzhpoqhmuwopftd";
export const milqaUrl = `https://${milqaProject}.supabase.co`;
export type CloudConfig = { url: string; key: string };
export function cloudConfig(
  env: Record<string, string | undefined>,
): CloudConfig {
  if (env.MILQA_CLOUD_ENABLED !== "1")
    throw Error("実データへの接続は準備中です。");
  if (env.MILQA_SUPABASE_URL !== milqaUrl)
    throw Error("milqa.専用の保存先を設定してください。");
  const key = env.MILQA_SUPABASE_PUBLISHABLE_KEY || "";
  if (!/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key))
    throw Error("milqa.の公開APIキーを設定してください。");
  return { url: milqaUrl, key };
}
export function cloudReady(env: Record<string, string | undefined>) {
  try {
    cloudConfig(env);
    return true;
  } catch {
    return false;
  }
}
