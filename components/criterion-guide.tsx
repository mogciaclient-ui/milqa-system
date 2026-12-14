"use client";
import { Star } from "lucide-react";
import type { AnswerDetails, AnswerStatus } from "../lib/preparation/model";
import {
  exampleFor,
  guidanceFor,
  splitNumbered,
  type CriterionGuidance,
  answerFieldKind,
} from "../lib/preparation/guidance";

/** チェック項目の見出し。やさしい質問文があればそれを、なければ公式の基準名を出す。 */
export function criterionHeading(id: string, fallback: string) {
  return guidanceFor(id).plain?.question || fallback;
}

const isEmpty = (d: AnswerDetails) =>
  !(d.texts || []).some((t) => t.trim()) && !d.frequency?.trim() && !d.lastDate;

/**
 * チェック項目を開いたときの中身（案A）。
 * 公式の文（適合基準・質問事項・原文）はそのまま、やさしい説明は milqa.が書いたもの。
 * 回答欄はアセスメントシートの「質問事項」ごとに入力できる。
 */
export default function CriterionGuide({
  id,
  level,
  officialText,
  status,
  note,
  details,
  unsaved,
  askingReason,
  busy,
  onChange,
  onSave,
}: {
  id: string;
  level: number;
  officialText: string;
  status: AnswerStatus | undefined;
  note?: string | null;
  details: AnswerDetails;
  unsaved: boolean;
  askingReason: boolean;
  busy: boolean;
  onChange: (details: AnswerDetails) => void;
  onSave: (status: AnswerStatus) => void;
}) {
  const { official, plain }: CriterionGuidance = guidanceFor(id);
  const needsHint = status !== "done" && status !== "na";
  const questions = official?.questions || [];
  const texts = details.texts || [];
  const setText = (k: number, value: string) => {
    const next = [...texts];
    while (next.length < questions.length) next.push("");
    next[k] = value;
    onChange({ ...details, texts: next });
  };
  const showReason = askingReason || status === "na";
  return (
    <div className="criterion-guide">
      {note && <p className="criterion-guide-note">{note}</p>}
      {plain && (
        <div className="criterion-guide-why">
          <b>なぜ必要？</b>
          <p>{plain.why}</p>
        </div>
      )}
      {official && (
        <div className="criterion-guide-block">
          <b className="criterion-guide-label">
            「できている」と言える条件 <small>公式の適合基準</small>
          </b>
          <ul className="criterion-guide-conditions">
            {official.conditions.map((c) => {
              const { mark, body } = splitNumbered(c);
              return (
                <li key={c}>
                  {mark && <span className="criterion-guide-mark">{mark}</span>}
                  <span>{body}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="criterion-guide-answer">
        <b className="criterion-guide-label">
          回答欄{plain ? `：${plain.answerLabel}` : ""}
          <small>確認責任者が見る欄です</small>
        </b>
        {!questions.length && (
          <p className="criterion-guide-question">
            公式のアセスメントシートでは、この基準の回答欄はありません。関連する基準の回答欄でまとめて答えます。
          </p>
        )}
        {questions.map((q, k) =>
          answerFieldKind(questions, k).kind !== "text" ? (
            <div className="criterion-guide-field" key={q}>
              <p className="criterion-guide-question">{q}</p>
              {answerFieldKind(questions, k).kind === "scheduleWithText" && (
                <label className="criterion-guide-extra">
                  {answerFieldKind(questions, k).extra}
                  <textarea
                    rows={3}
                    maxLength={2000}
                    value={texts[k] || ""}
                    placeholder={
                      exampleFor(plain, k) ? `例：${exampleFor(plain, k)}` : ""
                    }
                    disabled={busy}
                    onChange={(e) => setText(k, e.target.value)}
                  />
                </label>
              )}
              <div className="criterion-guide-schedule">
                <label>
                  実施頻度
                  <input
                    value={details.frequency || ""}
                    placeholder="例：年1回（毎年4月）"
                    maxLength={100}
                    disabled={busy}
                    onChange={(e) =>
                      onChange({ ...details, frequency: e.target.value })
                    }
                  />
                </label>
                <label>
                  直近の実施日
                  <input
                    type="date"
                    // 年が5桁以上にならないよう範囲を決める（Chromeは年を6桁まで受け付けてしまう）
                    min="2000-01-01"
                    max="2099-12-31"
                    value={details.lastDate || ""}
                    disabled={busy}
                    onChange={(e) =>
                      onChange({
                        ...details,
                        lastDate: e.target.value || undefined,
                      })
                    }
                  />
                </label>
              </div>
            </div>
          ) : (
            <label className="criterion-guide-field" key={q}>
              <span className="criterion-guide-question">{q}</span>
              <textarea
                rows={3}
                maxLength={2000}
                value={texts[k] || ""}
                placeholder={
                  exampleFor(plain, k)
                    ? `例：${exampleFor(plain, k)}`
                    : /実施頻度/.test(q)
                      ? "例：年1回（毎年10月）／直近：2026年10月20日"
                      : ""
                }
                disabled={busy}
                onChange={(e) => setText(k, e.target.value)}
              />
            </label>
          ),
        )}
        {showReason && (
          <label className="criterion-guide-field criterion-guide-reason">
            <span className="criterion-guide-question">
              「うちは関係ない」（対象外）にする理由 <b>必須</b>
            </span>
            <textarea
              rows={2}
              maxLength={1000}
              value={details.reason || ""}
              placeholder="例：派遣社員・出向者を受け入れていないため"
              disabled={busy}
              autoFocus={askingReason}
              onChange={(e) => onChange({ ...details, reason: e.target.value })}
            />
          </label>
        )}
        {status === "done" && isEmpty(details) && questions.length > 0 && (
          <p className="criterion-guide-warning">
            回答欄がまだ空です。ここが空だと、確認責任者から指摘されます。
          </p>
        )}
        <div className="criterion-guide-actions">
          {askingReason ? (
            <button
              className="primary"
              disabled={busy || !details.reason?.trim()}
              onClick={() => onSave("na")}
            >
              対象外として保存
            </button>
          ) : status ? (
            unsaved && (
              <button
                className="primary"
                disabled={busy || (status === "na" && !details.reason?.trim())}
                onClick={() => onSave(status)}
              >
                回答欄を保存
              </button>
            )
          ) : (
            unsaved && (
              <span>「いまの状況」を選ぶと、回答欄も一緒に保存されます。</span>
            )
          )}
          {unsaved && <small>まだ保存していません</small>}
        </div>
        {plain && level >= 3 && (
          <p className="criterion-guide-example">
            <span>記入例</span>
            {Array.isArray(plain.answerExample)
              ? plain.answerExample.map((ex, k) => (
                  <span className="criterion-guide-example-line" key={k}>
                    {k + 1}. {ex}
                  </span>
                ))
              : plain.answerExample}
          </p>
        )}
      </div>
      {plain && (
        <div className="criterion-guide-evidence">
          <b>証拠の例</b>
          {plain.evidence.map((e) => (
            <span key={e}>{e}</span>
          ))}
          {plain.period && (
            <span className="criterion-guide-period">定期：{plain.period}</span>
          )}
        </div>
      )}
      {plain && needsHint && (
        <div className="criterion-guide-hint">
          <Star size={18} aria-hidden="true" />
          <div>
            <b>まずはここから</b>
            <p>{plain.hint}</p>
          </div>
        </div>
      )}
      {plain && (
        <details className="criterion-guide-more">
          <summary>社内規程の条文例</summary>
          <p className="criterion-guide-clause">{plain.clause}</p>
        </details>
      )}
      <details className="criterion-guide-more">
        <summary>公式の原文</summary>
        <p className="criterion-guide-official">{officialText}</p>
        {official && (
          <>
            <b className="criterion-guide-label">
              確認責任者が確認すること（自己評価方法）
            </b>
            {official.methods.map((m) => (
              <p className="criterion-guide-official" key={m}>
                {m}
              </p>
            ))}
          </>
        )}
      </details>
    </div>
  );
}
