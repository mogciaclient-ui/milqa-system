"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, LoaderCircle, Star, X } from "lucide-react";
type Message = { role: "user" | "assistant"; content: string };
export default function MilqaChat({
  enabled,
  prompt,
  onCreateDocument,
}: {
  enabled: boolean;
  prompt?: { key: number; text: string } | null;
  onCreateDocument: () => void;
}) {
  const [open, setOpen] = useState(false),
    [messages, setMessages] = useState<Message[]>([]),
    [question, setQuestion] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (prompt) {
      setOpen(true);
      setQuestion(prompt.text);
    }
  }, [prompt]);
  useEffect(() => {
    if (open) end.current?.scrollIntoView({ block: "nearest" });
  }, [messages, busy, open]);
  async function send(value: string) {
    if (busy || !enabled || !value.trim()) return;
    const next = [
      ...messages,
      { role: "user" as const, content: value.trim() },
    ];
    setMessages(next);
    setQuestion("");
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-11) }),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "回答を取得できませんでした。");
      setMessages([...next, { role: "assistant", content: data.answer }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "回答を取得できませんでした。");
      setMessages(next.slice(0, -1));
      setQuestion(value);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="milqa-chat">
      {open && (
        <section className="chat-panel" aria-label="milqa.チャット">
          <header className="chat-header">
            <span className="chat-logo">
              <Star size={17} fill="currentColor" />
            </span>
            <div>
              <b>milqa.</b>
              <small>チェックの回答と★の基準から準備をお手伝い</small>
            </div>
            <button
              aria-label="チャットを閉じる"
              onClick={() => setOpen(false)}
            >
              <X size={17} />
            </button>
          </header>
          <div
            className="chat-messages"
            role="log"
            aria-label="会話"
            aria-live="polite"
          >
            <p className="chat-bubble assistant">
              こんにちは。★に向けた準備で、気になることを聞いてください。
            </p>
            {!messages.length && (
              <div className="chat-suggestions">
                {["次に何をする？", "未回答の進め方は？"].map((q) => (
                  <button
                    key={q}
                    disabled={!enabled || busy}
                    onClick={() => void send(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <p key={i} className={`chat-bubble ${m.role}`}>
                {m.content
                  .split(/(\*\*[^*]+\*\*)/g)
                  .map((part, index) =>
                    part.startsWith("**") && part.endsWith("**") ? (
                      <strong key={index}>{part.slice(2, -2)}</strong>
                    ) : (
                      part
                    ),
                  )}
              </p>
            ))}
            {busy && (
              <p className="chat-pending" role="status">
                <LoaderCircle size={14} className="spin" />
                回答を作成しています…
              </p>
            )}
            {error && (
              <p className="chat-error" role="alert">
                {error}
              </p>
            )}
            <div ref={end} />
          </div>
          <div className="chat-privacy">
            質問とチェックの回答をOpenAIへ送信します。個人情報・秘密情報は入力しないでください。会話はDBに保存せず、再読込で消えます。
            {!enabled && " 現在は利用を停止しています。"}
          </div>
          <button
            className="chat-document-link"
            onClick={() => {
              setOpen(false);
              onCreateDocument();
            }}
          >
            文書の下書きを作る
            <ArrowRight size={14} />
          </button>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              void send(question);
            }}
          >
            <textarea
              aria-label="milqa.への質問"
              placeholder="milqa.に聞く"
              rows={2}
              maxLength={2000}
              disabled={!enabled || busy}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button
              aria-label="送信"
              disabled={!enabled || busy || !question.trim()}
            >
              <ArrowRight size={17} />
            </button>
          </form>
        </section>
      )}
      <button
        className="chat-launcher"
        aria-expanded={open}
        aria-label="milqa.に聞く"
        onClick={() => setOpen(!open)}
      >
        <Star size={22} fill="currentColor" />
        <span>milqa.に聞く</span>
      </button>
    </div>
  );
}
