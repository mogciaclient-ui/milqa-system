"use client";
import { useState } from "react";
import { Copy, FileCheck2, ShieldCheck } from "lucide-react";
import {
  expiryOf,
  latestRecord,
  nextDueOf,
  normalizeHash,
  registrationRecord,
  renewalStartOf,
  validYears,
  type RegistrationRecord,
} from "../lib/preparation/registration";

const ymd = (s?: string) => (s ? s.replaceAll("-", "/") : "—");

/** PDFのSHA-256をブラウザの中で計算する（ファイルはどこにも送らない） */
async function sha256Of(file: File) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    await file.arrayBuffer(),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

type Draft = {
  reviewer: string;
  reviewerOrg: string;
  reviewedOn: string;
  declarerTitle: string;
  declarer: string;
  declaredOn: string;
  registeredOn: string;
  sha256: string;
  fileName: string;
};
const emptyDraft: Draft = {
  reviewer: "",
  reviewerOrg: "",
  reviewedOn: "",
  declarerTitle: "",
  declarer: "",
  declaredOn: "",
  registeredOn: "",
  sha256: "",
  fileName: "",
};

export function RegistrationPanel({
  target,
  records,
  onChange,
  disabled,
}: {
  target: 3 | 4;
  records: RegistrationRecord[];
  onChange: (records: RegistrationRecord[]) => void;
  disabled?: boolean;
}) {
  const latest = latestRecord(records.filter((r) => r.target === target));
  const [draft, setDraft] = useState<Draft>(emptyDraft),
    [formError, setFormError] = useState(""),
    [hashing, setHashing] = useState(false),
    [verify, setVerify] = useState<{ name: string; ok: boolean } | null>(null),
    [registeredOn, setRegisteredOn] = useState(""),
    [copied, setCopied] = useState(false),
    [open, setOpen] = useState(!latest);
  const reviewerLabel = target === 3 ? "★3確認責任者" : "評価機関の担当者";
  const today = new Date().toLocaleDateString("sv-SE", {
    timeZone: "Asia/Tokyo",
  });

  function field(key: keyof Draft, label: string, props: object = {}) {
    return (
      <label>
        {label}
        <input
          value={draft[key]}
          disabled={disabled}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
          {...props}
        />
      </label>
    );
  }

  function add() {
    const parsed = registrationRecord.safeParse({
      target,
      reviewer: draft.reviewer,
      ...(draft.reviewerOrg.trim() ? { reviewerOrg: draft.reviewerOrg } : {}),
      reviewedOn: draft.reviewedOn,
      declarerTitle: draft.declarerTitle,
      declarer: draft.declarer,
      declaredOn: draft.declaredOn,
      ...(draft.registeredOn ? { registeredOn: draft.registeredOn } : {}),
      sha256: normalizeHash(draft.sha256),
      ...(draft.fileName.trim() ? { fileName: draft.fileName } : {}),
    });
    if (!parsed.success) {
      const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
      setFormError(
        bad.has("sha256")
          ? "ハッシュ値は、PDFを選んで計算するか、英数字64桁を貼り付けてください。"
          : "確認責任者・宣言者の名前と、確認した日・宣言日を入れてください。",
      );
      return;
    }
    if (parsed.data.declaredOn < parsed.data.reviewedOn) {
      setFormError("宣言日は、確認した日より後の日付にしてください。");
      return;
    }
    if (records.some((r) => r.sha256 === parsed.data.sha256)) {
      setFormError("このハッシュ値の記録は、すでにあります。");
      return;
    }
    onChange([...records, parsed.data]);
    setDraft(emptyDraft);
    setFormError("");
    setOpen(false);
  }

  return (
    <section className="card registration-panel" id="registration">
      <div className="registration-heading">
        <span className="registration-icon" aria-hidden="true">
          <ShieldCheck size={20} />
        </span>
        <div>
          <h2>宣言・登録の記録</h2>
          <p>
            署名済みのアセスメントシートのPDFと、そのハッシュ値は会社で保管します（自己評価等ガイド
            3.3）。milqa.にはPDFを送らず、照合に使うハッシュ値と日付だけを残します。
          </p>
        </div>
      </div>

      {latest ? (
        <div className="registration-current">
          <div className="registration-badges">
            <span className="registration-star">★{latest.target} 宣言済み</span>
            {latest.registeredOn ? (
              <span className="registration-ok">登録済み</span>
            ) : (
              <span className="registration-wait">登録の通知待ち</span>
            )}
          </div>
          <dl className="registration-facts">
            <div>
              <dt>宣言日</dt>
              <dd>{ymd(latest.declaredOn)}</dd>
            </div>
            <div>
              <dt>登録日</dt>
              <dd>{ymd(latest.registeredOn)}</dd>
            </div>
            <div>
              <dt>有効期限の目安</dt>
              <dd className="number">{ymd(expiryOf(latest))}</dd>
            </div>
            {latest.target === 4 && (
              <div>
                <dt>次の自己評価結果の提出の目安</dt>
                <dd>{ymd(nextDueOf(latest, today))}</dd>
              </div>
            )}
            <div>
              <dt>準備を始める目安</dt>
              <dd>{ymd(renewalStartOf(latest, today))}</dd>
            </div>
            <div>
              <dt>{reviewerLabel}</dt>
              <dd>
                {latest.reviewer}
                {latest.reviewerOrg && <small>（{latest.reviewerOrg}）</small>}
                <small>確認 {ymd(latest.reviewedOn)}</small>
              </dd>
            </div>
            <div>
              <dt>宣言者</dt>
              <dd>
                {latest.declarerTitle} {latest.declarer}
              </dd>
            </div>
          </dl>
          {!latest.registeredOn && (
            <div className="registration-inline">
              <label>
                登録の通知が来たら、登録日を入れてください
                <input
                  type="date"
                  min="2000-01-01"
                  max="2099-12-31"
                  value={registeredOn}
                  disabled={disabled}
                  onChange={(e) => setRegisteredOn(e.target.value)}
                />
              </label>
              <button
                className="secondary"
                disabled={disabled || !registeredOn}
                onClick={() => {
                  if (registeredOn < latest.declaredOn) return;
                  onChange(
                    records.map((r) =>
                      r === latest ? { ...r, registeredOn } : r,
                    ),
                  );
                  setRegisteredOn("");
                }}
              >
                登録日を保存
              </button>
              {registeredOn && registeredOn < latest.declaredOn && (
                <small role="alert">宣言日より前の日付は入れられません。</small>
              )}
            </div>
          )}
          <p className="registration-note">
            有効期間は★3が1年、★4が{validYears[4]}年です（SCS-620
            表1）。★4は、登録日から1年後・2年後にも、その前後3か月以内に評価機関へ自己評価結果を出す必要があります（自己評価等ガイド
            3.3）。期限は登録日からの目安なので、正確な日付は登録の通知で確かめてください。
          </p>
          <div className="registration-hash">
            <span>SHA-256</span>
            <code>{latest.sha256}</code>
            <button
              className="text-button"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(latest.sha256)
                  .then(() => setCopied(true))
              }
            >
              <Copy size={14} /> {copied ? "コピーしました" : "コピー"}
            </button>
          </div>
          {latest.fileName && (
            <small className="muted">PDF：{latest.fileName}</small>
          )}
          <label className="registration-verify">
            <FileCheck2 size={16} />
            手元のPDFが、宣言したときのものと同じか照合する
            <input
              type="file"
              accept="application/pdf,.pdf"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setVerify({
                  name: file.name,
                  ok: (await sha256Of(file)) === latest.sha256,
                });
              }}
            />
          </label>
          {verify && (
            <p
              role="status"
              className={
                verify.ok ? "registration-match" : "registration-mismatch"
              }
            >
              {verify.ok
                ? `「${verify.name}」は、宣言したときのPDFと同じです。`
                : `「${verify.name}」は、記録したハッシュ値と一致しません。宣言後に書き換えたか、別のファイルです。`}
            </p>
          )}
        </div>
      ) : (
        <p className="registration-empty">
          まだ記録はありません。確認責任者の署名と宣言が済んだら、下に入れてください。
        </p>
      )}

      <details
        className="registration-form"
        open={open}
        onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
      >
        <summary>
          {latest ? "更新したときの記録を追加する" : "宣言の記録を入れる"}
        </summary>
        <div className="registration-grid">
          {field("reviewer", `${reviewerLabel}の氏名`, { maxLength: 80 })}
          {field("reviewerOrg", "所属（任意）", { maxLength: 120 })}
          {field("reviewedOn", "確認した日", {
            type: "date",
            min: "2000-01-01",
            max: "2099-12-31",
          })}
          {field("declarerTitle", "宣言者の役職", {
            maxLength: 80,
            placeholder: "例：代表取締役",
          })}
          {field("declarer", "宣言者の氏名", { maxLength: 80 })}
          {field("declaredOn", "宣言日", {
            type: "date",
            min: "2000-01-01",
            max: "2099-12-31",
          })}
          {field(
            "registeredOn",
            "登録日（通知が来てから。あとで入れられます）",
            {
              type: "date",
              min: "2000-01-01",
              max: "2099-12-31",
            },
          )}
        </div>
        <div className="registration-pdf">
          <label>
            署名済みのアセスメントシート（PDF）
            <input
              type="file"
              accept="application/pdf,.pdf"
              disabled={disabled || hashing}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setHashing(true);
                try {
                  setDraft({
                    ...draft,
                    sha256: await sha256Of(file),
                    fileName: file.name.slice(0, 200),
                  });
                } finally {
                  setHashing(false);
                }
              }}
            />
          </label>
          <small>
            PDFはこのブラウザの中でハッシュ値を計算するだけで、milqa.には送りません。
          </small>
          {field("sha256", "SHA-256のハッシュ値（PDFを選ぶと自動で入ります）", {
            maxLength: 80,
            spellCheck: false,
            className: "registration-hash-input",
          })}
        </div>
        {formError && (
          <p role="alert" className="registration-mismatch">
            {formError}
          </p>
        )}
        <button
          className="primary"
          disabled={disabled || hashing}
          onClick={add}
        >
          {hashing ? "計算しています…" : "記録を保存"}
        </button>
      </details>

      {records.length > 0 && (
        <details className="registration-history">
          <summary>これまでの記録（{records.length}件）</summary>
          <ul>
            {[...records]
              .sort((a, b) => b.declaredOn.localeCompare(a.declaredOn))
              .map((r) => (
                <li key={r.sha256}>
                  <span>
                    ★{r.target} 宣言 {ymd(r.declaredOn)} ／ 登録{" "}
                    {ymd(r.registeredOn)}
                  </span>
                  <code>{r.sha256.slice(0, 16)}…</code>
                  <button
                    className="text-button"
                    disabled={disabled}
                    onClick={() => {
                      if (
                        confirm(
                          "この記録を消します。PDFとハッシュ値は登録の有効期間中は保管が必要です。入れ間違いのときだけ消してください。",
                        )
                      )
                        onChange(records.filter((x) => x !== r));
                    }}
                  >
                    消す
                  </button>
                </li>
              ))}
          </ul>
        </details>
      )}
    </section>
  );
}
