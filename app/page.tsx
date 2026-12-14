"use client";
import { NativeKagimoLogin } from "../components/native-kagimo-login";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
export default function Login() {
  const [enabled, setEnabled] = useState(false),
    [authenticated, setAuthenticated] = useState(false),
    [error, setError] = useState(""),
    [view, setView] = useState<"qr" | "pc">("qr");
  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => {
        setEnabled(s.enabled === true);
        setAuthenticated(s.authenticated === true);
        if (s.authenticated === true)
          window.location.replace("/workspace");
      })
      .catch(() => setError("ログイン設定を確認できませんでした。"));
    const state = new URL(window.location.href).searchParams.get("login");
    if (state === "failed" || state === "unavailable")
      setError("ログインを完了できませんでした。もう一度お試しください。");
    if (state === "expired")
      setError("ログインの有効期限が切れました。もう一度本人確認してください。");
  }, []);
  const star =
    "M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7.1L12 17.3 5.8 21l1.6-7.1L2 9.2l7.1-.6z";
  const sparkle =
    "M12 0c1 7 5 11 12 12-7 1-11 5-12 12-1-7-5-11-12-12 7-1 11-5 12-12z";
  return (
    <main className="login-page">
      {/* 背景の飾り：星・チェックリスト・盾のイラスト */}
      <svg
        className="login-decor"
        aria-hidden="true"
        viewBox="0 0 1280 860"
        preserveAspectRatio="xMidYMid slice"
      >
        <circle cx="140" cy="700" r="230" fill="#FCE58A" opacity=".55" />
        <circle cx="1160" cy="120" r="200" fill="#FCE58A" opacity=".45" />
        <g fill="#F2B705">
          <path transform="translate(190 150) scale(2.2)" d={star} />
          <path transform="translate(1040 620) scale(3)" d={star} />
          <path transform="translate(980 260) scale(1.1)" d={sparkle} />
          <path transform="translate(300 420) scale(.9)" d={sparkle} />
        </g>
        <g fill="#1C1A17">
          <path transform="translate(120 330) scale(.7)" d={sparkle} />
          <path transform="translate(1120 420) scale(.8)" d={sparkle} />
        </g>
        <g transform="translate(150 470)">
          <rect
            x="0"
            y="0"
            width="120"
            height="150"
            rx="16"
            fill="#fff"
            stroke="#1C1A17"
            strokeWidth="3"
          />
          <rect
            x="38"
            y="-12"
            width="44"
            height="22"
            rx="8"
            fill="#F2B705"
            stroke="#1C1A17"
            strokeWidth="3"
          />
          <g stroke="#1C1A17" strokeWidth="3" fill="none" strokeLinecap="round">
            <path d="M22 46l8 8 14-16" />
            <path d="M58 48h40" />
            <path d="M22 86l8 8 14-16" />
            <path d="M58 88h40" />
            <path d="M58 124h40" />
          </g>
          <rect
            x="22"
            y="112"
            width="22"
            height="22"
            rx="6"
            fill="none"
            stroke="#1C1A17"
            strokeWidth="3"
          />
        </g>
        <g transform="translate(1010 300)">
          <path
            d="M60 0l60 22v50c0 44-28 74-60 90-32-16-60-46-60-90V22z"
            fill="#fff"
            stroke="#1C1A17"
            strokeWidth="3"
          />
          <path
            transform="translate(36 40) scale(2)"
            d={star}
            fill="#F2B705"
            stroke="#1C1A17"
            strokeWidth="1.4"
          />
        </g>
      </svg>

      <header className="login-brand">
        <img src="/milqa-logo.svg" alt="milqa." width="112" />
        <span>セキュリティ対策の準備支援</span>
      </header>

      <div className="login-lead">
        <h1>
          おかえりなさい。
          <br />
          ★の準備を、続けましょう。
        </h1>
        <p>チェック・書類・証拠・宣言を、ひとつずつ。</p>
      </div>

      <section className="login-box">
        {authenticated ? (
          <>
            <p className="login-box-note">ログインしています。</p>
            <Link className="primary" href="/workspace">
              準備を続ける
              <ArrowRight size={18} />
            </Link>
          </>
        ) : enabled ? (
          <>
            <div
              className="login-tabs"
              role="tablist"
              aria-label="本人確認の方法"
            >
              {(
                [
                  ["qr", "スマホで"],
                  ["pc", "このPCで"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={view === id}
                  className={view === id ? "selected" : ""}
                  onClick={() => setView(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            <NativeKagimoLogin
              key={view}
              view={view}
              endpoint="/api/auth/native"
              successPath="/workspace"
            />
          </>
        ) : (
          <p role="status" className="login-box-note">
            ログイン連携を準備しています。
          </p>
        )}
        {error && (
          <p role="alert" className="error-text">
            {error}
          </p>
        )}
        <small>
          本人確認は kagimo. で行います。会社ごとのアカウントで使えます。
        </small>
      </section>

      <footer className="login-footer">
        milqa.は合格や認定を保証するサービスではありません。 © MOGCIA
      </footer>
    </main>
  );
}
