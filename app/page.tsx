"use client";
import {NativeKagimoLogin} from "../components/native-kagimo-login";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, ClipboardList, FileText, Star } from "lucide-react";
export default function Login() {
  const [enabled, setEnabled] = useState(false),
    [authenticated, setAuthenticated] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((s) => {
        setEnabled(s.enabled === true);
        setAuthenticated(s.authenticated === true);
        if (s.authenticated === true && s.development === true) window.location.replace('/workspace');
      })
      .catch(() => setError("ログイン設定を確認できませんでした。"));
    const state = new URL(window.location.href).searchParams.get("login");
    if (state === "failed" || state === "unavailable")
      setError("ログインを完了できませんでした。もう一度お試しください。");
  }, []);
  return (
    <main className="landing">
      <header>
        <img src="/milqa-logo.svg" alt="milqa." width="112" />
        <span>セキュリティ対策の準備支援</span>
      </header>
      <div className="landing-body">
        <section>
          <p className="eyebrow">MAKE YOUR NEXT STEP CLEAR.</p>
          <h1>
            何から始めるか、
            <br />
            もう迷わない。
          </h1>
          <p className="lead">
            目標の星を選ぶ。いまの状況をチェックする。
            <br />
            必要な文書を整えて、専門家への相談・審査の準備を進める。
          </p>
          <div className="landing-steps">
            <span>
              <Star size={18} />
              目標を選ぶ
            </span>
            <ArrowRight size={16} />
            <span>
              <ClipboardList size={18} />
              チェックする
            </span>
            <ArrowRight size={16} />
            <span>
              <FileText size={18} />
              文書を整える
            </span>
          </div>
          <p className="disclaimer">
            milqa.は合格や認定を保証するサービスではありません。
            <br />
            複雑な準備を、ひとつずつ進めるためのツールです。
          </p>
        </section>
        <section className="login-card">
          <span className="login-symbol">
            <Check size={30} />
          </span>
          <h2>準備を始めましょう</h2>
          <p>
            kagimo.で本人確認を行い、
            <br />
            ご自身の会社のチェックリストへ進みます。
          </p>
          {authenticated ? (
            <Link className="primary" href="/workspace">
              準備を続ける
              <ArrowRight size={18} />
            </Link>
          ) : (
            enabled?<NativeKagimoLogin endpoint="/api/auth/native" successPath="/workspace"/>:<p role="status">ログイン連携を準備しています。</p>
          )}
          {error && (
            <p role="alert" className="error-text">
              {error}
            </p>
          )}
          <small>会社ごとのアカウントでご利用いただけます。</small>
        </section>
      </div>
      <footer>© MOGCIA · milqa.</footer>
    </main>
  );
}
