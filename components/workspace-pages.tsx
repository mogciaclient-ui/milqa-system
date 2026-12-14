"use client";
import {
  WorkspaceBanner,
  WorkspaceStat,
  WorkspaceEmpty,
  WorkspaceCalendar,
} from "./workspace-ui";
import { EvidencePanel, QuestionnairePanel } from "./attachment-panels";
import type {
  EvidenceEntry,
  QuestionEntry,
  ScopeData,
  WorkbookSource,
} from "../lib/preparation/workspace";
import {
  scopeQuestionsFor,
  scopeUnitLabels,
  scopeUnitOfficial,
  scopeUnits,
} from "../lib/preparation/scope";
import { useEffect, useState } from "react";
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
  Clock,
  Download,
  Flag,
  ShieldCheck,
} from "lucide-react";
import { guidanceFor } from "../lib/preparation/guidance";
import { criterionHeading } from "./criterion-guide";
import { RegistrationPanel } from "./registration-panel";
import {
  latestRecord,
  nextDueOf,
  renewalStartOf,
  type RegistrationRecord,
} from "../lib/preparation/registration";
import {
  papers,
  papersFor,
  paperCriteria,
  paperState,
  paperStatusLabels,
} from "../lib/preparation/papers";
import {
  periodicChecks,
  periodicIdOf,
  periodicPlanTitle,
  suggestedDate,
} from "../lib/preparation/periodic";
import {
  documentNames,
  isAvailable,
  statusLabel,
  statusesFor,
  type Preparation,
  type DocumentJob,
  type DocumentKind,
  type AnswerStatus,
} from "../lib/preparation/model";
export const additionalPages = [
  { id: "papers", label: "規程・書類" },
  { id: "scope", label: "はじめに" },
  { id: "confirm", label: "確認・宣言" },
  { id: "library", label: "保管庫" },
  { id: "regulations", label: "今ある規程と照合" },
  { id: "evidence", label: "証拠をそろえる" },
  { id: "schedule", label: "予定・お知らせ" },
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
  /** 「必要な書類」から照合を始めるときの基準 */
  regulationItem?: { id: string; nonce: number };
  onRegulation: (id: string) => void;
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
  regulationItem,
  onRegulation,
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
  const [scope, setScope] = useState<ScopeData>({ answers: {} });
  const [records, setRecords] = useState<RegistrationRecord[]>([]);
  const [workbook, setWorkbook] = useState<WorkbookSource | undefined>();
  const [declaration, setDeclaration] = useState(1),
    [checks, setChecks] = useState<string[]>([]);
  const [results, setResults] = useState<
    import("zod").infer<typeof workspaceSchemas.regulations>["results"]
  >([]);
  const [candidateDates, setCandidateDates] = useState<Record<string, string>>(
    {},
  );
  const [evidenceFilter, setEvidenceFilter] = useState("all"),
    [evidencePreset, setEvidencePreset] = useState<
      { item: string; nonce: number } | undefined
    >();
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState("");
  async function exportAssessment() {
    setExporting(true);
    setExportError("");
    try {
      const r = await fetch("/api/assessment/export", { method: "POST" });
      if (!r.ok) throw Error((await r.json()).error);
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download =
        decodeURIComponent(
          /filename\*=UTF-8''([^;]+)/.exec(
            r.headers.get("Content-Disposition") || "",
          )?.[1] || "",
        ) || "アセスメントシート_★3.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "書き出せませんでした。");
    } finally {
      setExporting(false);
    }
  }
  const [checking, setChecking] = useState(false),
    [checkError, setCheckError] = useState("");
  useEffect(() => {
    if (regulationItem) setSelected(regulationItem.id);
  }, [regulationItem]);
  // 「確認・宣言」の画面は registration 欄（宣言・登録の記録）を保存する
  const section =
    page === "confirm"
      ? "registration"
      : sectionNames.includes(page as SectionName)
        ? (page as SectionName)
        : null;
  const payload =
    section === "registration"
      ? { records }
      : section === "scope"
        ? scope
        : section === "evidence"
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
    setRecords(
      workspaceSchemas.registration.parse(
        state.registration?.data || { records: [] },
      ).records,
    );
    setScope(
      workspaceSchemas.scope.parse(state.scope?.data || { answers: {} }),
    );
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
  const docs = data.documents.filter((doc) => isAvailable(doc, now));
  const selectedItem =
    data.items.find((item) => item.id === selected) || data.items[0];
  if (page === "papers") {
    const titles = new Map(data.items.map((i) => [i.id, i.title]));
    const required = papersFor(data.target);
    const states = required.map((paper) => ({
      paper,
      ...paperState(paper, data.answers, data.target),
    }));
    const ready = states.filter((s) => s.status === "ready").length;
    if (data.target !== 3 && data.target !== 4)
      return (
        <WorkspaceEmpty title="★3・★4で使う一覧です">
          目標を★3か★4にすると、公式で「文書名」を聞かれる書類の一覧が出ます。★1・★2では「今ある規程と照合」「書類をつくる」を使ってください。
        </WorkspaceEmpty>
      );
    return (
      <>
        <WorkspaceBanner
          title={`★${data.target}で「文書名」を聞かれる書類を、そろえます`}
          description={`チェックの回答欄に「○○の文書名を回答してください」が出てくる基準は${states.reduce((n, s) => n + s.rows.length, 0)}個あります（★${data.target}）。似たものをまとめると、書類は${required.length}種類です。社内にある規程は照合し、ない書類は下書きして、文書名をチェックの回答欄に書きます。`}
          icon={FileText}
        />
        <div className="workspace-stat-grid">
          <WorkspaceStat
            label="必要な書類"
            value={
              <>
                {required.length}
                <small>種類</small>
              </>
            }
            note="1つの書類で、いくつかの基準に答えられます"
          />
          <WorkspaceStat
            label="文書名が書けている"
            value={
              <>
                {ready}
                <small>/{required.length}</small>
              </>
            }
            symbol="✓"
            tone="green"
            note="チェックの回答欄に文書名があるもの"
          />
          <WorkspaceStat
            label="まだない・未確認"
            value={
              <>
                {required.length - ready}
                <small>種類</small>
              </>
            }
            symbol="!"
            tone="blue"
            note="照合するか、下書きから"
          />
        </div>
        <div className="papers-layout">
          <section className="card papers-list">
            {states.map(({ paper, status, names, next, rows, allNa }) => (
              <details className={`paper-row ${status}`} key={paper.key}>
                <summary>
                  <span className="paper-name">
                    <b>{paper.name}</b>
                    <small>{paper.note}</small>
                  </span>
                  <span className="paper-criteria">{rows.length}基準</span>
                  <span className={`paper-status ${status}`}>
                    {allNa ? "対象外" : paperStatusLabels[status]}
                  </span>
                  <span className="paper-names">
                    {names.length ? names.join("／") : "—"}
                  </span>
                </summary>
                <div className="paper-detail">
                  <ul>
                    {rows.map((r) => (
                      <li key={r.id}>
                        <button
                          className="text-button"
                          onClick={() => onChecklist(r.id)}
                        >
                          {criterionHeading(r.id, titles.get(r.id) || "")}
                        </button>
                        <span
                          className={
                            r.status === "na"
                              ? "muted"
                              : r.documentName
                                ? "paper-filled"
                                : "paper-empty"
                          }
                        >
                          {r.status === "na"
                            ? "対象外"
                            : r.documentName || "文書名がまだ書かれていません"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="paper-actions">
                    <button
                      className="secondary"
                      onClick={() => onRegulation(next || rows[0].id)}
                    >
                      社内にある規程と照合する →
                    </button>
                    <button
                      className="secondary"
                      onClick={() => onCreateDocument(paper.kind)}
                    >
                      ないので下書きする →
                    </button>
                    {next && (
                      <button
                        className="primary"
                        onClick={() => onChecklist(next)}
                      >
                        文書名を回答欄に書く →
                      </button>
                    )}
                  </div>
                </div>
              </details>
            ))}
          </section>
          <aside className="card module-info papers-howto">
            <h2>すすめ方</h2>
            <ol>
              <li>
                <b>社内にある書類は「照合」</b>
                就業規則などを貼り付けると、基準に足りない記述を探します。
              </li>
              <li>
                <b>ない書類は「下書き」</b>
                チェックの回答をもとに、milqa.が下書きします。会社の実際に合わせて直してください。
              </li>
              <li>
                <b>最後に「文書名」を回答欄へ</b>
                「情報セキュリティ管理規程
                第3条」のように書くと、この一覧が「文書名あり」になります。
              </li>
            </ol>
            <p className="muted">
              作った書類の編集・ダウンロードは作成から7日間です。できたものは「保管庫」から、期限内に受け取ってください。
            </p>
          </aside>
        </div>
      </>
    );
  }
  if (page === "library")
    return (
      <>
        <WorkspaceBanner
          title="保管庫"
          description="作成した書類とセキュリティ調査票を、ここでまとめて確認できます。"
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
          title="今ある規程と照合"
          description="社内にある規程の本文と、目標の星の基準を見比べます。規程の本文と照合結果は7日間で削除します。"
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
              {data.target === 3 || data.target === 4 ? (
                <>
                  {papersFor(data.target).map((paper) => (
                    <optgroup key={paper.key} label={`書類：${paper.name}`}>
                      {paperCriteria(paper, data.target).map((id) => (
                        <option key={id} value={id}>
                          {id}{" "}
                          {data.items.find((i) => i.id === id)?.title || ""}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <optgroup label="そのほかの基準">
                    {data.items
                      .filter(
                        (item) =>
                          !papers.some((p) =>
                            paperCriteria(p, data.target).includes(item.id),
                          ),
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.id} {item.title}
                        </option>
                      ))}
                  </optgroup>
                </>
              ) : (
                data.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id} {item.title}
                  </option>
                ))
              )}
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
  if (page === "scope") {
    const required = scopeQuestionsFor(scope.unit);
    const answered = required.filter((q) => scope.answers[q.id]?.trim()).length;
    return (
      <>
        <WorkspaceBanner
          title="はじめに：範囲を決める"
          description="チェックの前に、★を取る単位と「どこまでを守るか」を決めます。ここで決めた範囲が、すべての基準の前提になります。答えは公式のアセスメントシートの「適用範囲に関する質問事項」に入ります。"
          icon={Flag}
        >
          {workspaceFeedback}
        </WorkspaceBanner>
        <section className="card scope-card">
          <div className="scope-heading">
            <span className="scope-number">1</span>
            <div>
              <h2>★を取る単位は、どれですか？</h2>
              <p>
                基本は「会社まるごと」です。それ以外は、★3確認責任者に妥当かどうかを確認してもらう必要があります。
              </p>
            </div>
          </div>
          <div className="scope-units" role="radiogroup" aria-label="取得単位">
            {scopeUnits.map((unit) => (
              <label
                key={unit}
                className={
                  scope.unit === unit ? "scope-unit selected" : "scope-unit"
                }
              >
                <input
                  type="radio"
                  name="scope-unit"
                  checked={scope.unit === unit}
                  onChange={() => setScope({ ...scope, unit })}
                />
                <span>
                  <b>{scopeUnitLabels[unit].label}</b>
                  <small>{scopeUnitLabels[unit].note}</small>
                </span>
              </label>
            ))}
          </div>
          <details className="criterion-guide-more">
            <summary>公式の質問</summary>
            <p className="criterion-guide-official">{scopeUnitOfficial}</p>
          </details>
        </section>
        <p className="scope-progress">
          答えた質問 <b>{answered}</b> / {required.length}
          {!scope.unit && "（まず単位を選んでください）"}
        </p>
        {required.map((q) => (
          <section className="card scope-card" key={q.id}>
            <div className="scope-heading">
              <span className="scope-number">{q.id}</span>
              <div>
                <h2>{q.question}</h2>
                <p>{q.hint}</p>
              </div>
            </div>
            <textarea
              aria-label={`質問${q.id}の答え`}
              rows={3}
              maxLength={4000}
              value={scope.answers[q.id] || ""}
              placeholder={`例：${q.example}`}
              onChange={(e) =>
                setScope({
                  ...scope,
                  answers: { ...scope.answers, [q.id]: e.target.value },
                })
              }
            />
            <details className="criterion-guide-more">
              <summary>公式の質問</summary>
              <p className="criterion-guide-official">{q.official}</p>
            </details>
          </section>
        ))}
        <section className="card scope-next">
          <p>答え終わったら、チェックリストに進みましょう。</p>
          <button className="primary" onClick={() => onChecklist()}>
            チェックリストへ →
          </button>
        </section>
      </>
    );
  }
  if (page === "confirm") {
    const scopeData = persistence.state.scope
      ? workspaceSchemas.scope.parse(persistence.state.scope.data)
      : { answers: {} };
    const scopeMissing = scopeQuestionsFor(scopeData.unit).filter(
      (q) => !scopeData.answers[q.id]?.trim(),
    ).length;
    const byId = new Map(data.answers.map((a) => [a.itemId, a]));
    const unanswered = data.items.filter((i) => !byId.has(i.id));
    const unknown = data.items.filter(
      (i) => byId.get(i.id)?.status === "unknown",
    );
    // 回答欄が空：「できている」「まだ」なのに、公式の質問事項への答えがない
    const emptyField = data.items.filter((i) => {
      const a = byId.get(i.id);
      const questions = guidanceFor(i.id).official?.questions || [];
      if (!a || !["done", "todo"].includes(a.status) || !questions.length)
        return false;
      const d = a.details || {};
      return !(
        (d.texts || []).some((t) => t.trim()) ||
        d.frequency?.trim() ||
        d.lastDate
      );
    });
    // 直近の実施日が1年以上前
    const yearAgo = new Date(now - 365 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    const stale = data.items.filter((i) => {
      const d = byId.get(i.id)?.details?.lastDate;
      return d && d < yearAgo;
    });
    const naItems = data.items.filter((i) => byId.get(i.id)?.status === "na");
    const checks = [
      {
        title: "もれがない",
        official: "網羅性",
        ok: !unanswered.length && !unknown.length && !scopeMissing,
        detail: `未回答 ${unanswered.length}・わからない ${unknown.length}・はじめにの未回答 ${scopeMissing}`,
        items: [...unanswered, ...unknown],
      },
      {
        title: "聞かれたことに答えている",
        official: "正確性",
        ok: !emptyField.length,
        detail: `回答欄が空の基準 ${emptyField.length}`,
        items: emptyField,
      },
      {
        title: "情報が新しい",
        official: "適時性",
        ok: !stale.length,
        detail: `直近の実施日が1年以上前 ${stale.length}`,
        items: stale,
      },
      {
        title: "答えが食い違っていない",
        official: "一貫性",
        ok: null,
        detail: `自動では判断できません。対象外にした${naItems.length}件の理由が、はじめにの範囲と合っているかを見直してください`,
        items: naItems,
      },
    ];
    return (
      <>
        <WorkspaceBanner
          title="確認・宣言"
          description={
            data.target === 4
              ? "★4は「第三者評価」です。公式のアセスメントシートを書き出して評価機関の評価を受け、適合と判断されたら経営層が宣言します。登録後も、毎年の自己評価結果の提出が必要です。"
              : "★3は「専門家の確認付きの自己評価」です。公式のアセスメントシートを書き出して★3確認責任者に確認してもらい、署名をもらったら経営層が宣言します。"
          }
          icon={ShieldCheck}
        />
        <section className="card confirm-checks">
          <h2>依頼する前に：確認責任者が見る4つの観点</h2>
          <p className="confirm-note">
            自己評価等ガイドの表3（網羅性・正確性・適時性・一貫性）に沿って、milqa.が先に点検します。
          </p>
          <div className="confirm-grid">
            {checks.map((c) => (
              <div
                key={c.title}
                className={
                  c.ok === null
                    ? "confirm-check manual"
                    : c.ok
                      ? "confirm-check ok"
                      : "confirm-check ng"
                }
              >
                <b>
                  {c.ok === null ? "・" : c.ok ? "✓" : "!"} {c.title}
                  <small>{c.official}</small>
                </b>
                <span>{c.detail}</span>
                {c.items.slice(0, 6).map((i) => (
                  <button
                    key={i.id}
                    className="text-button"
                    onClick={() => onChecklist(i.id)}
                  >
                    {i.id} を開く →
                  </button>
                ))}
                {c.items.length > 6 && (
                  <small>ほか {c.items.length - 6} 件</small>
                )}
              </div>
            ))}
          </div>
        </section>
        <section className="card confirm-steps">
          <div className="confirm-step current">
            <span className="scope-number">1</span>
            <div>
              <b>公式のアセスメントシートを書き出す</b>
              <p>
                回答・回答欄・はじめに（適用範囲）の答えを、公式の様式（SCS-410AP）に入れたExcelをダウンロードします。署名・確認日・宣言日の欄は空けてあります。
              </p>
              {exportError && <p role="alert">{exportError}</p>}
            </div>
            <button
              className="primary"
              disabled={exporting || (data.target !== 3 && data.target !== 4)}
              onClick={() => void exportAssessment()}
            >
              <Download size={16} />{" "}
              {exporting ? "書き出しています…" : "Excelで書き出す"}
            </button>
          </div>
          {data.target !== 3 && data.target !== 4 && (
            <p className="confirm-note">
              書き出しは、目標が★3か★4のときに使えます。
            </p>
          )}
          {(data.target === 4
            ? [
                [
                  "評価機関に評価を依頼する",
                  "書き出したシートと証拠を評価機関に渡し、第三者評価を受けます。",
                ],
                [
                  "指摘があれば直す",
                  "指摘された基準をチェックリストで直して、もう一度書き出します。",
                ],
                [
                  "経営層が宣言する",
                  "評価機関に適合と判断されたら、宣言者の役職・氏名と宣言日を書きます。",
                ],
                [
                  "PDFを評価機関へ提出し、ハッシュ値を受け取る",
                  "署名済みのシート全体をPDFにして評価機関へ提出します。ハッシュ値は評価機関が計算して、会社と制度運営機関へ渡します。PDFとハッシュ値は会社でも保管します。",
                ],
              ]
            : [
                [
                  "★3確認責任者に確認を依頼する",
                  "社内・社外どちらの確認責任者でも構いません。書き出したシートを渡し、確認してもらいます。",
                ],
                [
                  "指摘があれば直す",
                  "指摘された基準をチェックリストで直して、もう一度書き出します。",
                ],
                [
                  "経営層が宣言する",
                  "確認責任者の署名・記名のあと、宣言者の役職・氏名と宣言日を書きます。",
                ],
                [
                  "PDFとハッシュ値を保管する",
                  "署名済みのシート全体をPDFにし、SHA-256のハッシュ値を出して、PDFとあわせて保管します。ハッシュ値は制度運営機関へ提出します。",
                ],
              ]
          ).map(([title, text], n) => (
            <div className="confirm-step" key={title}>
              <span className="scope-number">{n + 2}</span>
              <div>
                <b>{title}</b>
                <p>{text}</p>
              </div>
            </div>
          ))}
        </section>
        {(data.target === 3 || data.target === 4) && (
          <>
            <RegistrationPanel
              target={data.target}
              records={records}
              onChange={setRecords}
              disabled={persistence.saving}
            />
            {workspaceFeedback}
          </>
        )}
      </>
    );
  }
  if (page === "evidence") {
    const byId = new Map(data.answers.map((a) => [a.itemId, a]));
    const yearAgo = new Date(now - 365 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    // 答えた★3・★4の基準ごとに、回答欄・日付・登録した証拠のそろい具合を出す
    const rows = data.items
      .filter((i) => i.level >= 3 && byId.has(i.id))
      .map((i) => {
        const a = byId.get(i.id)!;
        const d = a.details || {};
        const questions = guidanceFor(i.id).official?.questions || [];
        const filled =
          (d.texts || []).some((t) => t.trim()) ||
          !!d.frequency?.trim() ||
          !!d.lastDate;
        return {
          item: i,
          answer: a,
          needsField:
            ["done", "todo"].includes(a.status) && questions.length > 0,
          filled,
          stale: !!d.lastDate && d.lastDate < yearAgo,
          files: evidence.filter((e) => e.item === i.id).length,
          examples: guidanceFor(i.id).plain?.evidence || [],
        };
      })
      .filter((r) => r.answer.status !== "unknown");
    const filters: [string, string, (r: (typeof rows)[number]) => boolean][] = [
      ["all", "すべて", () => true],
      ["empty", "回答欄が空", (r) => r.needsField && !r.filled],
      ["stale", "日付が1年以上前", (r) => r.stale],
      ["nofile", "証拠が未登録", (r) => r.answer.status === "done" && !r.files],
    ];
    const shown = rows.filter((r) =>
      (filters.find((f) => f[0] === evidenceFilter) || filters[0])[2](r),
    );
    const done = rows.filter((r) => r.answer.status === "done");
    return (
      <>
        <WorkspaceBanner
          title="証拠をそろえる"
          description="★3確認責任者が見るのは、各基準の回答欄（文書名・仕組みの内容・点検の頻度と直近の日付）です。回答欄を埋め、裏付けになる資料（台帳・規程・点検の記録など）を基準ごとに登録しておくと、あとで聞かれたときに困りません。"
          icon={FolderCheck}
        >
          {workspaceFeedback}
        </WorkspaceBanner>
        <div className="evidence-stats">
          <div className="card">
            <span>「できている」の基準</span>
            <b>{done.length}</b>
          </div>
          <div className="card">
            <span>回答欄が書けている</span>
            <b>
              {rows.filter((r) => r.needsField && r.filled).length}
              <small> / {rows.filter((r) => r.needsField).length}</small>
            </b>
          </div>
          <div className="card">
            <span>日付が1年以上前（要注意）</span>
            <b className={rows.some((r) => r.stale) ? "warn" : ""}>
              {rows.filter((r) => r.stale).length}
            </b>
          </div>
          <div className="card">
            <span>証拠を登録した基準</span>
            <b>
              {done.filter((r) => r.files).length}
              <small> / {done.length}</small>
            </b>
          </div>
        </div>
        <section className="card evidence-criteria">
          <div className="evidence-criteria-head">
            <h2>基準ごとのそろい具合</h2>
            <div className="segmented">
              {filters.map(([id, label, fn]) => (
                <button
                  key={id}
                  className={evidenceFilter === id ? "selected" : ""}
                  onClick={() => setEvidenceFilter(id)}
                >
                  {label} <b>{rows.filter(fn).length}</b>
                </button>
              ))}
            </div>
          </div>
          {!rows.length && (
            <WorkspaceEmpty title="まだ答えた基準がありません">
              チェックリストで「できている」「まだ」「うちは関係ない」を選ぶと、ここに並びます。
            </WorkspaceEmpty>
          )}
          {shown.map((r) => (
            <article
              key={r.item.id}
              className={
                r.needsField && !r.filled
                  ? "evidence-row attention"
                  : "evidence-row"
              }
            >
              <div className="evidence-row-head">
                <span className="evidence-id">{r.item.id}</span>
                <b>{criterionHeading(r.item.id, r.item.title)}</b>
                <span className={`evidence-status ${r.answer.status}`}>
                  {statusLabel(r.answer.status, r.item.level)}
                </span>
              </div>
              <div className="evidence-row-body">
                {r.answer.status === "na" ? (
                  <p>
                    対象外の理由：{r.answer.details?.reason || "（未記入）"}
                  </p>
                ) : r.needsField ? (
                  r.filled ? (
                    <p>
                      回答欄：
                      {[
                        ...(r.answer.details?.texts || []).filter(Boolean),
                        r.answer.details?.frequency
                          ? `実施頻度 ${r.answer.details.frequency}`
                          : "",
                        r.answer.details?.lastDate
                          ? `直近の実施日 ${r.answer.details.lastDate}`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ／ ")}
                    </p>
                  ) : (
                    <p className="evidence-warn">
                      回答欄がまだ空です。ここが空だと、確認責任者から指摘されます。
                    </p>
                  )
                ) : null}
                {r.stale && (
                  <p className="evidence-warn">
                    直近の実施日が1年以上前です。今年の点検をして、日付を更新しましょう。
                  </p>
                )}
                {r.answer.status !== "na" && (
                  <div className="evidence-examples">
                    <span>証拠の例</span>
                    {r.examples.map((e) => (
                      <i key={e}>{e}</i>
                    ))}
                    <span className="evidence-count">登録済み {r.files}件</span>
                  </div>
                )}
              </div>
              <div className="evidence-row-actions">
                <button
                  className="secondary"
                  onClick={() => onChecklist(r.item.id)}
                >
                  回答欄を開く
                </button>
                {r.answer.status !== "na" && (
                  <button
                    className="primary"
                    onClick={() =>
                      setEvidencePreset({ item: r.item.id, nonce: Date.now() })
                    }
                  >
                    ＋ 証拠を登録
                  </button>
                )}
              </div>
            </article>
          ))}
        </section>
        <EvidencePanel
          entries={evidence}
          persistence={persistence}
          data={data}
          preset={evidencePreset}
        />
      </>
    );
  }
  if (page === "schedule") {
    const today = new Date(now).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Tokyo",
    });
    const candidates: {
      id: string;
      title: string;
      lastDate?: string;
      expiry?: string;
      planned?: { title: string; date: string; done: boolean };
      date: string;
    }[] =
      (data.target || 0) >= 3
        ? periodicChecks
            .filter((c) => data.items.some((i) => i.id === c.id))
            .map((c) => {
              const lastDate = data.answers.find((a) => a.itemId === c.id)
                ?.details?.lastDate;
              const title = periodicPlanTitle(c.id, c.title);
              return {
                ...c,
                title,
                lastDate,
                planned: plans.find((p) => p.title === title && !p.done),
                date: candidateDates[c.id] || suggestedDate(lastDate, today),
              };
            })
        : [];
    // 宣言・登録の記録があれば、有効期限の2か月前に「更新」の候補を出す
    const latest =
      data.target === 3 || data.target === 4
        ? latestRecord(records.filter((r) => r.target === data.target))
        : undefined;
    const renewalDate = latest && renewalStartOf(latest, today);
    if (latest && renewalDate) {
      const title = `【★${latest.target}の更新】${latest.target === 3 ? "確認責任者に再確認を依頼" : "評価機関へ自己評価結果を提出"}`;
      candidates.unshift({
        id: "renewal",
        title,
        expiry: nextDueOf(latest, today),
        planned: plans.find((p) => p.title === title && !p.done),
        date: candidateDates.renewal || renewalDate,
      });
    }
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
        {candidates.length > 0 && (
          <section className="card schedule-candidates">
            <div className="schedule-candidates-head">
              <h2>★{data.target}を続けるための「年1回」の候補</h2>
              <p>
                ★{data.target}には、年1回以上の実施・点検が求められる基準が
                {candidates.filter((c) => c.id !== "renewal").length}
                件あります。日付を決めて「予定に入れる」を押すと、下の予定に入ります。前回の実施日がわかっている基準は、その1年後を目安にしています。
              </p>
            </div>
            {candidates.map((c) => (
              <div className="schedule-candidate" key={c.id}>
                <span className="evidence-id">
                  {c.id === "renewal" ? "更新" : c.id}
                </span>
                <div className="schedule-candidate-text">
                  <b>{c.title.replace(/^【[^】]+】/, "")}</b>
                  <small>
                    {c.id === "renewal"
                      ? `${data.target === 4 ? "提出" : "有効期限"}の目安：${String(c.expiry || "").replaceAll("-", "/")}（2か月前から準備）`
                      : `前回：${c.lastDate ? c.lastDate.replaceAll("-", "/") : "記録なし"}`}
                  </small>
                </div>
                {c.planned ? (
                  <span className="schedule-candidate-done">
                    予定に入っています（{c.planned.date.replaceAll("-", "/")}）
                  </span>
                ) : (
                  <>
                    <input
                      type="date"
                      aria-label={`${c.id}の予定日`}
                      min="2000-01-01"
                      max="2099-12-31"
                      value={c.date}
                      onChange={(e) =>
                        setCandidateDates({
                          ...candidateDates,
                          [c.id]: e.target.value,
                        })
                      }
                    />
                    <button
                      className="primary"
                      disabled={!c.date}
                      onClick={() =>
                        setPlans([
                          ...plans,
                          { title: c.title, date: c.date, done: false },
                        ])
                      }
                    >
                      予定に入れる
                    </button>
                  </>
                )}
              </div>
            ))}
          </section>
        )}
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
                  {periodicIdOf(plan.title) && (
                    <button
                      className="text-button"
                      onClick={() => onChecklist(periodicIdOf(plan.title)!)}
                    >
                      終わったら直近の実施日を更新 →
                    </button>
                  )}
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
  }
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
