"use client";
import {
  WorkspaceBanner,
  WorkspaceStat,
  WorkspaceEmpty,
  WorkspaceCalendar,
  categoryPalette,
  categoryInk,
} from "./workspace-ui";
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
  BookOpen,
  ClipboardCheck,
  FolderCheck,
  ChartNoAxesColumn,
  Clock,
  Download,
} from "lucide-react";
import {
  documentNames,
  isAvailable,
  labels,
  summarize,
  type Preparation,
  type DocumentJob,
  type DocumentKind,
  type AnswerStatus,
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
  onCreateDocument: (kind?: DocumentKind) => void;
  onQuestionnaire: () => void;
  onChecklist: (id?: string, status?: AnswerStatus | "unanswered") => void;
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
  onQuestionnaire,
  onChecklist,
  now,
  onPending,
  onRegulationCount,
}: Props) {
  const [search, setSearch] = useState(""),
    [tab, setTab] = useState("all"),
    [selected, setSelected] = useState("");
  const [calendarDay, setCalendarDay] = useState("");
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
        <WorkspaceBanner
          title="資料ライブラリ"
          description="作成した文書とセキュリティ調査票を、ここでまとめて確認できます。"
          icon={BookOpen}
        >
          <button className="secondary" onClick={onQuestionnaire}>
            セキュリティ調査票 →
          </button>
          <button className="primary" onClick={() => onCreateDocument()}>
            ＋ 文書をつくる
          </button>
        </WorkspaceBanner>
        <div className="module-toolbar">
          <div className="segmented">
            <button className="selected">
              作成した文書 <b>{docs.length}</b>
            </button>
            <button onClick={onQuestionnaire}>セキュリティ調査票</button>
          </div>
          <div className="module-search">
            <Search size={18} />
            <input
              aria-label="資料を検索"
              placeholder="資料名で探す"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="module-columns library-columns">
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
                    <small className="expiry-days">
                      あと
                      {Math.max(
                        1,
                        Math.ceil((Date.parse(doc.expiresAt) - now) / 86400000),
                      )}
                      日
                    </small>
                    <ArrowRight size={16} />
                  </span>
                </button>
              ))}
            {!docs.filter((doc) => documentNames[doc.kind].includes(search))
              .length && (
              <WorkspaceEmpty
                title={
                  search
                    ? "該当する資料はありません"
                    : "作成した資料はありません"
                }
              >
                文書作成で作った下書きを、期限内に確認・編集・ダウンロードできます。
              </WorkspaceEmpty>
            )}
            <div className="library-suggestions">
              <h3>ほかにつくれる文書</h3>
              {(Object.keys(documentNames) as DocumentKind[])
                .filter((kind) => !docs.some((d) => d.kind === kind))
                .map((kind) => (
                  <button key={kind} onClick={() => onCreateDocument(kind)}>
                    <span className="file-badge">DOC</span>
                    <span>{documentNames[kind]}</span>
                    <b>＋ つくる</b>
                  </button>
                ))}
            </div>
            <div className="workspace-tip">
              <span aria-hidden="true">★</span>
              <p>
                文書は「書類をつくる」で、チェックの回答をもとに下書きできます。
              </p>
            </div>
          </section>
          <aside className="card module-info library-retention">
            <h2>資料の保管について</h2>
            <p>
              <span className="stat-symbol peach">
                <Clock size={19} />
              </span>
              <span>
                作成文書の編集・ダウンロード期限は、作成開始から
                <strong>7日間</strong>です。
              </span>
            </p>
            <p>
              <span className="stat-symbol green">
                <Download size={19} />
              </span>
              <span>
                原本ファイルの長期保管は行いません。必要な文書は期限内にご自身で保管してください。
              </span>
            </p>
          </aside>
        </div>
      </>
    );
  if (page === "regulations")
    return (
      <>
        <WorkspaceBanner
          title="規程チェック"
          description="社内規程の本文と、目標の星の基準を見比べます。規程の本文と照合結果は7日間で削除します。"
          icon={ClipboardCheck}
        />
        <div className="workspace-stat-grid">
          <WorkspaceStat
            label="確認対象の基準"
            value={
              <>
                {data.items.length}
                <small>基準</small>
              </>
            }
            note={`目標 ${data.target ? `★${data.target}` : "未選択"}`}
          />
          <WorkspaceStat
            label="規程の照合結果"
            value={
              <>
                {results.length}
                <small>基準</small>
              </>
            }
            symbol="✓"
            tone="green"
            note={
              results.length
                ? "選択した基準ごとに確認できます"
                : "まだ照合していません"
            }
          />
          <WorkspaceStat
            label="保存状態"
            value={
              persistence.error
                ? "要確認"
                : persistence.saving
                  ? "保存中"
                  : persistence.dirty
                    ? "未保存"
                    : "保存済み"
            }
            symbol="↺"
            tone="blue"
            note="入力内容はDBに保存されます"
          />
        </div>
        {(persistence.error || persistence.state.regulations) &&
          workspaceFeedback}
        {persistence.state.regulations?.expiresAt && (
          <p className="module-preview-note">
            規程本文・照合結果の削除期限：
            {date(persistence.state.regulations.expiresAt)}
          </p>
        )}
        <div className="module-columns equal regulation-columns">
          <section className="card module-paper regulation-source">
            <div className="panel-heading">
              <h2>規程の内容</h2>
              <span>{regulation.length.toLocaleString()}文字</span>
            </div>
            <label>
              規程の本文
              <textarea
                rows={22}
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
            <p className="regulation-input-tip">
              ★　就業規則や情報管理規程など、該当する章だけを貼り付けると照合しやすくなります。
            </p>
          </section>
          <section className="card module-paper regulation-comparison">
            <div className="panel-heading">
              <h2>基準と見比べる</h2>
              <span className="target-pill">
                目標 {data.target ? `★${data.target}` : "未選択"}
              </span>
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
                <div className="regulation-criterion">
                  <span className="reference-code">{selectedItem.id}</span>
                  <h3>{selectedItem.title}</h3>
                  <p>{selectedItem.description}</p>
                  <button onClick={() => onChecklist(selectedItem.id)}>
                    チェックの回答を確認する →
                  </button>
                </div>
                {results
                  .filter((r) => r.itemId === selectedItem.id)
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
                {!results.some((r) => r.itemId === selectedItem.id) && (
                  <WorkspaceEmpty title="照合結果はここに表示されます">
                    規程の本文を入力して、AI照合を実行してください。
                  </WorkspaceEmpty>
                )}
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
                      : "保存して、この基準とAI照合 →"}
                  </button>
                  {checkError && <p role="alert">{checkError}</p>}
                </div>
              </>
            ) : (
              <WorkspaceEmpty title="目標を選んでください">
                目標の星に合わせた基準が表示されます。
              </WorkspaceEmpty>
            )}
          </section>
        </div>
      </>
    );
  if (page === "evidence")
    return (
      <>
        <WorkspaceBanner
          title="証跡"
          description="対策を確認するための資料・記録を、基準ごとに整理します。添付は1件10MBまで、7日後に自動削除されます。"
          icon={FolderCheck}
        >
          {workspaceFeedback}
        </WorkspaceBanner>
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
        <WorkspaceBanner
          title="予定・お知らせ"
          description="点検・更新の予定と、社員への研修・確認をまとめます。"
          icon={CalendarDays}
        >
          <a className="primary" href="/education">
            社員向けの研修・確認 →
          </a>
        </WorkspaceBanner>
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
          {workspaceFeedback}
        </div>
        <div className="module-columns">
          <section className="card module-table schedule-calendar-panel">
            <WorkspaceCalendar
              now={now}
              entries={plans.filter((p) => p.done === (tab === "done"))}
              selected={calendarDay}
              onSelect={(day) => {
                setCalendarDay(day);
                if (day) setPlanDate(day);
              }}
            />
            {plans
              .filter(
                (plan) =>
                  plan.done === (tab === "done") &&
                  (!calendarDay || plan.date === calendarDay),
              )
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
            {!plans.some(
              (plan) =>
                plan.done === (tab === "done") &&
                (!calendarDay || plan.date === calendarDay),
            ) && (
              <WorkspaceEmpty
                kind="calendar"
                title={
                  calendarDay
                    ? "選択した日の予定はありません"
                    : "予定はありません"
                }
              >
                点検・更新など、準備に必要な予定をまとめます。
              </WorkspaceEmpty>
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
                  placeholder="例：パスワードの定期確認"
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
        <WorkspaceBanner
          title="レポート"
          description="チェックの自己回答から、準備状況をまとめます。"
          icon={ChartNoAxesColumn}
        >
          <button
            className="secondary"
            onClick={() =>
              downloadCSV("milqa-準備状況.csv", [
                ["基準No.", "分野", "項目", "自己回答"],
                ...data.items.map((i) => [
                  i.id,
                  i.category,
                  i.title,
                  answers.has(i.id) ? labels[answers.get(i.id)!] : "未回答",
                ]),
              ])
            }
          >
            一覧をCSVで受け取る ↓
          </button>
        </WorkspaceBanner>
        <div className="workspace-stat-grid">
          <WorkspaceStat
            label={`目標 ${data.target ? `★${data.target}` : "未選択"} の自己回答`}
            value={
              <>
                {counts.done}
                <small>/ {data.items.length} 基準</small>
              </>
            }
            note="「できている」の数"
          />
          <WorkspaceStat
            label="準備・確認が必要"
            value={
              <>
                {data.items.length - counts.done}
                <small>基準</small>
              </>
            }
            note={`未回答 ${counts.unanswered}・わからない ${counts.unknown}`}
            symbol="!"
            tone="peach"
          />
          <WorkspaceStat
            label="回答した基準"
            value={
              <>
                {data.items.length - counts.unanswered}
                <small>/ {data.items.length} 基準</small>
              </>
            }
            note="チェックを進めると更新されます"
            symbol="✓"
            tone="green"
          />
        </div>
        <div className="module-columns report-reference-columns">
          <section className="card report-categories">
            <h2>回答の内訳</h2>
            <div
              className="report-answer-track"
              role="img"
              aria-label={`できている${counts.done}、一部できている${counts.partial}、できていない${counts.todo}、わからない${counts.unknown}、未回答${counts.unanswered}`}
            >
              {(
                ["done", "partial", "todo", "unknown", "unanswered"] as const
              ).map((k) => (
                <span
                  key={k}
                  className={k}
                  style={{
                    width: `${data.items.length ? (counts[k] / data.items.length) * 100 : 0}%`,
                  }}
                />
              ))}
            </div>
            <div className="report-answer-legend">
              {(
                ["done", "partial", "todo", "unknown", "unanswered"] as const
              ).map((k) => (
                <span key={k}>
                  <i className={k} />
                  {k === "unanswered" ? "未回答" : labels[k]} {counts[k]}
                </span>
              ))}
            </div>
            <h2 className="report-category-title">分野ごとの準備状況</h2>
            <div className="category-progress">
              {categories.map((name, n) => {
                const group = data.items.filter((i) => i.category === name),
                  done = group.filter(
                    (i) => answers.get(i.id) === "done",
                  ).length;
                return (
                  <div
                    className="category-progress-row"
                    key={name}
                    style={
                      {
                        "--category-color": categoryInk[n % 6],
                      } as React.CSSProperties
                    }
                  >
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
          <aside className="card module-info report-summary">
            <span className="summary-label">準備状況のまとめ</span>
            <p>
              対象{data.items.length}基準のうち、
              <strong>{counts.done}基準</strong>
              を「できている」と回答しています。
            </p>
            <h3>これから確認すること</h3>
            {(["unanswered", "unknown", "partial", "todo"] as const).map(
              (k) => (
                <button
                  key={k}
                  className={k === "unknown" ? "attention" : ""}
                  onClick={() => onChecklist(undefined, k)}
                >
                  <span>{k === "unanswered" ? "未回答" : labels[k]}</span>
                  <b>{counts[k]}</b>
                </button>
              ),
            )}
            <button className="primary" onClick={() => onChecklist()}>
              チェックリストへ →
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
      <section className="card module-paper">
        <h2>社員向けの研修・訓練</h2>
        <p>社員管理、クイズ、メール訓練と結果を確認できます。</p>
        <a className="primary" href="/education">
          研修・訓練を開く
        </a>
      </section>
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
