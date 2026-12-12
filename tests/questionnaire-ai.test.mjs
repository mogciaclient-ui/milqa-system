import test from "node:test";
import assert from "node:assert/strict";
import { draftQuestionAnswer } from "../.test-build/lib/preparation/questionnaire.js";
test("questionnaire AI sends factual checklist context only to selected model, redacts company and rejects invented basis", async () => {
  const previous = { ...process.env },
    fetchBefore = globalThis.fetch;
  Object.assign(process.env, {
    NODE_ENV: "development",
    MILQA_APP_ORIGIN: "http://127.0.0.1:3030",
    MILQA_AI_ENABLED: "1",
    MILQA_AI_MODEL: "gpt-6.2-sol",
    OPENAI_API_KEY: "sk-test_" + "x".repeat(30),
  });
  delete process.env.K_SERVICE;
  const preparation = {
    target: 3,
    items: [{ id: "a", title: "対策", description: "説明" }],
    answers: [],
  };
  const response = (answer, basis) =>
    Response.json({
      status: "completed",
      output: [
        {
          type: "message",
          content: [
            { type: "output_text", text: JSON.stringify({ answer, basis }) },
          ],
        },
      ],
    });
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://api.openai.com/v1/responses");
      const p = JSON.parse(options.body);
      assert.equal(p.store, false);
      assert.equal(p.model, "gpt-6.2-sol");
      assert.equal(p.text.format.strict, true);
      assert.ok(!p.input.includes("秘密会社"));
      assert.ok(p.input.includes("未回答"));
      assert.ok(p.instructions.includes("創作しない"));
      return response("{{MILQA_COMPANY}}の実施状況を確認してください", ["a"]);
    };
    const result = await draftQuestionAnswer(
      "秘密会社の対策は？",
      preparation,
      "秘密会社",
    );
    assert.match(result.answer, /要確認/);
    assert.match(result.answer, /秘密会社/);
    assert.deepEqual(result.basis, ["a"]);
    globalThis.fetch = async () => response("架空の回答", ["foreign"]);
    await assert.rejects(
      () => draftQuestionAnswer("質問", preparation, "会社"),
      /参照先/,
    );
    globalThis.fetch = async () =>
      Response.json({ status: "incomplete", output: [] });
    await assert.rejects(
      () => draftQuestionAnswer("質問", preparation, "会社"),
      /形式/,
    );
    process.env.NODE_ENV = "production";
    let calls = 0;
    globalThis.fetch = async () => {
      calls++;
      throw Error();
    };
    await assert.rejects(
      () => draftQuestionAnswer("質問", preparation, "会社"),
      /現在利用できません/,
    );
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = fetchBefore;
    process.env = previous;
  }
});
