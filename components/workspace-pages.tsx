"use client";
import { EvidencePanel, QuestionnairePanel } from "./attachment-panels";
import type {
  EvidenceEntry,
  QuestionEntry,
  WorkbookSource,
} from "../lib/preparation/workspace";
import { useState } from "react";
import { useWorkspaceSave } from "./use-workspace-save";
import {
  workspaceSchemas,
  sectionNames,
  type SectionName,
  type WorkspaceState,
} from "../lib/preparation/workspace";
import {
  ArrowRight,
  CalendarDays,
  Check,
  FileText,
  Plus,
  Search,
} from "lucide-react";
import {
  documentNames,
  isAvailable,
  labels,
  summarize,
  type Preparation,
  type DocumentJob,
} from "../lib/preparation/model";
export const additionalPages = [
  { id: "library", label: "資料ライブラリ" },
  { id: "regulations", label: "規程チェック" },
  { id: "evidence", label: "証跡" },
  { id: "schedule", label: "予定・お知らせ" },
  { id: "report", label: "レポート" },
  { id: "training", label: "社員向けの研修・確認" },
  { id: "questionnaire", label: "セキュリティ調査票" },
  { id: "declaration", label: "★1・★2の宣言" },
] as const;
export type AdditionalPage = (typeof additionalPages)[number]["id"];
type Props = {
  page: AdditionalPage;
  data: Preparation;
  onDocument: (job: DocumentJob) => void;
  onCreateDocument: () => void;
  onChecklist: (id?: string) => void;
  now: number;
  onPending: (value: boolean) => void;
  onRegulationCount: (count: number) => void;
};
const date = (s: string) =>
  new Date(s).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" });
