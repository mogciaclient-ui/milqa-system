"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { EducationState, Material } from "../lib/education/model";
import { useMilqaActivity } from "../lib/auth/use-activity";
const when = (s: string) =>
  new Date(s).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" });
const emptyMaterial: Material = {
  kind: "quiz",
  category: "メール",
  title: "",
  body: "",
  correct: true,
  explanation: "",
  sourceUrl: "https://www.ipa.go.jp/security/guide/sme/",
};
const statusNames: Record<string, string> = {
  pending: "送信予約中",
  sending: "送信確認中",
  sent: "Resend受付済み",
  failed: "送信失敗",
  uncertain: "配信結果の確認が必要",
  cancelled: "取消済み",
};
async function call(action?: string, data?: unknown) {
  const r = await fetch("/api/education", {
    method: action ? "POST" : "GET",
    cache: "no-store",
    headers: action ? { "Content-Type": "application/json" } : undefined,
    body: action ? JSON.stringify({ action, data }) : undefined,
  });
  const v = await r.json();
  if (!r.ok)
    throw Object.assign(Error(v.error || "処理できませんでした。"), {
      status: r.status,
    });
  return v as EducationState;
}
export default function EducationApp() {
  useMilqaActivity();
  const [state, setState] = useState<EducationState | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [login, setLogin] = useState(false),
    [tab, setTab] = useState("mine"),
    [drill, setDrill] = useState(""),
    [quiz, setQuiz] = useState("");
  const [personName, setPersonName] = useState(""),
    [email, setEmail] = useState(""),
    [consent, setConsent] = useState(false),
    [automatic, setAutomatic] = useState(false),
    [windowDays, setWindowDays] = useState(14),
    [passPercent, setPassPercent] = useState(80),
    [sendKind, setSendKind] = useState<"quiz" | "phishing">("quiz"),
    [sendWindow, setSendWindow] = useState(14);
  const [attemptId, setAttemptId] = useState(""),
    [answers, setAnswers] = useState<(boolean | null)[]>(Array(30).fill(null)),
    [reportPerson, setReportPerson] = useState(""),
    [targetCompany, setTargetCompany] = useState(""),
    [material, setMaterial] = useState<Material>(emptyMaterial),
    [aiDrafts, setAIDrafts] = useState<Material[]>([]),
    [topic, setTopic] = useState(
      "最新のフィッシング・なりすましメールへの対応",
    );
  function accept(s: EducationState) {
    setState(s);
    setAutomatic(!!s.settings.automatic);
    setWindowDays(s.settings.window_days || 14);
    setPassPercent(s.settings.pass_percent || 80);
    setLogin(false);
  }
  async function refresh() {
    setError("");
    try {
      accept(await call());
      sessionStorage.removeItem("milqa.education.return");
    } catch (e) {
      const x = e as Error & { status?: number };
      setError(x.message);
      if (x.status === 401) {
        setLogin(true);
        sessionStorage.setItem(
          "milqa.education.return",
          window.location.pathname + window.location.search,
        );
      }
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (/^[0-9a-f-]{36}$/i.test(params.get("drill") || ""))
      setDrill(params.get("drill")!);
    if (/^[0-9a-f-]{36}$/i.test(params.get("quiz") || ""))
      setQuiz(params.get("quiz")!);
    void refresh();
  }, []);
  async function mutate(action: string, data: unknown) {
    setBusy(true);
    setError("");
    try {
      const value = await call(action, data);
      accept(value);
      return value;
    } catch (e) {
      setError((e as Error).message);
      try {
        accept(await call());
      } catch {}
      return null;
    } finally {
      setBusy(false);
    }
  }
  const attempt = state?.attempts.find((a) => a.id === attemptId);
  function openAttempt(a: NonNullable<typeof attempt>) {
    setAttemptId(a.id);
    setAnswers(a.answers || Array(30).fill(null));
  }
  async function start(id: string) {
    const s = await mutate("start", { id });
    const a = s?.attempts.find((a) => a.deliveryId === id && !a.submittedAt);
    if (a) openAttempt(a);
  }
  async function generate() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/education/materials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ topic }),
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error);
      setAIDrafts(v.materials);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const person = (id: string) =>
    state?.people.find((p) => p.id === id)?.name || "自分";
  const drillDelivery = state?.deliveries.find(
    (d) =>
      d.id === drill && d.kind === "phishing" && d.personId === state?.personId,
  );
  return (
    <main className="education-page">
      <header className="account-header">
        <Link href="/workspace">
          <img src="/milqa-logo.svg" alt="milqa." width="110" />
        </Link>
        <span>研修・訓練</span>
        <div className="attachment-actions">
          {state?.manager && <Link href="/workspace">準備画面へ</Link>}
          <Link href="/account">アカウント</Link>
        </div>
      </header>
      <div className="education-content">
        <div className="module-toolbar">
          <div>
            <h1>研修・訓練</h1>
            <p>学び、気づき、報告するところまで。</p>
          </div>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => void refresh()}
          >
            最新の状態に更新
          </button>
        </div>
        {error && (
          <p className="education-alert" role="alert">
            {error}
          </p>
        )}
        {login && (
          <Link className="primary" href="/">
            kagimoでログインする
          </Link>
        )}
        {!state && !error && <p>研修の状態を確認しています…</p>}
        {state && (
          <>
            {state.blocked && (
              <section className="education-alert" role="alert">
                <h2>社長・担当者への報告確認待ちです</h2>
                <p>
                  今回のメール訓練について、社長・担当者へ直接連絡してください。担当者が「本人からの報告を確認」を押すと、通常機能が再び利用できるようになります。
                </p>
                <p>この案内・解説とアカウント画面は引き続き利用できます。</p>
              </section>
            )}
            <nav className="education-tabs" aria-label="研修メニュー">
              <button
                className={tab === "mine" ? "selected" : ""}
                onClick={() => setTab("mine")}
              >
                自分の研修
              </button>
              {state.manager && (
                <button
                  className={tab === "company" ? "selected" : ""}
                  onClick={() => setTab("company")}
                >
                  社員・配信・結果
                </button>
              )}
              {state.operator && (
                <button
                  className={tab === "operator" ? "selected" : ""}
                  onClick={() => setTab("operator")}
                >
                  MOGCIA 運営管理
                </button>
              )}
            </nav>
            {drillDelivery &&
              tab === "mine" &&
              !state.incidents.some(
                (i) => i.delivery_id === drillDelivery.id,
              ) && (
                <section className="card module-paper">
                  <h2>確認事項</h2>
                  <p>この案内の内容を確認して、次の操作へ進みますか？</p>
                  <button
                    className="primary"
                    disabled={busy || drillDelivery.status !== "sent"}
                    onClick={() =>
                      void mutate("drill", { id: drillDelivery.id })
                    }
                  >
                    確認して次へ進む
                  </button>
                  <p>
                    不審な案内の場合は操作を進めず、社長・担当者へ相談してください。
                  </p>
                </section>
              )}
            {tab === "mine" && (
              <>
                <section className="card module-paper">
                  <h2>自分のクイズ</h2>
                  {!state.personId && (
                    <p>
                      クイズの配信対象になると、ここに受験案内が表示されます。社長は「社員・配信・結果」から管理できます。
                    </p>
                  )}
                  {state.deliveries
                    .filter(
                      (d) => d.kind === "quiz" && d.personId === state.personId,
                    )
                    .map((d) => {
                      const done = state.attempts.some(
                        (a) => a.deliveryId === d.id && a.passed,
                      );
                      return (
                        <article className="attachment-row" key={d.id}>
                          <h3>
                            {d.title}
                            {quiz === d.id ? "（メールで届いたクイズ）" : ""}
                          </h3>
                          <p>
                            {when(d.scheduledAt)} ／ {statusNames[d.status]}
                          </p>
                          <button
                            className="primary"
                            disabled={
                              busy ||
                              state.blocked ||
                              d.status !== "sent" ||
                              done
                            }
                            onClick={() => void start(d.id)}
                          >
                            {done ? "合格済み" : "受験・再試験を始める"}
                          </button>
                        </article>
                      );
                    })}
                </section>
                {state.incidents
                  .filter(
                    (i) => !state.manager || i.person_id === state.personId,
                  )
                  .map((i) => (
                    <section className="card module-paper" key={i.id}>
                      <h2>メール訓練の確認</h2>
                      <p>
                        {when(i.occurred_at)} ／{" "}
                        {i.acknowledged_at
                          ? "報告確認済み"
                          : "社長・担当者へ連絡してください"}
                      </p>
                      {state.deliveries
                        .filter(
                          (d) =>
                            d.kind === "phishing" &&
                            d.personId === i.person_id &&
                            d.explanation,
                        )
                        .map((d) => (
                          <p key={d.id}>{d.explanation}</p>
                        ))}
                    </section>
                  ))}
              </>
            )}
            {tab === "company" && state.manager && (
              <>
                <section className="card module-paper">
                  <h2>本人からの報告確認待ち</h2>
                  {state.incidents
                    .filter((i) => !i.acknowledged_at)
                    .map((i) => (
                      <article className="attachment-row" key={i.id}>
                        <h3>{person(i.person_id)}</h3>
                        <p>
                          {when(i.occurred_at)} ／
                          本人からの連絡を確認してください。
                        </p>
                        <button
                          className="primary"
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                `${person(i.person_id)}さん本人から報告を受けたことを確認し、利用制限を解除しますか？`,
                              )
                            )
                              void mutate("acknowledge", { id: i.id });
                          }}
                        >
                          本人からの報告を確認
                        </button>
                      </article>
                    ))}
                  {!state.incidents.some((i) => !i.acknowledged_at) && (
                    <p>確認待ちはありません。</p>
                  )}
                </section>
                <div className="module-columns equal">
                  <section className="card module-form">
                    <h2>社員の登録</h2>
                    <p>
                      社員を登録すると、kagimoからmilqa専用の本人確認招待を送ります。同じメールアドレスで登録・初回ログインすると、研修を利用できます。
                    </p>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (
                          await mutate("person", {
                            name: personName,
                            email,
                            consent: true,
                          })
                        ) {
                          setPersonName("");
                          setEmail("");
                          setConsent(false);
                        }
                      }}
                    >
                      <fieldset disabled={busy}>
                        <label>
                          氏名
                          <input
                            required
                            maxLength={120}
                            value={personName}
                            onChange={(e) => setPersonName(e.target.value)}
                          />
                        </label>
                        <label>
                          社員のメールアドレス
                          <input
                            required
                            type="email"
                            maxLength={254}
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                          />
                        </label>
                        <label className="inline-check">
                          <input
                            required
                            type="checkbox"
                            checked={consent}
                            onChange={(e) => setConsent(e.target.checked)}
                          />
                          この社員を対象とする訓練の社内周知・承諾を確認しました
                        </label>
                        <button className="primary">
                          登録して本人確認の招待を送る
                        </button>
                      </fieldset>
                    </form>
                  </section>
                  <section className="card module-form">
                    <h2>定期配信</h2>
                    {!state.deliveryConfigured && (
                      <p role="status">
                        Resendの送信元認証・接続設定を確認中です。まだ配信はできません。
                      </p>
                    )}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void mutate("settings", {
                          automatic,
                          windowDays,
                          passPercent,
                        });
                      }}
                    >
                      <fieldset disabled={busy || !state.settings.enabled}>
                        <label className="inline-check">
                          <input
                            type="checkbox"
                            checked={automatic}
                            disabled={!state.deliveryConfigured}
                            onChange={(e) => setAutomatic(e.target.checked)}
                          />
                          3か月ごとにメール訓練とクイズを自動配信
                        </label>
                        <label>
                          ランダム配信の期間（日）
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={windowDays}
                            onChange={(e) =>
                              setWindowDays(Number(e.target.value))
                            }
                          />
                        </label>
                        <label>
                          クイズの合格点（％）
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={passPercent}
                            onChange={(e) =>
                              setPassPercent(Number(e.target.value))
                            }
                          />
                        </label>
                        <p>
                          ○×30問を分野別にランダム出題します。合格点未満は再試験。解説を確認してから10分後に受け直せます。
                        </p>
                        {state.settings.next_cycle_at && (
                          <p>
                            次回の定期配信予約：
                            {when(state.settings.next_cycle_at)}
                          </p>
                        )}
                        <button className="primary">配信設定を保存</button>
                      </fieldset>
                    </form>
                  </section>
                </div>
                <section className="card module-paper">
                  <h2>社員一覧</h2>
                  {state.people.map((p) => (
                    <article className="attachment-row" key={p.id}>
                      <strong>{p.name}</strong>
                      <p>
                        {p.email} ／{" "}
                        {!p.active
                          ? "対象外"
                          : p.member_id
                            ? "本人確認連携済み"
                            : "kagimoの利用登録・初回ログイン待ち"}
                      </p>
                      {p.active && !p.member_id && (
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => void mutate("invite", { id: p.id })}
                        >
                          本人確認の招待を再送
                        </button>
                      )}
                      {p.active && (
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() => {
                            if (
                              confirm(
                                `${p.name}さんへの今後の配信と研修利用を停止しますか？`,
                              )
                            )
                              void mutate("person_disable", { id: p.id });
                          }}
                        >
                          対象から外す
                        </button>
                      )}
                    </article>
                  ))}
                </section>
                <section className="card module-form">
                  <h2>手動で配信を予約</h2>
                  <p>
                    kagimoの利用登録と初回ログインが終わった社員が対象です。会社管理者はメール訓練の対象から除きます。
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (
                        confirm(
                          `本人確認連携済みの対象者に${sendKind === "quiz" ? "クイズ" : "メール訓練"}を予約します。送信処理は最長15分ごとに実行されます。予約しますか？`,
                        )
                      )
                        void mutate("campaign", {
                          kind: sendKind,
                          windowDays: sendWindow,
                        });
                    }}
                  >
                    <fieldset
                      disabled={
                        busy ||
                        !state.deliveryConfigured ||
                        !state.settings.enabled
                      }
                    >
                      <label>
                        配信するもの
                        <select
                          value={sendKind}
                          onChange={(e) =>
                            setSendKind(e.target.value as "quiz" | "phishing")
                          }
                        >
                          <option value="quiz">クイズ（30問）</option>
                          <option value="phishing">メール訓練</option>
                        </select>
                      </label>
                      <label>
                        配信する期間（日・0は次の送信処理で配信）
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={sendWindow}
                          onChange={(e) =>
                            setSendWindow(Number(e.target.value))
                          }
                        />
                      </label>
                      <button
                        className="primary"
                        disabled={
                          !state.people.some(
                            (p) => p.active && p.consent && p.member_id,
                          )
                        }
                      >
                        配信を予約
                      </button>
                    </fieldset>
                  </form>
                </section>
                <section className="card module-paper">
                  <h2>配信状況</h2>
                  {state.deliveries.map((d) => (
                    <p key={d.id}>
                      {person(d.personId)} ／{" "}
                      {d.kind === "quiz" ? "クイズ" : "メール訓練"} ／{" "}
                      {when(d.scheduledAt)} ／ {statusNames[d.status]}
                      {d.error ? "（設定・配信結果を確認してください）" : ""}
                    </p>
                  ))}
                </section>
              </>
            )}
            {(tab === "mine" || tab === "company") && (
              <section className="card module-paper">
                <h2>
                  {tab === "company" ? "社員の受験結果" : "自分の受験結果"}
                </h2>
                {tab === "company" && (
                  <label>
                    社員で絞り込む
                    <select
                      value={reportPerson}
                      onChange={(e) => setReportPerson(e.target.value)}
                    >
                      <option value="">全員</option>
                      {state.people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {state.attempts
                  .filter((a) =>
                    tab === "company"
                      ? !reportPerson || a.personId === reportPerson
                      : a.personId === state.personId,
                  )
                  .map((a) => (
                    <details className="attachment-row" key={a.id}>
                      <summary>
                        {person(a.personId)} ／ 第{a.number}回 ／{" "}
                        {a.submittedAt
                          ? `${a.score}/30問・${Math.round(((a.score || 0) / 30) * 100)}点 ${a.passed ? "合格" : "再試験"}`
                          : "受験中"}
                      </summary>
                      {a.submittedAt
                        ? a.questions.map((q, i) => (
                            <article className="education-answer" key={q.id}>
                              <p>
                                {i + 1}. {q.body}
                              </p>
                              <p>
                                回答：{a.answers?.[i] ? "○" : "×"} ／ 正解：
                                {q.correct ? "○" : "×"}
                              </p>
                              <p>{q.explanation}</p>
                              {q.source_url && (
                                <a
                                  href={q.source_url}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  出典を確認
                                </a>
                              )}
                            </article>
                          ))
                        : a.personId === state.personId && (
                            <button
                              className="secondary"
                              disabled={busy || state.blocked}
                              onClick={() => openAttempt(a)}
                            >
                              続きを回答する
                            </button>
                          )}
                    </details>
                  ))}
              </section>
            )}
            {attempt && !attempt.submittedAt && !state.blocked && (
              <section className="card module-paper" aria-label="クイズ回答">
                <h2>セキュリティクイズ（30問）</h2>
                <p>分からない問題も、考えたうえで○か×を選んでください。</p>
                <fieldset disabled={busy}>
                  {attempt.questions.map((q, i) => (
                    <fieldset className="education-question" key={q.id}>
                      <legend>
                        {i + 1}. {q.body}
                      </legend>
                      <label>
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={answers[i] === true}
                          onChange={() =>
                            setAnswers((a) =>
                              a.map((v, n) => (n === i ? true : v)),
                            )
                          }
                        />
                        ○
                      </label>
                      <label>
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={answers[i] === false}
                          onChange={() =>
                            setAnswers((a) =>
                              a.map((v, n) => (n === i ? false : v)),
                            )
                          }
                        />
                        ×
                      </label>
                    </fieldset>
                  ))}
                  <p>
                    回答済み：{answers.filter((a) => a !== null).length}/30問
                  </p>
                  <div className="attachment-actions">
                    <button
                      className="secondary"
                      onClick={() =>
                        void mutate("draft", { id: attempt.id, answers })
                      }
                    >
                      途中保存
                    </button>
                    <button
                      className="primary"
                      disabled={answers.some((a) => a === null)}
                      onClick={async () => {
                        if (await mutate("submit", { id: attempt.id, answers }))
                          setAttemptId("");
                      }}
                    >
                      回答を提出して採点
                    </button>
                  </div>
                </fieldset>
              </section>
            )}
            {tab === "operator" && state.operator && (
              <>
                <section className="card module-paper">
                  <h2>契約企業の研修利用</h2>
                  {state.companies.map((c) => (
                    <label className="inline-check" key={c.id}>
                      <input
                        type="checkbox"
                        checked={c.enabled}
                        disabled={busy}
                        onChange={(e) => {
                          if (
                            e.target.checked ||
                            confirm(`${c.name}の研修配信を停止しますか？`)
                          )
                            void mutate("contract", {
                              companyId: c.id,
                              enabled: e.target.checked,
                            });
                        }}
                      />
                      {c.name} ／ {c.enabled ? "利用可能" : "停止中"}
                    </label>
                  ))}
                </section>
                <section className="card module-form">
                  <h2>契約企業へ配信を予約</h2>
                  <p>
                    利用可能な会社の、本人確認連携済みの社員が対象です。社員の個別回答は各社の管理者が確認します。
                  </p>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const company = state.companies.find(
                        (c) => c.id === targetCompany && c.enabled,
                      );
                      if (
                        company &&
                        confirm(
                          `${company.name}へ${sendKind === "quiz" ? "クイズ" : "メール訓練"}を予約します。よろしいですか？`,
                        )
                      )
                        void mutate("operator_campaign", {
                          companyId: company.id,
                          kind: sendKind,
                          windowDays: sendWindow,
                        });
                    }}
                  >
                    <fieldset disabled={busy || !state.deliveryConfigured}>
                      <label>
                        対象の会社
                        <select
                          value={targetCompany}
                          onChange={(e) => setTargetCompany(e.target.value)}
                        >
                          <option value="">会社を選択</option>
                          {state.companies
                            .filter((c) => c.enabled)
                            .map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label>
                        配信するもの
                        <select
                          value={sendKind}
                          onChange={(e) =>
                            setSendKind(e.target.value as "quiz" | "phishing")
                          }
                        >
                          <option value="quiz">クイズ（30問）</option>
                          <option value="phishing">メール訓練</option>
                        </select>
                      </label>
                      <label>
                        ランダム配信の期間（日・0は次の送信処理）
                        <input
                          type="number"
                          min={0}
                          max={30}
                          value={sendWindow}
                          onChange={(e) =>
                            setSendWindow(Number(e.target.value))
                          }
                        />
                      </label>
                      <button className="primary" disabled={!targetCompany}>
                        配信を予約
                      </button>
                    </fieldset>
                  </form>
                </section>
                <section className="card module-form">
                  <h2>最新情報からAIで教材の下書きを作成</h2>
                  <p>
                    IPA・JPCERT/CC・警察庁の公開情報を検索し、指定済みのOpenAIモデルで作成します。登録済みの会社・社員情報は送信しません。入力するテーマにも個人情報や社内情報を含めず、公開前に内容と出典を確認してください。
                  </p>
                  <label>
                    テーマ
                    <input
                      maxLength={500}
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                    />
                  </label>
                  <button
                    className="secondary"
                    disabled={busy || !topic.trim()}
                    onClick={() => void generate()}
                  >
                    AIで下書きを作成
                  </button>
                  {aiDrafts.map((m, i) => (
                    <article className="attachment-row" key={i}>
                      <h3>{m.title}</h3>
                      <p>{m.body}</p>
                      <p>{m.explanation}</p>
                      <a href={m.sourceUrl} target="_blank" rel="noreferrer">
                        参照元
                      </a>
                      <button
                        className="secondary"
                        onClick={() => setMaterial(m)}
                      >
                        編集欄へ取り込む
                      </button>
                    </article>
                  ))}
                </section>
                <section className="card module-form">
                  <h2>教材の追加・別バージョンの作成</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (await mutate("material", material))
                        setMaterial(emptyMaterial);
                    }}
                  >
                    <fieldset disabled={busy}>
                      <label>
                        種類
                        <select
                          value={material.kind}
                          onChange={(e) =>
                            setMaterial({
                              ...material,
                              kind: e.target.value as "quiz" | "phishing",
                              correct: e.target.value === "quiz" ? true : null,
                            })
                          }
                        >
                          <option value="quiz">○×問題</option>
                          <option value="phishing">メール訓練</option>
                        </select>
                      </label>
                      <label>
                        分野
                        <input
                          required
                          maxLength={80}
                          value={material.category}
                          onChange={(e) =>
                            setMaterial({
                              ...material,
                              category: e.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        タイトル・メール件名
                        <input
                          required
                          maxLength={200}
                          value={material.title}
                          onChange={(e) =>
                            setMaterial({ ...material, title: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        {material.kind === "quiz"
                          ? "問題文"
                          : "メール本文（URLは自動追加されます）"}
                        <textarea
                          required
                          maxLength={4000}
                          rows={4}
                          value={material.body}
                          onChange={(e) =>
                            setMaterial({ ...material, body: e.target.value })
                          }
                        />
                      </label>
                      {material.kind === "quiz" && (
                        <label>
                          正解
                          <select
                            value={String(material.correct)}
                            onChange={(e) =>
                              setMaterial({
                                ...material,
                                correct: e.target.value === "true",
                              })
                            }
                          >
                            <option value="true">○</option>
                            <option value="false">×</option>
                          </select>
                        </label>
                      )}
                      <label>
                        解説
                        <textarea
                          required
                          maxLength={4000}
                          rows={3}
                          value={material.explanation}
                          onChange={(e) =>
                            setMaterial({
                              ...material,
                              explanation: e.target.value,
                            })
                          }
                        />
                      </label>
                      <label>
                        出典URL
                        <input
                          required
                          type="url"
                          value={material.sourceUrl}
                          onChange={(e) =>
                            setMaterial({
                              ...material,
                              sourceUrl: e.target.value,
                            })
                          }
                        />
                      </label>
                      <button className="primary">下書きとして保存</button>
                    </fieldset>
                  </form>
                </section>
                <section className="card module-paper">
                  <h2>
                    教材一覧（公開中：○×
                    {
                      state.materials.filter(
                        (m) => m.kind === "quiz" && m.published,
                      ).length
                    }
                    問）
                  </h2>
                  {state.materials.map((m) => (
                    <details className="attachment-row" key={m.id}>
                      <summary>
                        {m.kind === "quiz" ? "○×" : "メール"} ／ {m.title} ／{" "}
                        {m.published ? "公開中" : "非公開"}
                      </summary>
                      <p>{m.body}</p>
                      {m.kind === "quiz" && (
                        <p>正解：{m.correct ? "○" : "×"}</p>
                      )}
                      <p>{m.explanation}</p>
                      <a href={m.source_url} target="_blank" rel="noreferrer">
                        出典
                      </a>
                      <div className="attachment-actions">
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void mutate("publish", {
                              id: m.id,
                              published: !m.published,
                            })
                          }
                        >
                          {m.published ? "非公開にする" : "確認して公開する"}
                        </button>
                        <button
                          className="secondary"
                          onClick={() =>
                            setMaterial({
                              kind: m.kind,
                              category: m.category,
                              title: m.title,
                              body: m.body,
                              correct: m.correct,
                              explanation: m.explanation,
                              sourceUrl: m.source_url,
                            })
                          }
                        >
                          別バージョンを作る
                        </button>
                      </div>
                    </details>
                  ))}
                </section>
              </>
            )}
            {busy && (
              <p role="status" className="education-working">
                処理しています…
              </p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
