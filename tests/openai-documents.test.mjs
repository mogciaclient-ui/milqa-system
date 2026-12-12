import test from "node:test";
import assert from "node:assert/strict";
import { generateDraft } from "../.test-build/lib/preparation/documents.js";
import { aiStatus } from "../.test-build/lib/preparation/ai-config.js";
const config = {
  NODE_ENV: "development",
  MILQA_APP_ORIGIN: "http://127.0.0.1:3030",
  MILQA_AI_ENABLED: "1",
  MILQA_AI_MODEL: "gpt-6.2-sol",
  OPENAI_API_KEY: "sk-test_" + "x".repeat(30),
};
test("OpenAI generation requires explicit settings and the dedicated local or production milqa server", () => {
  assert.equal(aiStatus(config).enabled, true);
  for (const changes of [
    { NODE_ENV: "production" },
    { K_SERVICE: "milqa" },
    { MILQA_APP_ORIGIN: "https://www.milqa.me" },
    { MILQA_AI_MODEL: "other-model" },
    { MILQA_AI_ENABLED: "0" },
    { OPENAI_API_KEY: "" },
  ])
    assert.equal(aiStatus({ ...config, ...changes }).enabled, false);
});
test("production AI is confined to the dedicated milqa Cloud Run service and origin", () => {
  const prod = {
    ...config,
    NODE_ENV: "production",
    K_SERVICE: "milqa",
    GOOGLE_CLOUD_PROJECT: "mogcia-milqa-prod",
    MILQA_APP_ORIGIN: "https://www.milqa.me",
  };
  assert.equal(aiStatus(prod).enabled, true);
  for (const changes of [
    { K_SERVICE: "signal" },
    { GOOGLE_CLOUD_PROJECT: "other" },
    { MILQA_APP_ORIGIN: "https://other.example" },
    { MILQA_AI_ENABLED: "0" },
    { OPENAI_API_KEY: "" },
  ])
    assert.equal(aiStatus({ ...prod, ...changes }).enabled, false);
});
test("OpenAI draft request pins the chosen model, excludes names, disables response storage and validates output", async () => {
  const previous = { ...process.env },
    savedFetch = globalThis.fetch;
  Object.assign(process.env, config);
  delete process.env.K_SERVICE;
  try {
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(url, "https://api.openai.com/v1/responses");
      assert.equal(options.redirect, "error");
      const p = JSON.parse(options.body);
      assert.equal(p.model, "gpt-6.2-sol");
      assert.equal(p.store, false);
      assert.equal(p.reasoning.effort, "low");
      assert.equal(p.text.format.strict, true);
      assert.ok(!p.input.includes("秘密会社"));
      assert.ok(!p.input.includes("担当太郎"));
      assert.ok(p.input.includes("未回答"));
      assert.ok(p.instructions.includes("実施済みと書かない"));
      return Response.json({
        status: "completed",
        output: [
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: JSON.stringify({
                  title: "{{MILQA_COMPANY}} 基本方針",
                  sections: [
                    {
                      heading: "担当",
                      text: "{{MILQA_CONTACT}}が【要確認】事項を確認する。",
                    },
                  ],
                }),
              },
            ],
          },
        ],
      });
    };
    const result = await generateDraft(
      {
        target: 3,
        items: [{ id: "a", title: "対策", description: "説明" }],
        answers: [],
      },
      "policy",
      "秘密会社",
      {
        contact: "担当太郎",
        business: "秘密会社の事業",
        practices: "担当太郎が確認",
      },
    );
    assert.equal(calls, 1);
    assert.equal(result.title, "秘密会社 基本方針");
    assert.ok(result.sections[0].text.includes("担当太郎"));
    for (const response of [
      () => Response.json({ status: "incomplete", output: [] }),
      () =>
        Response.json({
          status: "completed",
          output: [
            { type: "message", content: [{ type: "refusal", refusal: "no" }] },
          ],
        }),
      () =>
        Response.json(
          { error: { message: config.OPENAI_API_KEY } },
          { status: 401 },
        ),
    ]) {
      globalThis.fetch = async () => response();
      await assert.rejects(
        generateDraft(
          { target: 3, items: [], answers: [] },
          "policy",
          "秘密会社",
          { contact: "", business: "", practices: "" },
        ),
        (error) =>
          error.status === 503 &&
          !error.message.includes(config.OPENAI_API_KEY),
      );
    }
  } finally {
    globalThis.fetch = savedFetch;
    for (const key of Object.keys(process.env))
      if (!(key in previous)) delete process.env[key];
    Object.assign(process.env, previous);
  }
});