function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="module-empty">
      <FileText size={26} />
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
function downloadCSV(name: string, rows: string[][]) {
  const csv =
    "\ufeff" +
    rows
      .map((row) =>
        row
          .map(
            (value) =>
              '"' +
              value.replaceAll('"', '""').replace(/^[=+@-]/, " '$&") +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function WorkspacePages({
  page,
  data,
  onDocument,
  onCreateDocument,
  onChecklist,
  now,
  onPending,
  onRegulationCount,
}: Props) {
  const [search, setSearch] = useState(""),
    [tab, setTab] = useState("all"),
    [selected, setSelected] = useState("");
  const [regulation, setRegulation] = useState("");
  const [evidence, setEvidence] = useState<EvidenceEntry[]>([]);
  const [plans, setPlans] = useState<
      { title: string; date: string; done: boolean }[]
    >([]),
    [planTitle, setPlanTitle] = useState(""),
    [planDate, setPlanDate] = useState("");
  const [training, setTraining] = useState<
      { title: string; person: string; done: boolean }[]
    >([]),
    [trainingTitle, setTrainingTitle] = useState(""),
    [person, setPerson] = useState("");
  const [questions, setQuestions] = useState<QuestionEntry[]>([]);
  const [workbook, setWorkbook] = useState<WorkbookSource | undefined>();
  const [declaration, setDeclaration] = useState(1),
    [checks, setChecks] = useState<string[]>([]);
  const [results, setResults] = useState<
    import("zod").infer<typeof workspaceSchemas.regulations>["results"]
  >([]);
  const [checking, setChecking] = useState(false),
    [checkError, setCheckError] = useState("");
  const section = sectionNames.includes(page as SectionName)
    ? (page as SectionName)
    : null;
  const payload =
    section === "evidence"
      ? { entries: evidence }
      : section === "schedule"
        ? { entries: plans }
        : section === "training"
          ? { entries: training }
          : section === "questionnaire"
            ? { entries: questions, ...(workbook ? { workbook } : {}) }
            : section === "declaration"
              ? { checks }
              : { text: regulation, results };
  function hydrate(state: WorkspaceState) {
    setEvidence(
      workspaceSchemas.evidence.parse(state.evidence?.data || { entries: [] })
        .entries,
    );
    setPlans(
      workspaceSchemas.schedule.parse(state.schedule?.data || { entries: [] })
        .entries,
    );
    setTraining(
      workspaceSchemas.training.parse(state.training?.data || { entries: [] })
        .entries,
    );
    setQuestions(
      workspaceSchemas.questionnaire.parse(
        state.questionnaire?.data || { entries: [] },
      ).entries,
    );
    setWorkbook(
      workspaceSchemas.questionnaire.parse(
        state.questionnaire?.data || { entries: [] },
      ).workbook,
    );
    setChecks(
      workspaceSchemas.declaration.parse(
        state.declaration?.data || { checks: [] },
      ).checks,
    );
    const source = workspaceSchemas.regulations.parse(
      state.regulations?.data || { text: "", results: [] },
    );
    setRegulation(source.text);
    setResults(source.results);
    onRegulationCount(
      source.results.filter((result) => result.status !== "covered").length,
    );
  }
  const persistence = useWorkspaceSave(section, payload, hydrate, onPending);
  async function runCheck(itemId: string) {
    if (checking) return;
    setChecking(true);
    setCheckError("");
    try {
      if (!(await persistence.save())) return;
      const r = await fetch("/api/regulations/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId,
          revision: persistence.revision(),
        }),
      });
      const value = await r.json();
      if (!r.ok) throw Error(value.error);
      await persistence.apply(value);
    } catch (e) {
      setCheckError(e instanceof Error ? e.message : "照合できませんでした。");
    } finally {
      setChecking(false);
    }
  }
  const workspaceFeedback = (
    <div className="workspace-save-status" role="status">
      {persistence.error ? (
        <>
          <span role="alert">{persistence.error}</span>
          <button className="secondary" onClick={() => void persistence.save()}>
            保存を再試行
          </button>
          <button
            className="text-button"
            onClick={() => {
              if (
                confirm(
                  "未保存の入力を破棄して、最新の保存内容を読み込みますか？",
                )
              )
                window.location.reload();
            }}
          >
            最新を読み込む
          </button>
        </>
      ) : (
        <span>
          {persistence.saving
            ? "DBに保存しています…"
            : persistence.dirty
              ? "変更を保存します…"
              : "DBに保存済み"}
        </span>
      )}
      {section && persistence.state[section] && (
        <button
          className="text-button"
          disabled={persistence.saving || checking}
          onClick={() => {
            if (
              confirm(
                "このページの登録内容をすべて削除します。元に戻せません。削除しますか？",
              )
            )
              void persistence.clear();
          }}
        >
          このページの登録内容を削除
        </button>
      )}
    </div>
  );
  if (!persistence.ready)
    return (
      <section className="card">
        <h2>{persistence.error || "保存内容を読み込んでいます…"}</h2>
        {persistence.error && (
          <button
            className="secondary"
            onClick={() => window.location.reload()}
          >
            再読み込み
          </button>
        )}
      </section>
    );
  const counts = summarize(data.items, data.answers),
    answers = new Map(data.answers.map((a) => [a.itemId, a.status]));
  const categories = [...new Set(data.items.map((item) => item.category))];
  const docs = data.documents.filter((doc) => isAvailable(doc, now));
  const selectedItem =
    data.items.find((item) => item.id === selected) || data.items[0];
  if (page === "library")
    return (
      <>
        <div className="module-toolbar">
          <div className="segmented">
            <button className="selected">作成した文書 {docs.length}</button>
          </div>
          <div className="module-search">
            <Search size={14} />
            <input
              aria-label="資料を検索"
              placeholder="資料名で探す"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button className="primary" onClick={onCreateDocument}>
            <Plus size={14} />
            文書をつくる
          </button>
        </div>
        <div className="module-columns">
          <section className="card module-table">
            <div className="module-table-heading">
              <span>資料名</span>
              <span>種類</span>
              <span>ダウンロード期限</span>
            </div>
            {docs
              .filter((doc) => documentNames[doc.kind].includes(search))
              .map((doc) => (
                <button
                  className="module-table-row"
                  key={doc.id}
                  onClick={() => onDocument(doc)}
                >
                  <span className="file-title">
                    <span className="file-badge">DOC</span>
                    {documentNames[doc.kind]}
                  </span>
                  <span className="status-pill">作成文書</span>
                  <span>
                    {date(doc.expiresAt)}
                    <ArrowRight size={13} />
                  </span>
                </button>
              ))}
            {!docs.length && (
              <Empty title="作成した資料はありません">
                文書作成で作った下書きを、期限内に確認・編集・ダウンロードできます。
              </Empty>
            )}
          </section>
          <aside>
            <section className="card module-info">
              <h2>資料の保管について</h2>
              <p>作成文書の編集・ダウンロード期限は作成開始から7日間です。</p>
              <p>
                原本ファイルの長期保管は行いません。必要な文書は期限内にご自身で保管してください。
              </p>
            </section>
          </aside>
        </div>
      </>
    );
  if (page === "regulations")
    return (
      <>
        {workspaceFeedback}
        {page === "regulations" && persistence.state.regulations?.expiresAt && (
          <p className="module-preview-note">
            規程本文・照合結果の削除期限：
            {date(persistence.state.regulations.expiresAt)}
          </p>
        )}
        <div className="module-stats">
          <div className="card">
            <span>確認対象の基準</span>
            <strong>
              {data.items.length}
              <small>基準</small>
            </strong>
          </div>
          <div className="card">
            <span>規程の照合結果</span>
            <strong>
              {results.length}
              <small>基準</small>
            </strong>
          </div>
        </div>
        <div className="module-columns equal">
          <section className="card module-paper">
            <div className="panel-heading">
              <h2>規程の内容</h2>
            </div>
            <label>
              規程の本文
              <textarea
                rows={18}
                placeholder="照合する規程の本文を入力してください。本文と照合結果は7日間で削除します。"
                disabled={checking}
                value={regulation}
                onChange={(e) => {
                  setRegulation(e.target.value);
                  setResults([]);
                }}
                maxLength={20000}
              />
            </label>
          </section>
          <section className="card module-paper">
            <div className="panel-heading">
              <h2>基準と見比べる</h2>
              <span>目標 {data.target ? `★${data.target}` : "未選択"}</span>
            </div>
            <select
              aria-label="確認する基準"
              value={selectedItem?.id || ""}
              onChange={(e) => setSelected(e.target.value)}
            >
              {data.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.id} {item.title}
                </option>
              ))}
            </select>
            {selectedItem ? (
              <>
                <div className="regulation-check-actions">
                  <p>
                    規程本文と選んだ基準をOpenAI（gpt-6.2-sol）へ送信します。個人情報・秘密情報は取り除いてください。
                  </p>
                  <button
                    className="primary"
                    disabled={
                      checking || persistence.saving || !regulation.trim()
                    }
                    onClick={() => void runCheck(selectedItem.id)}
                  >
                    {checking
                      ? "照合しています…"
                      : "保存して、この基準とAI照合"}
                  </button>
                  {checkError && <p role="alert">{checkError}</p>}
                </div>
                {results
                  .filter((result) => result.itemId === selectedItem.id)
                  .map((result) => (
                    <div className="regulation-result" key={result.itemId}>
                      <span className="status-pill">
                        {
                          {
                            covered: "対応する記述あり",
                            partial: "一部の記述あり",
                            missing: "記述が見つかりません",
                          }[result.status]
                        }
                      </span>
                      <p>{result.reason}</p>
                      {result.quote && <blockquote>{result.quote}</blockquote>}
                      {result.suggestion && (
                        <>
                          <h3>追記案</h3>
                          <p>{result.suggestion}</p>
                        </>
                      )}
                      <small>
                        AIの照合結果です。実際の運用・証跡と合わせて確認してください。
                      </small>
                    </div>
                  ))}
                <span className="reference-code">{selectedItem.id}</span>
                <h3>{selectedItem.title}</h3>
                <p className="criterion-copy">{selectedItem.description}</p>
                <button
                  className="secondary"
                  onClick={() => onChecklist(selectedItem.id)}
                >
                  チェックの回答を確認する
                  <ArrowRight size={14} />
                </button>
              </>
            ) : (
              <Empty title="目標を選んでください">
                目標の星に合わせた基準が表示されます。
              </Empty>
            )}
          </section>
        </div>
      </>
    );
  if (page === "evidence")
    return (
      <>
        {workspaceFeedback}
        <EvidencePanel
          entries={evidence}
          persistence={persistence}
          data={data}
        />
      </>
    );
  if (page === "schedule")
    return (
      <>
        {workspaceFeedback}
        <div className="module-toolbar">
          <div className="segmented">
            {[
              ["all", "これから"],
              ["done", "終わったもの"],
            ].map(([id, label]) => (
              <button
                key={id}
                className={tab === id ? "selected" : ""}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="module-columns">
          <section className="card module-table">
            {plans
              .filter((plan) => plan.done === (tab === "done"))
              .map((plan, index) => (
                <div className="plan-row" key={index}>
                  <span className="plan-date">
                    <CalendarDays size={18} />
                    {plan.date.replaceAll("-", "/")}
                  </span>
                  <b>{plan.title}</b>
                  <button
                    className="secondary"
                    onClick={() =>
                      setPlans(
                        plans.map((p) =>
                          p === plan ? { ...p, done: !p.done } : p,
                        ),
                      )
                    }
                  >
                    {plan.done ? "未完了に戻す" : "確認済みにする"}
                  </button>
                </div>
              ))}
            {!plans.some((plan) => plan.done === (tab === "done")) && (
              <Empty title="予定はありません">
                点検・更新など、準備に必要な予定をまとめます。
              </Empty>
            )}
          </section>
          <aside className="card module-form">
            <h2>予定を追加</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!planTitle.trim() || !planDate) return;
                setPlans([
                  ...plans,
                  { title: planTitle.trim(), date: planDate, done: false },
                ]);
                setPlanTitle("");
              }}
            >
              <label>
                予定
                <input
                  required
                  maxLength={120}
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                />
              </label>
              <label>
                日付
                <input
                  required
                  type="date"
                  value={planDate}
                  onChange={(e) => setPlanDate(e.target.value)}
                />
              </label>
              <button className="primary">登録する</button>
              <p>この画面ではメール・カレンダーへの通知は送信しません。</p>
            </form>
          </aside>
        </div>
      </>
    );
  if (page === "report")
    return (
      <>
        <div className="module-toolbar">
          <div className="segmented">
            <span className="selected">準備状況のまとめ</span>
          </div>
          <button
            className="secondary"
            onClick={() =>
              downloadCSV("milqa-準備状況.csv", [
                ["基準No.", "分野", "項目", "自己回答"],
                ...data.items.map((item) => [
                  item.id,
                  item.category,
                  item.title,
                  answers.has(item.id)
                    ? labels[answers.get(item.id)!]
                    : "未回答",
                ]),
              ])
            }
          >
            一覧をCSVで受け取る
          </button>
        </div>
        <div className="module-columns">
          <div>
            <div className="module-stats">
              <div className="card">
                <span>
                  目標 {data.target ? `★${data.target}` : "未選択"} の自己回答
                </span>
                <strong>
                  {counts.done}
                  <small>/ {data.items.length} 基準</small>
                </strong>
                <div className="mini-track">
                  <span
                    style={{
                      width: `${data.items.length ? (counts.done / data.items.length) * 100 : 0}%`,
                    }}
                  />
                </div>
              </div>
              <div className="card">
                <span>準備・確認が必要</span>
                <strong>
                  {data.items.length - counts.done}
                  <small>基準</small>
                </strong>
              </div>
            </div>
            <section className="card report-categories">
              <div className="panel-heading">
                <h2>分野ごとの準備状況</h2>
              </div>
              <div className="category-progress">
                {categories.map((name) => {
                  const group = data.items.filter(
                      (item) => item.category === name,
                    ),
                    done = group.filter(
                      (item) => answers.get(item.id) === "done",
                    ).length;
                  return (
                    <div className="category-progress-row" key={name}>
                      <span>{name}</span>
                      <div className="mini-track">
                        <span
                          style={{ width: `${(done / group.length) * 100}%` }}
                        />
                      </div>
                      <small>
                        {done}/{group.length}
                      </small>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
          <aside className="card module-info">
            <h2>準備状況のまとめ</h2>
            <p>
              対象{data.items.length}基準のうち、{counts.done}
              基準を「できている」と回答しています。
            </p>
            <h3>これから確認すること</h3>
            <p>
              未回答 {counts.unanswered}基準・わからない {counts.unknown}
              基準・一部できている {counts.partial}基準・できていない{" "}
              {counts.todo}基準
            </p>
            <button className="primary" onClick={() => onChecklist()}>
              チェックリストへ
              <ArrowRight size={14} />
            </button>
            <p className="disclaimer">
              自己回答にもとづく整理です。審査の合否・認定取得を示すものではありません。
            </p>
          </aside>
        </div>
      </>
    );
  if (page === "training")
    return (
      <>
        {workspaceFeedback}
        <div className="module-stats">
          <div className="card">
            <span>研修・確認</span>
            <strong>
              {training.length}
              <small>件</small>
            </strong>
          </div>
          <div className="card">
            <span>管理者が記録した完了</span>
            <strong>
              {training.filter((t) => t.done).length}
              <small>件</small>
            </strong>
          </div>
        </div>
        <div className="module-columns">
          <section className="card module-table">
            {training.map((item, index) => (
              <div className="training-row" key={index}>
                <span className="status-pill">
                  {item.done ? "完了" : "これから"}
                </span>
                <div>
                  <b>{item.title}</b>
                  <small>{item.person}</small>
                </div>
                <button
                  className="secondary"
                  onClick={() =>
                    setTraining(
                      training.map((t, n) =>
                        n === index ? { ...t, done: !t.done } : t,
                      ),
                    )
                  }
                >
                  {item.done ? "未完了に戻す" : "完了を記録"}
                </button>
              </div>
            ))}
            {!training.length && (
              <Empty title="研修・確認はまだありません">
                社員に確認してもらう内容と、その状況をまとめます。
              </Empty>
            )}
          </section>
          <aside className="card module-form">
            <h2>研修・確認を登録</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!trainingTitle.trim() || !person.trim()) return;
                setTraining([
                  ...training,
                  {
                    title: trainingTitle.trim(),
                    person: person.trim(),
                    done: false,
                  },
                ]);
                setTrainingTitle("");
                setPerson("");
              }}
            >
              <label>
                タイトル
                <input
                  maxLength={120}
                  required
                  value={trainingTitle}
                  onChange={(e) => setTrainingTitle(e.target.value)}
                />
              </label>
              <label>
                対象者
                <input
                  required
                  maxLength={80}
                  value={person}
                  onChange={(e) => setPerson(e.target.value)}
                />
              </label>
              <button className="primary">登録する</button>
              <p>
                社員への配信はまだ行いません。完了状況は管理者が記録します。
              </p>
            </form>
          </aside>
        </div>
      </>
    );
  if (page === "questionnaire")
    return (
      <>
        {workspaceFeedback}
        <QuestionnairePanel
          entries={questions}
          workbook={workbook}
          setEntries={setQuestions}
          persistence={persistence}
        />
      </>
    );
  return (
    <>
      {workspaceFeedback}
      <div className="module-toolbar">
        <div className="segmented">
          {[1, 2].map((n) => (
            <button
              key={n}
              className={declaration === n ? "selected" : ""}
              onClick={() => setDeclaration(n)}
            >
              ★{n} {n === 1 ? "一つ星" : "二つ星"}
            </button>
          ))}
        </div>
      </div>
      <div className="module-columns">
        <section className="card module-paper">
          <div className="panel-heading">
            <h2>申し込みまでの準備</h2>
            <span>SECURITY ACTION</span>
          </div>
          {[
            "目指す宣言の内容を確認する",
            "IPAの公式案内で最新の条件を確認する",
            "自社の対策と必要な書類を確認する",
            "公式の申し込み先で手続きを進める",
            "受け付け結果とロゴの利用条件を確認する",
          ].map((text, index) => (
            <label className="declaration-row" key={text}>
              <input
                type="checkbox"
                checked={checks.includes(`${declaration}-${index}`)}
                onChange={(e) =>
                  setChecks(
                    e.target.checked
                      ? [...checks, `${declaration}-${index}`]
                      : checks.filter((c) => c !== `${declaration}-${index}`),
                  )
                }
              />
              <span className="workflow-number">{index + 1}</span>
              <b>{text}</b>
            </label>
          ))}
        </section>
        <aside>
          <section className="card module-info">
            <h2>自己宣言の準備を進める</h2>
            <p>
              milqa.でのチェックと、IPAでの公式な自己宣言手続きは別です。チェックを入れても宣言完了にはなりません。
            </p>
            <button className="primary" onClick={() => onChecklist()}>
              対策のチェックを確認する
              <ArrowRight size={14} />
            </button>
          </section>
          <section className="card module-info">
            <h2>最新の手続き</h2>
            <p>
              申込条件・手順・ロゴの利用条件は、IPAの公式案内で確認してください。
            </p>
            <a
              className="secondary"
              href="https://www.ipa.go.jp/security/security-action/"
              target="_blank"
              rel="noreferrer"
            >
              IPAの公式案内を開く ↗
            </a>
          </section>
        </aside>
      </div>
    </>
  );
}
