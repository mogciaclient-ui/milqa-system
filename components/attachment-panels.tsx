"use client";
import { WorkspaceEmpty } from "./workspace-ui";
import { useEffect, useState } from "react";
import type {
  EvidenceEntry,
  QuestionEntry,
  WorkbookSource,
} from "../lib/preparation/workspace";
import type { Preparation } from "../lib/preparation/model";
import type { useWorkspaceSave } from "./use-workspace-save";
type Persistence = ReturnType<typeof useWorkspaceSave>;
type FileInfo = { id: string; name: string; expiresAt: string; kind: string };
async function request(url: string, options?: RequestInit) {
  const r = await fetch(url, options);
  const v = await r.json();
  if (!r.ok) throw Error(v.error || "処理できませんでした。");
  return v;
}
const post = (value: unknown) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(value),
});
async function upload(file: File, kind: string) {
  if (file.size > 10485760) throw Error("ファイルは10MB以内にしてください。");
  const form = new FormData();
  form.set("file", file);
  form.set("kind", kind);
  return request("/api/files", { method: "POST", body: form });
}
function useFiles() {
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [error, setError] = useState("");
  const refresh = async () => {
    try {
      setFiles(await request("/api/files"));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  return { files, refresh, error };
}
export function EvidencePanel({
  entries,
  persistence,
  data,
  preset,
}: {
  entries: EvidenceEntry[];
  persistence: Persistence;
  data: Preparation;
  /** 「証拠を登録」から来たときに、対応する基準を選んだ状態でフォームを開く */
  preset?: { item: string; nonce: number };
}) {
  const { files, refresh, error: fileError } = useFiles();
  const [category, setCategory] = useState("all");
  const visible = entries
    .map((entry, i) => ({ entry, i }))
    .filter(
      ({ entry }) =>
        category === "all" ||
        data.items.find((item) => item.id === entry.item)?.category ===
          category,
    );
  const [editing, setEditing] = useState<number | null>(null),
    [name, setName] = useState(""),
    [item, setItem] = useState(""),
    [day, setDay] = useState(
      new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" }),
    ),
    [file, setFile] = useState<File | null>(null),
    [detach, setDetach] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [inputKey, setInputKey] = useState(0);
  useEffect(() => {
    if (!preset) return;
    setEditing(null);
    setItem(preset.item);
    document
      .getElementById("evidence-form")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [preset]);
  function reset() {
    setEditing(null);
    setName("");
    setItem("");
    setDay(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tokyo" }));
    setFile(null);
    setDetach(false);
    setInputKey((k) => k + 1);
  }
  async function removeFile(id: string) {
    await persistence.apply(
      await request(`/api/files/${id}`, { method: "DELETE" }),
    );
    await refresh();
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      let fileId = editing === null ? undefined : entries[editing]?.fileId;
      const oldId = fileId;
      if (detach) fileId = undefined;
      if (file) fileId = (await upload(file, "evidence")).id;
      const entry: EvidenceEntry = {
        name,
        item,
        date: new Date(`${day}T00:00:00+09:00`).toISOString(),
        ...(fileId ? { fileId } : {}),
      };
      const next =
        editing === null
          ? [...entries, entry]
          : entries.map((e, i) => (i === editing ? entry : e));
      if (!(await persistence.commit({ entries: next }))) return;
      if (oldId && oldId !== fileId && !next.some((e) => e.fileId === oldId))
        await removeFile(oldId);
      await refresh();
      reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function downloadFile(file: FileInfo) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`/api/files/${file.id}`, { cache: "no-store" });
      if (!r.ok) {
        const v = await r.json();
        throw Error(v.error || "取得できませんでした。");
      }
      const url = URL.createObjectURL(await r.blob()),
        a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(index: number) {
    if (
      !window.confirm(
        `「${entries[index].name}」と添付ファイルを削除しますか？`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const removed = entries[index],
        next = entries.filter((_, i) => i !== index);
      if (!(await persistence.commit({ entries: next }))) return;
      if (removed.fileId && !next.some((e) => e.fileId === removed.fileId))
        await removeFile(removed.fileId);
      reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="muted">
        証拠の情報は保存されます。添付は1件10MBまで、7日後に自動削除されます。必要な原本はお手元で保管してください。
      </p>
      {(error || fileError) && <p role="alert">{error || fileError}</p>}
      <div className="module-columns">
        <section className="card module-paper">
          <div className="panel-heading">
            <h2>登録した証拠（{entries.length}件）</h2>
            <select
              aria-label="証拠の分野"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="all">すべての分野</option>
              {[...new Set(data.items.map((i) => i.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          {visible.map(({ entry, i }) => {
            const attached = files.find((f) => f.id === entry.fileId);
            return (
              <article className="attachment-row" key={i}>
                <h3>{entry.name}</h3>
                <p>
                  {entry.item || "基準未指定"} ·{" "}
                  {new Date(entry.date).toLocaleDateString("ja-JP")}
                </p>
                {attached ? (
                  <p>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => void downloadFile(attached)}
                    >
                      {attached.name} をダウンロード
                    </button>
                    <small>
                      期限：
                      {new Date(attached.expiresAt).toLocaleString("ja-JP")}
                    </small>
                  </p>
                ) : entry.fileId ? (
                  <p>添付の期限切れ、または取得できません。</p>
                ) : (
                  <p className="muted">添付なし</p>
                )}
                <div className="attachment-actions">
                  <button
                    className="secondary"
                    disabled={busy || persistence.saving}
                    onClick={() => {
                      setEditing(i);
                      setName(entry.name);
                      setItem(entry.item);
                      setDay(
                        new Date(entry.date).toLocaleDateString("sv-SE", {
                          timeZone: "Asia/Tokyo",
                        }),
                      );
                      setFile(null);
                      setDetach(false);
                      setInputKey((k) => k + 1);
                    }}
                  >
                    編集
                  </button>
                  <button
                    className="secondary"
                    disabled={busy || persistence.saving}
                    onClick={() => void remove(i)}
                  >
                    削除
                  </button>
                </div>
              </article>
            );
          })}
          {!visible.length && (
            <WorkspaceEmpty
              kind="folder"
              title={
                entries.length
                  ? "該当する証拠はありません"
                  : "まだ証拠がありません"
              }
            >
              証拠の名前と対応する基準を登録できます。
              <br />
              フォームから1件目を追加しましょう。
            </WorkspaceEmpty>
          )}
        </section>
        <aside className="card module-form" id="evidence-form">
          <h2>{editing === null ? "証拠を追加" : "証拠を編集"}</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <fieldset
              disabled={busy || persistence.saving || !persistence.ready}
            >
              <label>
                証拠の名前（例：PC管理台帳、点検の記録）
                <input
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                対応する基準
                <select value={item} onChange={(e) => setItem(e.target.value)}>
                  <option value="">未指定</option>
                  {data.items.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.id} {i.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                確認日
                <input
                  required
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              <label>
                添付ファイル（任意）
                <span className="evidence-upload-prompt">
                  <b aria-hidden="true">↑</b>
                  <strong>{file ? file.name : "ファイルを選ぶ"}</strong>
                  <small>PDF・Word・Excel・画像・テキスト（10MBまで）</small>
                </span>
                <input
                  key={inputKey}
                  type="file"
                  accept=".pdf,.docx,.xlsx,.png,.jpg,.jpeg,.txt,.csv"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
              <p className="muted">
                新しいファイルを選ぶと添付を置き換えます。
              </p>
              {editing !== null && entries[editing]?.fileId && (
                <label className="inline-check">
                  <input
                    type="checkbox"
                    checked={detach}
                    onChange={(e) => setDetach(e.target.checked)}
                  />
                  現在の添付を削除
                </label>
              )}
              <button
                className="primary"
                disabled={entries.length >= 200 && editing === null}
              >
                {busy ? "処理中…" : "保存する"}
              </button>
              {editing !== null && (
                <button type="button" className="secondary" onClick={reset}>
                  キャンセル
                </button>
              )}
            </fieldset>
          </form>
        </aside>
      </div>
    </>
  );
}
type Preview = {
  sheets: {
    name: string;
    maxRow: number;
    rows: { row: number; cells: { column: string; text: string }[] }[];
  }[];
};
export function QuestionnairePanel({
  entries,
  workbook,
  setEntries,
  persistence,
}: {
  entries: QuestionEntry[];
  workbook?: WorkbookSource;
  setEntries: (v: QuestionEntry[]) => void;
  persistence: Persistence;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [question, setQuestion] = useState(""),
    [selected, setSelected] = useState(0),
    [preview, setPreview] = useState<Preview | null>(null),
    [source, setSource] = useState<FileInfo | null>(null),
    [sheet, setSheet] = useState(""),
    [qc, setQC] = useState("B"),
    [ac, setAC] = useState("C"),
    [start, setStart] = useState(2),
    [end, setEnd] = useState(20);
  const { files, refresh, error: fileError } = useFiles();
  const original = files.find((f) => f.id === workbook?.fileId);
  const current = entries[selected];
  async function action(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function choose(file: File) {
    await action(async () => {
      if (!(await persistence.save())) return;
      const value = await upload(file, "questionnaire");
      setSource(value);
      const p = await request(
        "/api/questionnaire/import",
        post({ action: "preview", fileId: value.id }),
      );
      setPreview(p);
      setSheet(p.sheets[0]?.name || "");
      setEnd(Math.min(200, p.sheets[0]?.maxRow || 20));
      await refresh();
    });
  }
  async function importRows() {
    await action(async () => {
      if (!source) return;
      if (
        entries.length &&
        !window.confirm(
          "現在の質問と回答を、このExcelから取り込む内容に置き換えますか？",
        )
      )
        return;
      if (!(await persistence.save())) return;
      const value = await request(
        "/api/questionnaire/import",
        post({
          action: "import",
          mapping: {
            fileId: source.id,
            sheet,
            questionColumn: qc,
            answerColumn: ac,
            startRow: start,
            endRow: end,
          },
          revision: persistence.revision(),
        }),
      );
      await persistence.apply(value);
      setPreview(null);
      setSelected(0);
    });
  }
  async function generate() {
    await action(async () => {
      if (!(await persistence.save())) return;
      await persistence.apply(
        await request(
          "/api/questionnaire/answer",
          post({ index: selected, revision: persistence.revision() }),
        ),
      );
    });
  }
  async function exportExcel() {
    await action(async () => {
      if (!(await persistence.save())) return;
      const r = await fetch(
        "/api/questionnaire/export",
        post({ revision: persistence.revision() }),
      );
      if (!r.ok) {
        const v = await r.json();
        throw Error(v.error);
      }
      const url = URL.createObjectURL(await r.blob()),
        a = document.createElement("a");
      a.href = url;
      a.download = (original?.name || "調査票.xlsx").replace(
        /\.xlsx$/i,
        "_回答済み.xlsx",
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }
  function change(patch: Partial<QuestionEntry>) {
    setEntries(
      entries.map((q, i) => (i === selected ? { ...q, ...patch } : q)),
    );
  }
  const displayed = preview?.sheets.find((s) => s.name === sheet);
  return (
    <>
      <div className="module-toolbar">
        <div>
          <h2>セキュリティ調査票</h2>
          <p>
            Excelから質問を取り込み、回答案を確認して元のExcelへ反映します。
          </p>
        </div>
        <button
          className="primary"
          disabled={
            busy || !original || !entries.some((q) => q.row && q.approved)
          }
          onClick={() => void exportExcel()}
        >
          回答済みExcelをダウンロード
        </button>
      </div>
      {(error || fileError) && <p role="alert">{error || fileError}</p>}
      <section className="card module-paper">
        <label>
          調査票を取り込む（.xlsx・10MBまで）
          <input
            type="file"
            accept=".xlsx"
            disabled={busy || !persistence.ready}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void choose(f);
            }}
          />
        </label>
        <p className="muted">
          原本は7日後に削除します。質問・回答は保存されます。書式や他シートを保持し、確認済みの回答セルのみを書き換えたコピーをダウンロードできます。旧形式
          .xls、マクロ付き・保護されたシートは対応していません。
        </p>
        {workbook && (
          <p>
            {original?.name || "原本を取得できません"} ／ {workbook.sheet} ／
            質問 {workbook.questionColumn}列 → 回答 {workbook.answerColumn}列
            {original &&
              ` ／ 原本期限：${new Date(original.expiresAt).toLocaleString("ja-JP")}`}
          </p>
        )}
        {preview && (
          <fieldset disabled={busy}>
            <div className="excel-mapping">
              <label>
                シート
                <select
                  value={sheet}
                  onChange={(e) => {
                    setSheet(e.target.value);
                    const s = preview.sheets.find(
                      (s) => s.name === e.target.value,
                    );
                    setEnd(Math.min(200, s?.maxRow || 20));
                  }}
                >
                  {preview.sheets.map((s) => (
                    <option key={s.name}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label>
                質問の列
                <input
                  required
                  pattern="[A-Z]{1,3}"
                  value={qc}
                  onChange={(e) => setQC(e.target.value.toUpperCase())}
                />
              </label>
              <label>
                回答の列
                <input
                  required
                  pattern="[A-Z]{1,3}"
                  value={ac}
                  onChange={(e) => setAC(e.target.value.toUpperCase())}
                />
              </label>
              <label>
                開始行
                <input
                  type="number"
                  min={1}
                  value={start}
                  onChange={(e) => setStart(Number(e.target.value))}
                />
              </label>
              <label>
                終了行
                <input
                  type="number"
                  min={start}
                  max={start + 199}
                  value={end}
                  onChange={(e) => setEnd(Number(e.target.value))}
                />
              </label>
            </div>
            <div className="excel-preview">
              <table>
                <caption>先頭の行のプレビュー（列記号：内容）</caption>
                <tbody>
                  {displayed?.rows.slice(0, 10).map((r) => (
                    <tr key={r.row}>
                      <th>{r.row}</th>
                      {r.cells.map((c) => (
                        <td key={c.column}>
                          <b>{c.column}</b>：{c.text}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button className="primary" onClick={() => void importRows()}>
              この範囲から質問を取り込む
            </button>
            <button className="secondary" onClick={() => setPreview(null)}>
              閉じる
            </button>
          </fieldset>
        )}
      </section>
      <div className="module-columns equal">
        <section className="card module-paper">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setEntries([
                ...entries,
                { question: question.trim(), answer: "", approved: false },
              ]);
              setQuestion("");
              setSelected(entries.length);
            }}
          >
            <label>
              質問を手入力
              <textarea
                required
                maxLength={2000}
                value={question}
                disabled={busy}
                onChange={(e) => setQuestion(e.target.value)}
              />
            </label>
            <button
              className="secondary"
              disabled={busy || entries.length >= 200 || !persistence.ready}
            >
              質問を追加
            </button>
          </form>
          {entries.map((q, i) => (
            <button
              key={i}
              disabled={busy}
              className={`question-row ${selected === i ? "selected" : ""}`}
              onClick={() => setSelected(i)}
            >
              <span>{q.row ? `${q.row}行` : i + 1}</span>
              <b>{q.question}</b>
              <span className="status-pill">
                {q.approved ? "確認済み" : q.answer ? "要確認" : "未回答"}
              </span>
            </button>
          ))}
        </section>
        <section className="card module-paper">
          <h2>回答案を確認・編集</h2>
          {current ? (
            <fieldset disabled={busy || !persistence.ready}>
              <h3>{current.question}</h3>
              <button className="secondary" onClick={() => void generate()}>
                AIで回答案を作成
              </button>
              <p className="muted">
                この質問とチェックの回答状況をOpenAIへ送ります。AIは未確認の内容を含む案を作成します。実態を確認して修正してください。
              </p>
              <label>
                回答案
                <textarea
                  rows={9}
                  maxLength={4000}
                  value={current.answer}
                  onChange={(e) =>
                    change({
                      answer: e.target.value,
                      approved: false,
                      basis: [],
                    })
                  }
                />
              </label>
              {!!current.basis?.length && (
                <p>参照した基準：{current.basis.join("、")}</p>
              )}
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={!!current.approved}
                  onChange={(e) => change({ approved: e.target.checked })}
                />
                実態と回答内容を確認済み
              </label>
              <p className="muted">
                Excelには確認済みの行だけ反映します。数式のある回答セル・結合セルの途中への上書きは行いません。
              </p>
            </fieldset>
          ) : (
            <p className="panel-empty">
              Excelを取り込むか、質問を追加してください。
            </p>
          )}
          {busy && <p role="status">処理中です…</p>}
        </section>
      </div>
    </>
  );
}
