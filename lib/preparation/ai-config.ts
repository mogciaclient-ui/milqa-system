export function aiStatus(
  env: Record<string, string | undefined> = process.env,
) {
  const local =
    env.NODE_ENV === "development" &&
    !env.K_SERVICE &&
    env.MILQA_APP_ORIGIN === "http://127.0.0.1:3030";
  const production =
    env.NODE_ENV === "production" &&
    env.K_SERVICE === "milqa" &&
    env.GOOGLE_CLOUD_PROJECT === "mogcia-milqa-prod" &&
    env.MILQA_APP_ORIGIN === "https://www.milqa.me";
  const enabled =
    (local || production) &&
    env.MILQA_AI_ENABLED === "1" &&
    env.MILQA_AI_MODEL === "gpt-6.2-sol" &&
    /^sk-[A-Za-z0-9_-]{20,}$/.test(env.OPENAI_API_KEY || "");
  return { enabled, model: enabled ? "gpt-6.2-sol" : null };
}
