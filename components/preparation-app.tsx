"use client";
import { Fragment, useEffect, useState } from "react";
import Link from "next/link";
import MilqaChat from "./milqa-chat";
import CriterionGuide, { criterionHeading } from "./criterion-guide";
import { guidanceFor } from "../lib/preparation/guidance";
import {
  WorkspaceBanner,
  WorkspaceSkeleton,
  categoryPalette,
  categoryInk,
} from "./workspace-ui";
import WorkspacePages, { type AdditionalPage } from "./workspace-pages";
import {
  BookOpen,
  CalendarDays,
  FolderOpen,
  PenLine,
  ArrowRight,
  Check,
  ChevronRight,
  ClipboardList,
  FileText,
  Flag,
  Home,
  ShieldCheck,
  LoaderCircle,
  RefreshCw,
  Star,
  UserRound,
  X,
} from "lucide-react";
import {
  labels,
  statusLabel,
  statusesFor,
  summarize,
  documentNames,
  generalDocumentKinds,
  isAvailable,
  type Preparation,
  type AnswerStatus,
  type AnswerDetails,
  type DocumentJob,
  type Draft,
  type DocumentKind,
} from "../lib/preparation/model";
import { useMilqaActivity } from "../lib/auth/use-activity";
import { downloadAnswersCSV } from "./answers-csv";
import { papersFor, paperCriteria } from "../lib/preparation/papers";
type Page = "home" | "checklist" | "documents" | AdditionalPage;
// サイドバーは「やる順番」に並べる。はじめに（適用範囲）は★3・★4のときだけ出す。
const pages: { id: Page; label: string; icon: typeof Home }[] = [
  { id: "home", label: "ホーム", icon: Home },
  { id: "scope", label: "はじめに", icon: Flag },
  { id: "checklist", label: "チェックリスト", icon: ClipboardList },
  { id: "papers", label: "規程・書類", icon: FileText },
  { id: "evidence", label: "証拠をそろえる", icon: FolderOpen },
  { id: "confirm", label: "確認・宣言", icon: ShieldCheck },
  { id: "schedule", label: "予定・お知らせ", icon: CalendarDays },
];
// 「規程・書類」は4つのタブ（必要な書類・照合・下書き・保管庫）を1つの項目にまとめる
const paperTabs: { id: Page; label: string; onlyTarget?: number }[] = [
  { id: "papers", label: "必要な書類", onlyTarget: 3 },
  // ★4でも「必要な書類」を出す（onlyTarget は3と4のどちらでも通す）
  { id: "regulations", label: "今ある規程と照合" },
  { id: "documents", label: "書類をつくる" },
  { id: "library", label: "保管庫" },
];
const paperPages = new Set<Page>([
  "papers",
  "regulations",
  "documents",
  "library",
  "questionnaire",
]);
const secondaryTitles: Partial<Record<Page, string>> = {
  regulations: "規程・書類",
  documents: "規程・書類",
  library: "規程・書類",
  training: "社員向けの研修・確認",
  questionnaire: "セキュリティ調査票",
  declaration: "★1・★2の宣言",
};
const pageDescriptions: Partial<Record<Page, string>> = {
  scope: "★を取る単位と、守る範囲を決める",
  confirm: "公式シートを書き出し、確認責任者の確認と宣言へ",
  papers: "★3・★4で「文書名」を聞かれる書類を、そろえる",
  library: "作成した文書とセキュリティ調査票を確認",
  documents: "チェックの回答をもとに、書類の下書きをつくる",
  regulations: "規程の内容と、目標の星の基準を見比べる",
  evidence: "回答欄と裏付けの資料を、基準ごとにそろえる",
  schedule: "点検・更新の予定と、社員への研修・確認",
  training: "社員に確認してもらう内容を整理",
  questionnaire: "取引先からの質問と回答案を整理",
  declaration: "SECURITY ACTIONの自己宣言に向けた準備",
};
const parentPages: Partial<Record<Page, Page>> = {
  training: "schedule",
  questionnaire: "papers",
  regulations: "papers",
  documents: "papers",
  library: "papers",
  declaration: "home",
};
function pageFromURL(): Page {
  const candidate = new URLSearchParams(window.location.search).get("view");
  return [
    ...pages.map((item) => item.id),
    ...Object.keys(secondaryTitles),
  ].includes(candidate || "")
    ? (candidate as Page)
    : "home";
}
async function api<T>(url: string, method = "GET", data?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
    cache: "no-store",
    headers:
      data === undefined ? undefined : { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const p = await r.json();
  if (!r.ok) throw Error(p.error || "処理できませんでした。");
  return p;
}
const date = (s: string) =>
  new Date(s).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
export default function PreparationApp() {
  useMilqaActivity();
  const [ai, setAI] = useState<{ enabled: boolean; model: string | null }>({
    enabled: false,
    model: null,
  });
  const [modulePending, setModulePending] = useState(false);
  const [regulationCount, setRegulationCount] = useState<number | null>(null);
  const [regulationItem, setRegulationItem] = useState<
    { id: string; nonce: number } | undefined
  >();
  const [chatPrompt, setChatPrompt] = useState<{
    key: number;
    text: string;
  } | null>(null);
  const [kind, setKind] = useState<DocumentKind>("policy");
  const [fields, setFields] = useState({
    contact: "",
    business: "",
    practices: "",
  });
  const [data, setData] = useState<Preparation | null>(null),
    [page, setPage] = useState<Page>("home"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(""),
    [notice, setNotice] = useState(""),
    [filter, setFilter] = useState("all"),
    [category, setCategory] = useState("all"),
    [search, setSearch] = useState(""),
    [job, setJob] = useState<DocumentJob | null>(null),
    [draft, setDraft] = useState<Draft | null>(null),
    [dirty, setDirty] = useState(false),
    [clock, setClock] = useState(Date.now()),
    // 回答欄の書きかけ（保存前）。保存済みの内容は answers[].details にある。
    [drafts, setDrafts] = useState<Record<string, AnswerDetails>>({}),
    // 「うちは関係ない」を押して、理由の入力待ちの基準
    [pendingNa, setPendingNa] = useState<string | null>(null);
  useEffect(() => {
    const restore = () => setPage(pageFromURL());
    restore();
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  useEffect(() => {
    let active = true;
    const educationReturn = sessionStorage.getItem("milqa.education.return");
    if (
      educationReturn &&
      /^\/education(?:\?(?:drill|quiz)=[0-9a-f-]{36})?$/i.test(educationReturn)
    ) {
      sessionStorage.removeItem("milqa.education.return");
      window.location.replace(educationReturn);
      return;
    }
    api<{ manager: boolean; personId: string | null; blocked: boolean }>(
      "/api/education",
    )
      .then((ctx) => {
        if (ctx.blocked || (!ctx.manager && ctx.personId)) {
          window.location.replace("/education");
          return new Promise<Preparation>(() => {});
        }
        return api<Preparation>("/api/preparation");
      })
      .then((p) => {
        if (active) {
          setData(p);
          void api<{ enabled: boolean; model: string | null }>("/api/documents")
            .then((status) => {
              if (active) setAI(status);
            })
            .catch(() => {});
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    const t = setInterval(() => setClock(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (job && Date.parse(job.expiresAt) <= clock) {
      setDraft(null);
      setJob(null);
      setDirty(false);
      setNotice(
        "文書の有効期限が切れました。必要な場合は作成し直してください。",
      );
    }
  }, [clock, job]);
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);
  async function run(label: string, fn: () => Promise<void>) {
    if (busy) return;
    setBusy(label);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "処理できませんでした。");
    } finally {
      setBusy("");
    }
  }
  async function refresh() {
    setData(await api<Preparation>("/api/preparation"));
  }
  /** 回答と回答欄をまとめて保存する。★3・★4の「うちは関係ない」は理由が必須。 */
  function saveAnswer(
    itemId: string,
    status: AnswerStatus | null,
    details: AnswerDetails,
  ) {
    const saved = data?.answers.find((a) => a.itemId === itemId);
    return run(
      status ? "回答を保存しています" : "回答を戻しています",
      async () => {
        setData(
          await api<Preparation>("/api/preparation", "POST", {
            action: "answer",
            itemId,
            status,
            ...(status ? { details: cleanDetails(details) } : {}),
            expectedUpdatedAt: saved?.updatedAt || null,
          }),
        );
        setDrafts(({ [itemId]: _, ...rest }) => rest);
        if (pendingNa === itemId) setPendingNa(null);
      },
    );
  }
  /** まだ準備・確認が必要な基準だけをチェックリストで開く */
  function openNeeds() {
    setSearch("");
    setCategory("all");
    setFilter("needs");
    go("checklist");
  }
  function go(next: Page) {
    if (modulePending && next !== page) {
      setError(
        "入力内容を保存中です。保存が終わってから画面を移動してください。",
      );
      return;
    }
    if (
      dirty &&
      next !== page &&
      !confirm("保存していない文書の変更があります。画面を移動しますか？")
    )
      return;
    setPage(next);
    const url = new URL(window.location.href);
    if (next === "home") url.searchParams.delete("view");
    else url.searchParams.set("view", next);
    if (url.href !== window.location.href)
      window.history.pushState(null, "", url);
    setError("");
    setNotice("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function saveDraft() {
    if (!draft || !job) return;
    await api(`/api/documents/${job.id}`, "PUT", draft);
    setDirty(false);
    setNotice("下書きを保存しました。有効期限は延長されません。");
  }
  async function openDocument(j: DocumentJob) {
    if (dirty && !confirm("保存していない変更を破棄しますか？")) return;
    const r = await api<{ job: DocumentJob; draft: Draft }>(
      `/api/documents/${j.id}`,
    );
    setJob(r.job);
    setKind(r.job.kind);
    setDraft(r.draft);
    setDirty(false);
  }
  async function download(format: "docx" | "pdf") {
    if (!job || !draft) return;
    if (dirty) await saveDraft();
    const r = await fetch(`/api/documents/${job.id}?format=${format}`, {
      cache: "no-store",
    });
    if (!r.ok) {
      const p = await r.json();
      throw Error(p.error || "ダウンロードできません。");
    }
    const u = URL.createObjectURL(await r.blob()),
      a = document.createElement("a");
    a.href = u;
    a.download = `${draft.title}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  const counts = data ? summarize(data.items, data.answers) : null;
  const answered = counts ? data!.items.length - counts.unanswered : 0;
  const answerMap = new Map(data?.answers.map((a) => [a.itemId, a]));
  const detailsOf = (id: string): AnswerDetails =>
    drafts[id] || answerMap.get(id)?.details || {};
  const targetStatuses = statusesFor(data?.target || undefined);
  const categories = [...new Set(data?.items.map((i) => i.category) || [])];
  // 「うちは関係ない」（対象外・理由あり）も準備が済んだものとして数える
  const isSettled = (id: string) =>
    ["done", "na"].includes(answerMap.get(id)?.status || "");
  const completion = data?.items.length
    ? Math.round(
        (((counts?.done || 0) + (counts?.na || 0)) / data.items.length) * 100,
      )
    : 0;
  const needsPreparation = data?.items.filter((i) => !isSettled(i.id)) || [];
  // 目標が★3なら「必要な書類」14種類を先に並べる。ほかの星では、もとからある3種類だけ
  const kindGroups: { label: string; kinds: DocumentKind[] }[] =
    data?.target === 3 || data?.target === 4
      ? [
          {
            label: `★${data.target}の必要な書類`,
            kinds: papersFor(data.target).map((p) => p.kind),
          },
          { label: "そのほか", kinds: ["procedure", "consultation"] },
        ]
      : [{ label: "", kinds: [...generalDocumentKinds] }];
  const selectedPaper =
    data?.target === 3 || data?.target === 4
      ? papersFor(data.target).find((p) => p.kind === kind)
      : undefined;
  const availableDocuments =
    data?.documents.filter((document) => isAvailable(document, clock)) || [];
  const nearestExpiry = [...availableDocuments].sort(
    (a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt),
  )[0];
  const items =
    data?.items.filter(
      (i) =>
        (category === "all" || i.category === category) &&
        (filter === "all" ||
          (filter === "needs"
            ? !isSettled(i.id)
            : (answerMap.get(i.id)?.status || "unanswered") === filter)) &&
        `${i.id} ${i.title} ${i.description}`.includes(search),
    ) || [];
  return (
    <div className={`app-layout workspace-layout ${page}-layout`}>
      <aside className="sidebar">
        <Link href="/workspace" className="brand">
          <img src="/milqa-logo.svg" width="105" height="40" alt="milqa." />
        </Link>

        <nav aria-label="メインメニュー">
          {pages
            .filter(
              (p) =>
                !["scope", "confirm"].includes(p.id) ||
                (data?.target || 0) >= 3,
            )
            .map((p) => (
              <Fragment key={p.id}>
                {p.id ===
                  ((data?.target || 0) >= 3 ? "scope" : "checklist") && (
                  <span className="nav-section-label">
                    ★の準備（この順番で）
                  </span>
                )}
                {p.id === "schedule" && (
                  <span className="nav-section-label">そのほか</span>
                )}
                <button
                  key={p.id}
                  aria-current={page === p.id ? "page" : undefined}
                  className={
                    page === p.id || parentPages[page] === p.id
                      ? "nav-item active"
                      : "nav-item"
                  }
                  onClick={() =>
                    go(
                      p.id === "papers" &&
                        data?.target !== 3 &&
                        data?.target !== 4
                        ? "regulations"
                        : p.id,
                    )
                  }
                >
                  <p.icon size={18} />
                  {p.label}
                  {p.id === "checklist" && data && (
                    <span className="nav-count">{needsPreparation.length}</span>
                  )}
                  {p.id === "papers" &&
                    regulationCount !== null &&
                    regulationCount > 0 && (
                      <span
                        className="nav-count"
                        aria-label={
                          regulationCount === null
                            ? "規程の照合は未確認"
                            : "規程の追記・確認が必要な基準数"
                        }
                        title={
                          regulationCount === null
                            ? "照合件数は未確認"
                            : "追記・確認が必要"
                        }
                      >
                        {regulationCount ?? "—"}
                      </span>
                    )}
                </button>
              </Fragment>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <Link
            href="/account"
            onClick={(e) => {
              if (dirty && !confirm("未保存の変更を破棄しますか？"))
                e.preventDefault();
            }}
          >
            <UserRound size={17} />
            アカウント
          </Link>
        </div>
      </aside>
      <main className="app-main">
        <header className="topbar">
          <strong className="topbar-title">
            {pages.find((p) => p.id === page)?.label || secondaryTitles[page]}
          </strong>
          <span className="topbar-description">
            {pageDescriptions[page] ||
              (page === "home"
                ? "専門家への相談・審査までの準備を、ひとつずつ。"
                : page === "checklist"
                  ? "目標の星に合わせて、いまの状況をチェック"
                  : "相談につながる文書を整える")}
          </span>
          <span className="target-label">
            {data?.target ? `目標 ★${data.target}` : "目標を選びましょう"}
          </span>
          <button
            className="icon-button"
            aria-label="最新の状態に更新"
            disabled={!!busy}
            onClick={() => void run("読み込み中", refresh)}
          >
            <RefreshCw size={17} />
          </button>
          <Link
            className="header-account"
            href="/account"
            aria-label="アカウント"
            onClick={(event) => {
              if (dirty && !confirm("未保存の変更を破棄しますか？"))
                event.preventDefault();
            }}
          >
            <UserRound size={16} />
          </Link>
        </header>
        <div className="content">
          {error && (
            <div className="message error" role="alert">
              {error}
              <Link href="/">ログイン画面へ</Link>
              <button aria-label="閉じる" onClick={() => setError("")}>
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <p className="message" role="status">
              {notice}
            </p>
          )}
          {busy && (
            <p className="busy" role="status">
              <LoaderCircle size={16} className="spin" />
              {busy}
            </p>
          )}
          {!data ? (
            error ? (
              <section className="card empty">
                <h1>ログイン状態を確認してください</h1>
              </section>
            ) : (
              <WorkspaceSkeleton />
            )
          ) : (
            <>
              {page === "home" && (
                <>
                  <section className="home-welcome">
                    <div
                      className="welcome-ring"
                      style={{
                        background: `conic-gradient(#1b1b1b ${Math.max(completion, 0.5)}%, white 0)`,
                      }}
                    >
                      <div>
                        <strong>
                          {completion}
                          <small>%</small>
                        </strong>
                        <span>
                          {data.target ? `★${data.target}の準備` : "目標を選ぶ"}
                        </span>
                      </div>
                    </div>
                    <div className="welcome-copy">
                      <h1>
                        {data.target
                          ? `★${data.target}に向けて、${counts?.done ? "次の1歩を進めましょう" : "最初の1歩を踏み出しましょう"}`
                          : "目標の星を選んで、最初の1歩を踏み出しましょう"}
                      </h1>
                      <p>
                        {data.items.length}項目のうち{answered}項目に回答済み。
                        {needsPreparation[0]
                          ? `まずは「${needsPreparation[0].category}」の${data.items.filter((i) => i.category === needsPreparation[0].category).length}項目から始めるのがおすすめです。`
                          : "回答した内容を確認して、次の準備へ進みましょう。"}
                      </p>
                    </div>
                    <button
                      className="welcome-action"
                      onClick={() => go("checklist")}
                    >
                      チェックを進める <ArrowRight size={18} />
                    </button>
                    <span className="welcome-spark" aria-hidden="true">
                      ✦
                    </span>
                    <span className="welcome-decoration" aria-hidden="true">
                      ★
                    </span>
                  </section>
                  <div className="dashboard-stats" aria-label="準備状況の概要">
                    <section className="card metric-card progress-metric">
                      <span
                        className="metric-symbol metric-yellow"
                        aria-hidden="true"
                      >
                        ★
                      </span>
                      <div>
                        <p>
                          {data.target
                            ? `★${data.target}の準備状況`
                            : "準備状況"}
                        </p>
                        <strong>
                          {counts?.done || 0}
                          <small> / {data.items.length}</small>
                        </strong>
                        <span>できている項目（自己回答）</span>
                      </div>
                    </section>
                    <button
                      className="card metric-card metric-link"
                      onClick={openNeeds}
                    >
                      <span
                        className="metric-symbol metric-peach"
                        aria-hidden="true"
                      >
                        !
                      </span>
                      <div className="metric-copy">
                        <p>準備・確認が必要</p>
                        <strong>
                          {needsPreparation.length}
                          <small> 項目</small>
                        </strong>
                        <span>
                          {counts?.partial ? `一部 ${counts.partial} · ` : ""}
                          未対応・不明{" "}
                          {(counts?.todo || 0) + (counts?.unknown || 0)} ·
                          {counts?.na ? ` 対象外 ${counts.na} ·` : ""}
                          未回答 {counts?.unanswered || 0}
                        </span>
                      </div>
                    </button>
                    <button
                      className="card metric-card metric-link"
                      onClick={() => go("checklist")}
                    >
                      <span
                        className="metric-symbol metric-green"
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                      <div className="metric-copy">
                        <p>回答した項目</p>
                        <strong>
                          {answered}
                          <small> / {data.items.length} 項目</small>
                        </strong>
                        <span className="metric-action">
                          チェックを進める <ArrowRight size={13} />
                        </span>
                      </div>
                    </button>
                    <button
                      className="card metric-card metric-link"
                      onClick={() => go("documents")}
                    >
                      <span
                        className="metric-symbol metric-blue"
                        aria-hidden="true"
                      >
                        ↓
                      </span>
                      <div className="metric-copy">
                        <p>ダウンロードできる文書</p>
                        <strong>
                          {availableDocuments.length}
                          <small> 件</small>
                        </strong>
                        <span className={nearestExpiry ? "expiry-hint" : ""}>
                          {nearestExpiry
                            ? `最短期限 ${date(nearestExpiry.expiresAt)}`
                            : "文書の作成・確認へ"}
                        </span>
                      </div>
                    </button>
                  </div>
                  <div className="dashboard-grid">
                    <div className="dashboard-primary">
                      <section className="card star-panel">
                        <div className="panel-heading">
                          <h2>★のステップ</h2>
                          <button
                            className="star-declaration-caption"
                            onClick={() => go("declaration")}
                            aria-label="★1・★2の宣言手続きの準備を開く"
                          >
                            ★1・★2：SECURITY ACTION ／ ★3・★4：SCSに向けた準備
                          </button>
                        </div>
                        <div className="star-grid star-symbol-steps">
                          {[1, 2, 3, 4].map((n) => (
                            <button
                              key={n}
                              aria-pressed={data.target === n}
                              aria-label={`目標を★${n}にする`}
                              disabled={!!busy || !data.canEdit}
                              className={
                                data.target === n
                                  ? "star-card selected"
                                  : n < (data.target || 0)
                                    ? "star-card earlier-step"
                                    : "star-card"
                              }
                              onClick={() =>
                                void run("目標を保存しています", async () =>
                                  setData(
                                    await api<Preparation>(
                                      "/api/preparation",
                                      "POST",
                                      {
                                        action: "target",
                                        target: n,
                                        revision: data.revision,
                                      },
                                    ),
                                  ),
                                )
                              }
                            >
                              <strong aria-hidden="true">
                                <Star
                                  size={16}
                                  fill={
                                    n <= (data.target || 0)
                                      ? "currentColor"
                                      : "none"
                                  }
                                />
                              </strong>
                              <b>
                                ★{n}
                                {data.target === n
                                  ? " 進行中"
                                  : n === 1
                                    ? " 一つ星"
                                    : n === 2
                                      ? " 二つ星"
                                      : ""}
                              </b>
                              <span>
                                {data.target === n
                                  ? `${counts?.done || 0} / ${data.items.length} 基準`
                                  : n < 3
                                    ? "宣言の準備"
                                    : "目標を選ぶ"}
                              </span>
                            </button>
                          ))}
                        </div>

                        <div className="category-progress">
                          {categories.map((name, categoryIndex) => {
                            const group = data.items.filter(
                              (i) => i.category === name,
                            );
                            const done = group.filter(
                              (i) => answerMap.get(i.id)?.status === "done",
                            ).length;
                            return (
                              <div
                                className="category-progress-row"
                                key={name}
                                style={
                                  {
                                    "--category-color": [
                                      "#f5b800",
                                      "#ed7961",
                                      "#5d8af4",
                                      "#39a27b",
                                      "#9b75dc",
                                      "#e88db5",
                                    ][categoryIndex % 6],
                                  } as React.CSSProperties
                                }
                              >
                                <span title={name}>{name}</span>
                                <div className="mini-track">
                                  <span
                                    style={{
                                      background:
                                        done === group.length
                                          ? "var(--ink)"
                                          : undefined,
                                      width: `${(done / group.length) * 100}%`,
                                    }}
                                  />
                                </div>
                                <small>
                                  {done}/{group.length}
                                </small>
                              </div>
                            );
                          })}
                          {!data.target && (
                            <p className="muted">
                              星を選ぶと、対象のチェック項目が表示されます。
                            </p>
                          )}
                        </div>
                      </section>
                    </div>
                    <aside className="dashboard-secondary">
                      <section className="card next-items-panel">
                        <div className="panel-heading">
                          <h2>次にやること</h2>
                          <button className="text-button" onClick={openNeeds}>
                            すべて
                          </button>
                        </div>
                        {needsPreparation.slice(0, 5).map((i) => (
                          <button
                            className="next-item"
                            key={i.id}
                            onClick={() => {
                              setSearch(i.id);
                              setCategory("all");
                              setFilter("all");
                              go("checklist");
                            }}
                          >
                            <span className="reference-code">{i.id}</span>
                            <div>
                              <b>{i.title}</b>
                              <small>
                                {answerMap.has(i.id)
                                  ? statusLabel(
                                      answerMap.get(i.id)!.status,
                                      i.level,
                                    )
                                  : "未回答"}{" "}
                                · {i.category}
                              </small>
                            </div>
                            <ChevronRight size={14} />
                          </button>
                        ))}
                        {!needsPreparation.length && (
                          <p className="panel-empty">
                            {data.target
                              ? "すべての項目に回答できています。内容を確認して次の準備へ進みましょう。"
                              : "まずは目標の星を選びましょう。"}
                          </p>
                        )}
                        <div className="home-chat-hint">
                          <span aria-hidden="true">★</span>
                          <p>
                            「わからない」の項目は、milqa.に聞くと答え方のヒントがもらえます。
                          </p>
                        </div>
                      </section>
                      <section className="card home-documents-panel">
                        <div className="panel-heading">
                          <h2>作成した文書</h2>
                          <button
                            className="text-button"
                            onClick={() => go("documents")}
                          >
                            すべて
                          </button>
                        </div>
                        {availableDocuments.slice(0, 3).map((document) => (
                          <button
                            key={document.id}
                            className="home-document-row"
                            disabled={!!busy}
                            onClick={() =>
                              void run("文書を読み込んでいます", async () => {
                                await openDocument(document);
                                go("documents");
                              })
                            }
                          >
                            <span className="document-icon">
                              <FileText size={16} />
                            </span>
                            <span>
                              <b>{documentNames[document.kind]}</b>
                              <small>
                                ダウンロード期限 {date(document.expiresAt)} JST
                              </small>
                            </span>
                            <span className="document-days">
                              あと
                              {Math.max(
                                1,
                                Math.ceil(
                                  (Date.parse(document.expiresAt) -
                                    Date.now()) /
                                    86400000,
                                ),
                              )}
                              日
                            </span>
                          </button>
                        ))}
                        {!availableDocuments.length && (
                          <p className="panel-empty">
                            作成した文書がここに表示されます。
                          </p>
                        )}
                        <div className="home-document-suggestions">
                          <h3>ほかにつくれる文書</h3>
                          {(["procedure", "consultation"] as DocumentKind[])
                            .filter(
                              (k) =>
                                !availableDocuments.some((d) => d.kind === k),
                            )
                            .map((k) => (
                              <button
                                key={k}
                                onClick={() => {
                                  setKind(k);
                                  setJob(null);
                                  setDraft(null);
                                  go("documents");
                                }}
                              >
                                <span>{documentNames[k]}</span>
                                <b>＋ つくる</b>
                              </button>
                            ))}
                        </div>
                        <button
                          className="home-document-action"
                          onClick={() => go("documents")}
                        >
                          ＋ 文書の下書きを作る
                        </button>
                      </section>
                    </aside>
                  </div>

                  <p className="disclaimer">
                    milqa.は専門家への相談・審査に向けた準備を支援します。合格や認定、対策の実施を保証・判定するものではありません。
                  </p>
                </>
              )}
              {paperPages.has(page) && page !== "questionnaire" && (
                <div
                  className="paper-tabs"
                  role="tablist"
                  aria-label="規程・書類"
                >
                  {paperTabs
                    .filter(
                      (t) =>
                        !t.onlyTarget || data.target === 3 || data.target === 4,
                    )
                    .map((t) => (
                      <button
                        key={t.id}
                        role="tab"
                        aria-selected={page === t.id}
                        className={page === t.id ? "selected" : ""}
                        onClick={() => go(t.id)}
                      >
                        {t.label}
                        {t.id === "library" &&
                          availableDocuments.length > 0 && (
                            <b>{availableDocuments.length}</b>
                          )}
                      </button>
                    ))}
                </div>
              )}
              {[
                "papers",
                "scope",
                "confirm",
                "library",
                "regulations",
                "evidence",
                "schedule",
                "training",
                "questionnaire",
                "declaration",
              ].includes(page) && (
                <>
                  <div className="module-subnav">
                    {page === "questionnaire" && (
                      <button
                        className="text-button"
                        onClick={() => go("library")}
                      >
                        ← 保管庫
                      </button>
                    )}
                    {page === "training" && (
                      <button
                        className="text-button"
                        onClick={() => go("schedule")}
                      >
                        ← 予定・お知らせ
                      </button>
                    )}
                    {page === "declaration" && (
                      <button
                        className="text-button"
                        onClick={() => go("home")}
                      >
                        ← ホームへ
                      </button>
                    )}
                  </div>
                  <WorkspacePages
                    key={page}
                    page={page as AdditionalPage}
                    data={data}
                    now={clock}
                    onPending={setModulePending}
                    onRegulationCount={setRegulationCount}
                    regulationItem={regulationItem}
                    onRegulation={(id) => {
                      setRegulationItem({ id, nonce: Date.now() });
                      go("regulations");
                    }}
                    onDocument={(document) =>
                      void run("文書を読み込んでいます", async () => {
                        await openDocument(document);
                        go("documents");
                      })
                    }
                    onQuestionnaire={() => go("questionnaire")}
                    onCreateDocument={(kind) => {
                      if (kind) {
                        setKind(kind);
                        setJob(null);
                        setDraft(null);
                      }
                      go("documents");
                    }}
                    onChecklist={(id, status) => {
                      setSearch(id || "");
                      setCategory("all");
                      setFilter(status || "all");
                      go("checklist");
                    }}
                  />
                </>
              )}
              {page === "checklist" && (
                <>
                  <WorkspaceBanner
                    title="チェックリスト"
                    description="目標の星に合わせて、いまの状況をチェックします。回答は自動で保存されます。"
                    icon={ClipboardList}
                  >
                    <div className="checklist-banner-counts">
                      <span>
                        回答済み <strong>{answered}</strong>/{data.items.length}
                      </span>
                      <span>
                        できている <strong>{counts?.done || 0}</strong>/
                        {data.items.length}
                      </span>
                    </div>
                    <button
                      className="secondary"
                      disabled={!data.target}
                      onClick={() => downloadAnswersCSV(data)}
                    >
                      回答をCSVで受け取る ↓
                    </button>
                  </WorkspaceBanner>
                  {!data.target ? (
                    <section className="card">
                      <p>まずホームで目標の星を選んでください。</p>
                      <button className="primary" onClick={() => go("home")}>
                        目標を選ぶ
                      </button>
                    </section>
                  ) : (
                    <>
                      <div className="card checklist-filter-panel">
                        <div className="filters">
                          <input
                            aria-label="チェック項目を検索"
                            placeholder="項目を検索"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                          />
                          <select
                            aria-label="分野"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                          >
                            <option value="all">すべての分野</option>
                            {[
                              ...new Set(data.items.map((i) => i.category)),
                            ].map((c) => (
                              <option key={c}>{c}</option>
                            ))}
                          </select>
                          <select
                            aria-label="回答状態"
                            value={filter}
                            onChange={(e) => setFilter(e.target.value)}
                          >
                            <option value="all">すべての回答</option>
                            <option value="needs">準備・確認が必要</option>
                            <option value="unanswered">未回答</option>
                            {targetStatuses.map((k) => (
                              <option value={k} key={k}>
                                {statusLabel(k, data.target || undefined)}
                              </option>
                            ))}
                          </select>
                          <span className="checklist-save-state" role="status">
                            {busy
                              ? "保存しています…"
                              : error
                                ? "保存状態を確認してください"
                                : "✓ 自動保存"}
                          </span>
                          <span>{items.length}項目</span>
                        </div>
                        <div className="checklist-category-tabs">
                          <button
                            className={category === "all" ? "selected" : ""}
                            onClick={() => setCategory("all")}
                          >
                            すべて
                          </button>
                          {categories.map((c, n) => {
                            const group = data.items.filter(
                                (i) => i.category === c,
                              ),
                              done = group.filter(
                                (i) => answerMap.get(i.id)?.status === "done",
                              ).length;
                            return (
                              <button
                                key={c}
                                aria-pressed={category === c}
                                className={category === c ? "selected" : ""}
                                style={
                                  {
                                    "--category-bg": categoryPalette[n % 6],
                                    "--category-color": categoryInk[n % 6],
                                  } as React.CSSProperties
                                }
                                onClick={() => setCategory(c)}
                              >
                                <span aria-hidden="true">★</span>
                                {c}{" "}
                                <small>
                                  {done}/{group.length}
                                </small>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div className="checklist">
                        <div className="checklist-columns" aria-hidden="true">
                          <span>基準No.</span>
                          <span>確認すること</span>
                          <span>いまの状況</span>
                        </div>
                        {categories.map((groupName) => {
                          const group = items.filter(
                            (item) => item.category === groupName,
                          );
                          if (!group.length) return null;
                          const done = group.filter(
                            (item) => answerMap.get(item.id)?.status === "done",
                          ).length;
                          return (
                            <section
                              className="checklist-group"
                              style={
                                {
                                  "--category-bg":
                                    categoryPalette[
                                      categories.indexOf(groupName) % 6
                                    ],
                                  "--category-color":
                                    categoryInk[
                                      categories.indexOf(groupName) % 6
                                    ],
                                } as React.CSSProperties
                              }
                              key={groupName}
                            >
                              <header className="checklist-group-heading">
                                <h2>
                                  <span aria-hidden="true">★</span>
                                  {groupName}
                                </h2>
                                <div className="mini-track">
                                  <span
                                    style={{
                                      width: `${(done / group.length) * 100}%`,
                                    }}
                                  />
                                </div>
                                <span>
                                  {done} / {group.length}
                                </span>
                              </header>
                              {group.map((i) => (
                                <section
                                  className="card checklist-item"
                                  data-answer={
                                    answerMap.get(i.id)?.status || "unanswered"
                                  }
                                  key={i.id}
                                >
                                  <div className="item-meta">
                                    <span>{i.category}</span>
                                    <span>{i.id}</span>
                                  </div>
                                  <details
                                    className="checklist-detail"
                                    open={
                                      answerMap.get(i.id)?.status ===
                                        "unknown" || pendingNa === i.id
                                    }
                                  >
                                    <summary>
                                      <h2>{criterionHeading(i.id, i.title)}</h2>
                                      <span>
                                        {guidanceFor(i.id).official
                                          ? "くわしく"
                                          : "基準の内容"}
                                      </span>
                                    </summary>
                                    {guidanceFor(i.id).official && (
                                      <CriterionGuide
                                        id={i.id}
                                        level={i.level}
                                        officialText={i.description}
                                        status={answerMap.get(i.id)?.status}
                                        note={answerMap.get(i.id)?.note}
                                        details={detailsOf(i.id)}
                                        unsaved={!!drafts[i.id]}
                                        askingReason={pendingNa === i.id}
                                        busy={!!busy}
                                        onChange={(d) =>
                                          setDrafts((all) => ({
                                            ...all,
                                            [i.id]: d,
                                          }))
                                        }
                                        onSave={(status) =>
                                          void saveAnswer(
                                            i.id,
                                            status,
                                            detailsOf(i.id),
                                          )
                                        }
                                      />
                                    )}
                                    <div className="checklist-description">
                                      {!guidanceFor(i.id).official && (
                                        <p className="item-description">
                                          {i.description}
                                        </p>
                                      )}
                                      <button
                                        className="criterion-chat-button"
                                        onClick={() =>
                                          setChatPrompt({
                                            key: Date.now(),
                                            text: `基準 ${i.id}「${i.title}」について、回答するために確認することを教えてください。`,
                                          })
                                        }
                                      >
                                        ★ milqa.に聞く
                                      </button>
                                      {answerMap.has(i.id) && (
                                        <button
                                          className="text-button"
                                          disabled={!!busy}
                                          onClick={() =>
                                            void saveAnswer(i.id, null, {})
                                          }
                                        >
                                          未回答に戻す
                                        </button>
                                      )}
                                    </div>
                                  </details>
                                  <div
                                    className="answer-options"
                                    role="group"
                                    aria-label={`${i.title}の回答`}
                                  >
                                    {statusesFor(i.level).map((status) => {
                                      const selected =
                                        answerMap.get(i.id)?.status ===
                                          status ||
                                        (status === "na" && pendingNa === i.id);
                                      return (
                                        <button
                                          aria-pressed={selected}
                                          key={status}
                                          disabled={!!busy}
                                          className={
                                            selected
                                              ? `answer selected ${status}`
                                              : "answer"
                                          }
                                          onClick={() => {
                                            const d = detailsOf(i.id);
                                            // 対象外は理由が必須なので、理由の入力欄を開いてから保存する
                                            if (
                                              status === "na" &&
                                              !d.reason?.trim()
                                            ) {
                                              setPendingNa(i.id);
                                              return;
                                            }
                                            setPendingNa(null);
                                            void saveAnswer(i.id, status, d);
                                          }}
                                        >
                                          {selected && <Check size={14} />}{" "}
                                          {statusLabel(status, i.level)}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </section>
                              ))}
                            </section>
                          );
                        })}
                      </div>
                      {!items.length && (
                        <p className="card empty">該当する項目がありません。</p>
                      )}
                    </>
                  )}
                </>
              )}
              {page === "documents" && (
                <>
                  <div className="document-steps" aria-label="文書作成の流れ">
                    <span className={!draft ? "current" : ""}>
                      <b>1</b>文書を選ぶ
                    </span>
                    <i />
                    <span className={!draft ? "current" : ""}>
                      <b>2</b>会社に合わせて下書き
                    </span>
                    <i />
                    <span className={draft ? "current" : ""}>
                      <b>3</b>確認してダウンロード
                    </span>
                  </div>
                  <div className="retention-note">
                    <FileText size={20} />
                    <div>
                      <b>文書の編集・ダウンロードは作成開始から7日間です。</b>
                      <p>
                        期限後はアクセスできなくなり、定期処理で本文を削除します。必要な文書は期限内にダウンロードし、ご自身で保管してください。
                      </p>
                    </div>
                  </div>
                  <div
                    className={`documents-workbench ${job && draft && isAvailable(job, clock) ? "has-draft" : ""}`}
                  >
                    <aside className="card document-template-panel">
                      <div className="panel-heading">
                        <h2>作成する文書</h2>
                      </div>
                      {kindGroups.map((group) => (
                        <Fragment key={group.label}>
                          {group.label && (
                            <span className="document-template-group">
                              {group.label}
                            </span>
                          )}
                          {group.kinds
                            .map(
                              (value) => [value, documentNames[value]] as const,
                            )
                            .map(([value, name]) => (
                              <button
                                className={`document-template ${kind === value ? "selected" : ""}`}
                                aria-pressed={kind === value}
                                key={value}
                                disabled={!!busy}
                                onClick={() => {
                                  if (
                                    dirty &&
                                    !confirm(
                                      "保存していない文書の変更を破棄しますか？",
                                    )
                                  )
                                    return;
                                  setKind(value as DocumentKind);
                                  setJob(null);
                                  setDraft(null);
                                  setDirty(false);
                                }}
                              >
                                <FileText size={15} />
                                <span>{name}</span>
                                <ChevronRight size={13} />
                              </button>
                            ))}
                        </Fragment>
                      ))}
                    </aside>
                    {ai.enabled ? (
                      <form
                        className="card generation-form"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (
                            dirty &&
                            !confirm(
                              "保存していない文書の変更を破棄して、新しい下書きを作成しますか？",
                            )
                          )
                            return;
                          void run(
                            "OpenAIで下書きを作成しています（1〜2分ほどかかることがあります）",
                            async () => {
                              const result = await api<{
                                job: DocumentJob;
                                draft: Draft;
                              }>("/api/documents", "POST", { kind, ...fields });
                              setJob(result.job);
                              setDraft(result.draft);
                              setDirty(false);
                              await refresh();
                              setNotice(
                                "下書きを作成しました。要確認の箇所と、実際の対策との違いを確認してください。",
                              );
                            },
                          );
                        }}
                      >
                        <div className="section-heading">
                          <h2>文書の下書きを作る</h2>
                          <span>OpenAI · {ai.model}</span>
                        </div>
                        <div className="form-grid">
                          <label>
                            作成する文書
                            <select
                              value={kind}
                              disabled={!!busy}
                              onChange={(e) =>
                                setKind(e.target.value as DocumentKind)
                              }
                            >
                              {kindGroups.map((group) => (
                                <optgroup
                                  key={group.label}
                                  label={group.label || "文書"}
                                >
                                  {group.kinds.map((value) => (
                                    <option key={value} value={value}>
                                      {documentNames[value]}
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                          </label>
                          <label>
                            担当者名（任意）
                            <input
                              value={fields.contact}
                              maxLength={80}
                              disabled={!!busy}
                              onChange={(e) =>
                                setFields({
                                  ...fields,
                                  contact: e.target.value,
                                })
                              }
                            />
                          </label>
                        </div>
                        {selectedPaper && (
                          <div className="paper-template-preview">
                            <b>
                              この書類のひな形（★{data.target}の基準{" "}
                              {paperCriteria(selectedPaper, data.target).join(
                                "・",
                              )}{" "}
                              に答える）
                            </b>
                            <ol>
                              {selectedPaper.headings.map((h) => (
                                <li key={h}>{h}</li>
                              ))}
                            </ol>
                            <small>
                              公式の適合基準と条文例をもとに、この見出しの順で下書きします。会社の実際に合わせて直してください。
                            </small>
                          </div>
                        )}
                        <label>
                          事業の概要（任意）
                          <textarea
                            rows={2}
                            maxLength={500}
                            disabled={!!busy}
                            placeholder="例：法人向けのシステム開発。社員はクラウドで業務を行っています。"
                            value={fields.business}
                            onChange={(e) =>
                              setFields({ ...fields, business: e.target.value })
                            }
                          />
                        </label>
                        <label>
                          実施している対策・相談したいこと（任意）
                          <textarea
                            rows={3}
                            maxLength={2000}
                            disabled={!!busy}
                            placeholder="確認できている事実を入力してください。未実施・不明なことは、そのまま記載できます。"
                            value={fields.practices}
                            onChange={(e) =>
                              setFields({
                                ...fields,
                                practices: e.target.value,
                              })
                            }
                          />
                        </label>
                        <p className="disclaimer">
                          チェックの回答と、ここに入力した事業・対策の説明をOpenAIへ送信します。会社名・担当者名は置き換えて送信し、生成後に戻します。その他の個人情報・秘密情報は入力しないでください。
                        </p>
                        <button
                          className="primary"
                          type="submit"
                          disabled={!!busy || !data.target || !data.canEdit}
                        >
                          {busy
                            ? "作成しています…"
                            : "OpenAIへ送信して下書きを作る"}
                          <ArrowRight size={16} />
                        </button>
                      </form>
                    ) : (
                      <section className="card" role="status">
                        <h2>AI文書作成は一時停止中です。</h2>
                        <p>
                          現在、新しい文書のAI生成は利用できません。作成済み文書は期限内であれば引き続き利用できます。
                        </p>
                      </section>
                    )}
                    {job && draft && isAvailable(job, clock) && (
                      <section className="card document-editor">
                        <div className="section-heading">
                          <h2>下書きを確認・編集</h2>
                          <span>期限 {date(job.expiresAt)} JST</span>
                        </div>
                        <p className="disclaimer">
                          未確認の事項や【要確認】の箇所を確認してください。AIが作成した内容は、そのまま実施済みの証明にはなりません。
                        </p>
                        <label>
                          文書タイトル
                          <input
                            maxLength={120}
                            value={draft.title}
                            onChange={(e) => {
                              setDraft({ ...draft, title: e.target.value });
                              setDirty(true);
                            }}
                          />
                        </label>
                        {draft.sections.map((section, index) => (
                          <div className="editor-section" key={index}>
                            <input
                              aria-label={`節${index + 1}の見出し`}
                              maxLength={120}
                              value={section.heading}
                              onChange={(e) => {
                                setDraft({
                                  ...draft,
                                  sections: draft.sections.map((s, n) =>
                                    n === index
                                      ? { ...s, heading: e.target.value }
                                      : s,
                                  ),
                                });
                                setDirty(true);
                              }}
                            />
                            <textarea
                              aria-label={`節${index + 1}の本文`}
                              maxLength={5000}
                              rows={7}
                              value={section.text}
                              onChange={(e) => {
                                setDraft({
                                  ...draft,
                                  sections: draft.sections.map((s, n) =>
                                    n === index
                                      ? { ...s, text: e.target.value }
                                      : s,
                                  ),
                                });
                                setDirty(true);
                              }}
                            />
                          </div>
                        ))}
                      </section>
                    )}
                    <aside className="document-output-panel">
                      <section className="card">
                        <h2>確認して受け取る</h2>
                        <p>
                          会社の実際の状況と照らし合わせ、【要確認】の箇所を確認・修正してください。
                        </p>
                        {job && draft && isAvailable(job, clock) ? (
                          <>
                            {" "}
                            <div className="editor-actions">
                              <button
                                className="secondary"
                                disabled={!!busy || !dirty}
                                onClick={() =>
                                  void run("下書きを保存しています", saveDraft)
                                }
                              >
                                下書きを保存
                              </button>
                              <button
                                className="primary"
                                disabled={!!busy}
                                onClick={() =>
                                  void run("Wordを作成しています", () =>
                                    download("docx"),
                                  )
                                }
                              >
                                Wordで受け取る
                              </button>
                              <button
                                className="primary"
                                disabled={!!busy}
                                onClick={() =>
                                  void run("PDFを作成しています", () =>
                                    download("pdf"),
                                  )
                                }
                              >
                                PDFで受け取る
                              </button>
                              <span>
                                {dirty ? "未保存の変更があります" : "保存済み"}
                              </span>
                            </div>
                          </>
                        ) : (
                          <p className="muted">
                            作成した下書き、または一覧の文書を開くと、保存・ダウンロードできます。
                          </p>
                        )}
                      </section>
                      <section className="card">
                        <h2>会社に合わせた情報</h2>
                        <p>
                          チェックの回答と、入力した事業・対策の説明をもとに下書きを整えます。
                        </p>
                        <p className="muted">
                          未回答の対策は実施済みとして扱いません。
                        </p>
                      </section>
                    </aside>
                    <section className="card document-history">
                      <h2>最近作成した文書</h2>
                      {!data.documents.length ? (
                        <p className="muted">まだ文書は作成されていません。</p>
                      ) : (
                        data.documents.map((j) => (
                          <div className="document-row" key={j.id}>
                            <div>
                              <b>{documentNames[j.kind]}</b>
                              <small>
                                作成 {date(j.createdAt)} · 期限{" "}
                                {date(j.expiresAt)} JST
                              </small>
                            </div>
                            <span>
                              {Date.parse(j.expiresAt) <= clock
                                ? "期限切れ"
                                : {
                                    creating: "作成中",
                                    ready: "作成済み",
                                    failed: "作成失敗",
                                    deleting: "削除処理中",
                                    deleted: "削除済み",
                                  }[j.status]}
                            </span>
                            {isAvailable(j, clock) && (
                              <button
                                className="secondary"
                                disabled={!!busy}
                                onClick={() =>
                                  void run("文書を読み込んでいます", () =>
                                    openDocument(j),
                                  )
                                }
                              >
                                開く
                              </button>
                            )}
                            {j.status !== "deleted" && (
                              <button
                                className="text-button"
                                disabled={!!busy}
                                onClick={() => {
                                  if (
                                    confirm(
                                      "文書の本文を削除します。よろしいですか？",
                                    )
                                  )
                                    void run(
                                      "文書を削除しています",
                                      async () => {
                                        await api(
                                          `/api/documents/${j.id}`,
                                          "DELETE",
                                        );
                                        if (job?.id === j.id) {
                                          setJob(null);
                                          setDraft(null);
                                          setDirty(false);
                                        }
                                        await refresh();
                                      },
                                    );
                                }}
                              >
                                削除
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </section>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </main>
      {data && (
        <MilqaChat
          prompt={chatPrompt}
          enabled={ai.enabled}
          onCreateDocument={() => go("documents")}
        />
      )}
    </div>
  );
}
/** 空の欄は送らない（DB側でも検査する） */
function cleanDetails(d: AnswerDetails): AnswerDetails {
  const texts = (d.texts || []).map((t) => t.trim());
  return {
    ...(texts.some(Boolean) ? { texts } : {}),
    ...(d.frequency?.trim() ? { frequency: d.frequency.trim() } : {}),
    ...(d.lastDate ? { lastDate: d.lastDate } : {}),
    ...(d.reason?.trim() ? { reason: d.reason.trim() } : {}),
  };
}
